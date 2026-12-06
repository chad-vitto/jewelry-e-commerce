# Six Blockers Resolution Report

## Result and safety boundary

All six areas were individually investigated using MAIN/STAGING source and read-only Supabase evidence. Safe MAIN-only source changes were made where the verified production contract supported them. This is **not** a parity or deployment-completion claim: two forward-only migrations are untested and unapplied, and no live order, push, avatar, or database mutation was used to verify behavior.

Production and STAGING databases remained read-only. No migration, SQL write, Edge Function invocation/deployment, scheduler/Vault/secret/policy change, Storage operation, commit, or push was performed. No STAGING file was changed.

## Status summary

| # | Blocker | Status | Root cause |
|---:|---|---|---|
| 1 | Inventory reservation and order-transition RPCs | PARTIALLY RESOLVED | Production's reservation/RPC model differs from STAGING; MAIN also had an alternate order-creation hook that bypassed the verified transactional RPC. |
| 2 | Profile and device-token RLS policies | PARTIALLY RESOLVED | Production profile policies/grants are broader than owner-scoped access should be; device-token access is separately owner-scoped and should not inherit the STAGING grant blindly. |
| 3 | Avatar storage visibility and policies | PARTIALLY RESOLVED | Production avatars are public and have broad object policies/grants; MAIN uploads under user folders, but the access hardening migration remains unapplied. |
| 4 | Order lifecycle notification events | PARTIALLY RESOLVED | Production persists `fulfillment_started`, but payment/shipping/delivery events were not persisted at their transitions; STAGING's RPC/schema assumptions are not production-compatible. |
| 5 | Notification deletion permissions | RESOLVED — owner soft deletion prepared | Production has no customer DELETE grant/policy; MAIN now has a soft-delete migration and UI that preserve outbox/delivery audit rows. Migration deployment remains pending. |
| 6 | Conflicting STAGING migration ledger | PARTIALLY RESOLVED | The read-only snapshot resolves version/name identities, but the ledger has no checksum field and the prerequisite is absent from the STAGING ledger. |

## 1. Inventory reservation and order-transition RPCs

### Evidence inspected

- Read-only production definitions, signatures, grants, relevant table columns/constraints, and the STAGING migration sources for checkout, reservations, payment, and fulfillment.
- MAIN's checkout route and alternate `hooks/useOrderCreation.ts`.
- No test transaction, live order, or migration execution was performed.

### Verified production behavior

| RPC | Signature / result | Security and authorization | Verified behavior |
|---|---|---|---|
| `create_order` | `(jsonb, uuid, text, uuid, text) RETURNS uuid` | `SECURITY DEFINER`; authenticated and service role can execute | Validates customer/address/product availability, locks products, calculates totals server-side, and creates the order, items, and reservations while decrementing stock transactionally. |
| `cancel_order` | `(uuid) RETURNS void` | `SECURITY DEFINER`; checks `auth.uid()` ownership | Allows pending/confirmed cancellation, releases reserved inventory, restores stock, and marks the order cancelled. |
| `verify_payment_proof` | `(uuid) RETURNS payment_proofs` | `SECURITY DEFINER`; admin-only body check | Locks proof/order; rejects cancelled orders and non-submitted proofs; marks proof verified and order paid/confirmed. It does not consume reservations or persist a payment event. |
| `reject_payment_proof` | `(uuid, text)` | `SECURITY DEFINER`; admin-only body check | Validates a reason and submitted state, then returns payment/order to pending. |
| `start_order_processing` | `(uuid) RETURNS orders` | `SECURITY DEFINER`; admin-only; authenticated/service execution | Allows paid confirmed/processing orders and persists deterministic `fulfillment_started` notification data. |
| `refund_order` | `(uuid) RETURNS orders` | `SECURITY DEFINER`; admin-only body check | Refunds paid cancelled orders; order remains cancelled. |

Production `inventory_reservations` has `id`, `order_id`, `product_id`, `quantity`, and `status` (`reserved`, `consumed`, `released`). It does not use STAGING's expiry/release/consume timestamp shape. Production did not have `advance_order_fulfillment` in the inspected function list; shipping/delivery were direct updates. Production has the required order timestamps, carrier, and tracking columns.

### MAIN/STAGING comparison and correction

STAGING's checkout/fulfillment migrations introduce a materially different reservation lifecycle and cleanup assumptions. They were not copied. The alternate MAIN `useOrderCreation` hook previously inserted an order directly; it now calls verified `create_order` with an authoritative saved address ID and server-calculated order values. Shipping/delivery UI calls a new `advance_order_fulfillment` defined in the source-only lifecycle migration.

### Remaining evidence

The new RPC migration has not been applied or run against a disposable schema. It requires SQL review against a schema snapshot matching production and isolated integration tests before app rollout. Existing reservation rows/orders and transition semantics must be checked before any production deployment.

## 2. Profile and device-token RLS policies

### Verified remote findings

- Production `profiles` has RLS enabled. Table grants include broad operations for `anon` and `authenticated`; effective row permissions are then constrained by policies. The `insert_own_profile` authenticated INSERT policy has `WITH CHECK true`; a second owner/customer insert policy does not constrain that permissive policy because PostgreSQL permissive policies combine with OR.
- Production profile SELECT policies allow self or staff (`profiles_select_own`) and self (`select_own_profile`, role `public`). UPDATE policies include broad admin/staff checks with `WITH CHECK true`, plus self-update without column restriction. No DELETE policy was observed; RLS denies client deletes despite table grants.
- Exact profile policy names inspected: `insert_own_profile`, `profiles_admin_update`, `profiles_insert`, `profiles_select_own`, `profiles_staff_update`, `profiles_update_own`, `select_own_profile`, and `update_own_profile`.
- Production `device_tokens` has owner-scoped SELECT/INSERT/UPDATE/DELETE policies. The app's token upsert key `(user_id, expo_push_token)` matches the production uniqueness key. The table grants include `anon`, but there is no anon policy, so RLS prevents anon row access.
- Exact device-token policy names: `Users can view their own device tokens`, `Users can register their own device tokens`, `Users can update their own device tokens`, and `Users can delete their own device tokens`.
- STAGING has a different device-token policy shape and lacks production's DELETE policy. No STAGING grant or policy was applied.

| Resource / operation | Verified production behavior | MAIN source disposition |
|---|---|---|
| Profiles SELECT | Authenticated owner and staff can read; no anon row policy. | Owner/staff SELECT policy retained in candidate migration. |
| Profiles INSERT | Authenticated INSERT has a permissive `insert_own_profile` check (`true`), alongside owner/customer policy. | Candidate migration drops observed policy names and constrains new rows to caller ID and customer role. |
| Profiles UPDATE | Owner can update profile columns; staff/admin policies are broad and grants are not column-limited. | Candidate migration grants only profile display fields to clients; role changes remain in the admin RPC. |
| Profiles DELETE | No client DELETE policy observed; RLS denies client row deletes. | No DELETE permission is granted by candidate migration. |
| Device tokens SELECT/INSERT/UPDATE/DELETE | Authenticated caller limited to own `user_id`; no anon policy. No separate admin-wide policy. | No policy/grant change; current token upsert owner and conflict key are compatible. |

### MAIN/STAGING comparison and correction

MAIN's avatar/profile app paths and token registration were inspected. A source-only migration now replaces known broad profile policies with self/staff SELECT, customer-only self INSERT, owner UPDATE, and column-scoped client grants; privileged role changes remain in the guarded admin RPC. No device-token policy change was made because production's existing owner-scoped model already matches registration needs.

The profile-grant hardening must not be rolled out without the guarded role RPC prerequisite (`20261119122000_admin_profile_role_rpc.sql`) and the coordinated client change. That prerequisite is also source-only and unapplied.

### Status and remaining evidence

PARTIALLY RESOLVED. The policy gap is evidenced and a candidate forward-only correction exists, but it has not been checked against a disposable copy of the complete production policy/grant set. Verify all policy names, table grants, signup/profile trigger behavior, and role-RPC ownership before separately approving rollout.

## 3. Avatar storage visibility and policies

### Verified remote findings

- Production `avatars` bucket is public; MAIN uses public URLs. Public object retrieval comes from the bucket visibility; the policy snapshot did not show an avatar SELECT policy.
- Production has three broad avatar object policies, all with role `{public}` and bucket-only predicates: INSERT, UPDATE, and DELETE. `storage.objects` grants anon INSERT/UPDATE/DELETE, while RLS policy checks currently allow those bucket-level operations.
- Exact broad policy names: `Give users authenticated access to folder 1oj01fe_1` (INSERT), `_2` (UPDATE), and `_3` (DELETE).
- MAIN upload paths already include the authenticated user's ID.
- STAGING uses owner-folder mutation policies and public reads.

### MAIN/STAGING comparison and correction

Added a source-only migration that leaves bucket visibility and read policy configuration unchanged, removes the three observed broad mutation policies, and restricts authenticated insert/update/delete to objects whose first folder is the caller's UID. It deliberately adds no SELECT policy and makes no signed-URL conversion or bucket visibility change. MAIN's existing owner-folder upload behavior is retained.

| Storage operation | Verified production behavior | Candidate MAIN behavior |
|---|---|---|
| Read / display | Public bucket; public URLs; no avatar object SELECT policy in the inspected policy list. | Bucket setting and SELECT policy state unchanged. |
| Upload / replace | Public-role insert/update policies constrain only `bucket_id = 'avatars'`. | Authenticated owner can mutate objects only inside their UID folder. |
| Delete | Public-role delete policy constrains only the bucket. | Authenticated owner can delete only inside their UID folder. |

### Status and remaining evidence

PARTIALLY RESOLVED. No object was uploaded/replaced/deleted. The migration is unapplied and must be checked against the exact production policy names, `storage.objects` grants, bucket configuration, and any other policies on a disposable schema before approval. Public visibility is an existing production behavior, not a newly introduced change.

## 4. Order lifecycle notification events

### Verified remote findings

- `create_order` and payment-proof submission did not create an order lifecycle notification in the inspected production flow.
- `verify_payment_proof` changed the proof to verified and order to paid/confirmed, but did not persist `payment_verified`.
- Production `start_order_processing` persists the `fulfillment_started` event with a deterministic event key.
- Shipping and delivery were direct order updates without corresponding persisted events. `cancel_order` restored reserved stock and cancelled the order without a cancellation event.
- Production `send-push-notification` is v17. Its lifecycle path requires an existing notification row, an admin caller, enabled preference, and a registered token. `notification_push_deliveries` uses unique event keys and `sending`/`accepted`/`failed` states; failed/stale claims can be retried by reinvocation, but no scheduled order-event retry worker exists.
- Catalog outbox triggers filter catalog events; order lifecycle events do not enter that outbox.
- The sender treats a missing preference row as disabled. No preference/auth-user trigger was found in the inspected production metadata.

### MAIN/STAGING comparison and correction

MAIN already dispatched `fulfillment_started`; hooks now dispatch `payment_verified`, `order_shipped`, and `order_delivered` only after successful transitions. A source-only migration persists deterministic notification rows in payment verification and fulfillment transition RPCs. The payment event insert is in the transaction and fails the transition if persistence fails; duplicate event keys use `ON CONFLICT DO NOTHING`. The existing v17 sender is unchanged.

| Lifecycle step | Production before this pass | MAIN source after this pass |
|---|---|---|
| Order creation | No lifecycle event observed. | No new event added. |
| Payment-proof submission | No lifecycle event observed. | No new event added. |
| Payment verification / confirmation | Order becomes paid/confirmed; no event persisted. | `payment_verified` is inserted transactionally; then v17 is invoked. |
| Processing | Persists `fulfillment_started`. | Existing RPC and event preserved; sender invoked after RPC success. |
| Shipping | Direct status update; no event persisted. | New RPC persists deterministic `order_shipped`; then v17 is invoked. |
| Delivery | Direct status update; no event persisted. | New RPC persists deterministic `order_delivered`; then v17 is invoked. |
| Cancellation | Owner cancellation releases reserved stock; no event persisted. | No cancellation event added; admin cancellation semantics remain a separate unresolved transition. |

### Status and remaining evidence

PARTIALLY RESOLVED. Static tests verify sequencing, event keys, and supported event contracts. No lifecycle transition, preference state, push, retry, or duplicate was exercised against a live or disposable database. Best-effort push invocation errors are logged; unlike catalog events, order notifications do not have a scheduled outbox retry path. Confirm the new SQL against the deployed schema and test enabled/disabled preferences, failures, retries, and duplicates using isolated identities before rollout. Cancellation remains outside the deployed v17 event contract and is not added.

## 5. Notification deletion permissions

### Verified remote findings

- Production has no authenticated notification DELETE policy or table grant; users can select their own notifications and update only `is_read`.
- The observed policy names are `notifications_select_own` and `notifications_update_own_read_state`.
- STAGING adds owner DELETE and table DELETE permission.
- Deleting a notification can cascade to catalog outbox and push-delivery rows, removing idempotency/delivery evidence.
- No admin deletion distinction was found in the production permission model.

| Operation | Customer | Admin/staff | Cross-user |
|---|---|---|---|
| Read notifications | Own rows only. | No separate broad admin read policy observed. | Denied by owner RLS. |
| Mark read/unread | Own `is_read` column only. | No separate admin update policy observed. | Denied by owner RLS. |
| Delete one / bulk delete | Not granted; no DELETE policy. | Not granted through a separate admin policy. | Denied. |

### Status and disposition

RESOLVED as a safe application implementation: retain the production no-physical-delete policy and add owner-authorized soft deletion. MAIN now supports swipe delete, long-press selection, bulk delete, select-all/deselect-all, clear-all, loading feedback, and unread-count synchronization. The migration adds `deleted_at` and owner-scoped RPCs while preserving notification, outbox, and push-delivery rows. No remote notification row or policy was changed.

## 6. STAGING migration ledger

### Read-only snapshot

- Snapshot project: STAGING (`gctjqkqjhtgtutqnwnhg`).
- The ledger contains 14 unique `version`/`name` entries, from `20261107114000` through `20261118123000`.
- All 14 version/name pairs match the corresponding local STAGING migration filenames.
- The ledger exposes `version`, `name`, and `statements`; it has no checksum column.
- The shared `20261106000100` Notification Center prerequisite file is not present in this STAGING ledger.
- The historical `20260718000000` entry was left untouched.

### Classification and remaining evidence

PARTIALLY RESOLVED. The conflicting reports are resolved for the 14 version/name identities, not for SQL checksums or exact execution-body equivalence. The prerequisite's STAGING application state remains unverified; production application evidence is not substituted for STAGING evidence. Preserve the remote ledger. If exact body equivalence is required, retrieve and normalize the recorded statement arrays for comparison to each local file; do not repair, insert, delete, rename, or replay remote history.

## MAIN files changed for this six-blocker pass

### Modified

- `hooks/useOrderCreation.ts`
- `hooks/useAdminPayments.ts`
- `hooks/useAdminProducts.ts`
- `services/orderFulfillmentService.ts`
- `app/notifications.tsx`
- `types/index.ts`
- `app/(tabs)/profile.tsx`
- `app/profile/settings/help-center.tsx`
- `app/profile/orders/[id].tsx`
- `app/admin/orders/[id].tsx`
- `utils/openAddressInMaps.ts`
- `scripts/reconciliation-regression.test.mjs`
- `outputs/staging-to-main-reconciliation/FINAL_STAGING_TO_MAIN_PARITY.md`
- `outputs/staging-to-main-reconciliation/FEATURE_PARITY_MATRIX.md`
- `outputs/staging-to-main-reconciliation/DATABASE_MIGRATION_RECONCILIATION.md`
- `outputs/staging-to-main-reconciliation/EDGE_FUNCTION_RECONCILIATION.md`
- `outputs/staging-to-main-reconciliation/IMPLEMENTATION_CHANGELOG.md`
- `outputs/staging-to-main-reconciliation/REMAINING_BLOCKERS.md`
- `outputs/staging-to-main-reconciliation/TEST_RESULTS.md`

### Added

- `supabase/migrations/20261119130000_order_lifecycle_event_integrity.sql` — source-only, unapplied.
- `supabase/migrations/20261119131000_harden_profile_avatar_access.sql` — source-only, unapplied.
- `supabase/migrations/20261119132000_notification_soft_delete.sql` — source-only, unapplied.
- `outputs/staging-to-main-reconciliation/SIX_BLOCKERS_RESOLUTION_REPORT.md`

No files were deleted. Earlier unrelated/pre-existing MAIN worktree changes are not attributed to this pass and were preserved.

## Verification

| Check | Result |
|---|---|
| `npm run typecheck` | Passed. |
| `npm run test:admin-order-navigation` | Passed, 3/3. |
| `npm run test:reconciliation` | Passed, 15/15. |
| `npm run test:auth-notifications` | Passed, 4/4. |
| `npm run test:catalog-notifications` | Passed, 11/11. |
| `npm run test:supabase-workflow` | Passed, 14/14. |
| Total targeted Node tests | 47 passed, 0 failed. |

These are static/source and workflow-guard tests. No live or disposable database integration test, Edge Function delivery test, Storage operation, migration execution, or order workflow was run. Existing production v17/v1 Edge Functions and scheduler were not modified.

## Recommended future operations (not performed)

1. Validate both new SQL migrations against a disposable schema recreated from verified production definitions; review grants, RLS policy names, function ownership, and transition constraints. Preserve the dependency that `20261119122000_admin_profile_role_rpc.sql` precedes profile column-grant hardening.
2. Run isolated integration tests for order creation/reservations/transitions, notification preferences/idempotency/retries, profile/device-token authorization, and avatar access.
3. Obtain the STAGING prerequisite ledger/statement evidence if its application state or exact applied SQL is required.
4. Only after independent review and explicit authorization, plan a forward-only production migration and coordinated app rollout. No remote changes are authorized by this report.
