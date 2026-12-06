# Final Staging-to-MAIN Parity

## Result

**Full parity is not achieved and is not claimed.** All reviewed differences are classified. The six remaining areas were investigated using read-only production/STAGING evidence; source-level fixes and two forward-only migrations were added to MAIN where supported. The new migrations remain unapplied and unvalidated against a disposable production-equivalent schema. Nothing was deployed or applied to either Supabase project.

## Comparison baseline

- **95 staging-side path deltas** were reviewed across the baseline working trees (32 same-path differences and 63 STAGING-only paths); this is a path count, not a feature count.
- **22 feature areas** and **15 reconciliation-relevant STAGING migration files** were classified below.
- Both repositories were on `main`; MAIN was one commit ahead of the shared base, with no staging-only commits. Dirty/untracked work in both repositories was preserved.
- The read-only STAGING ledger snapshot contains 14 version/name pairs matching local STAGING-specific migration filenames; the shared Notification Center prerequisite is absent. Its `statements` field has no checksum companion, so exact SQL-body equivalence is not claimed. Production evidence is not treated as STAGING evidence.

## Final feature matrix

| # | Feature area | Final classification | Final disposition |
|---:|---|---|---|
| 1 | Home, shop, product detail, category, cart and shared storefront UI | COMPLETE | Existing MAIN implementation retained. |
| 2 | Theme system and shared styling | COMPLETE | MAIN `useTheme()` / `AppColors` architecture retained. |
| 3 | Email confirmation and PKCE callback | COMPLETE | Existing flow preserved; corrected MAIN tests pass. |
| 4 | Checkout, order creation, inventory reservations and expiration | PARTIAL | Production `create_order`, reservations, cancellation, and stock behavior are verified. MAIN uses the RPC and cancellation path, but live stock/reservation integration remains pending. |
| 5 | Customer order history/detail and admin order detail | COMPLETE | Owner-scoped customer reads, staff detail hook and staff-address policy source represented; migration is unapplied. |
| 6 | Admin fulfillment transitions, shipping, cancellation and refunds | PARTIAL | Production transition RPC behavior is verified; MAIN has lifecycle dispatch and local RPC source, but disposable/live fulfillment validation remains pending. |
| 7 | Profile image upload and avatar storage | PARTIAL | Public bucket and owner-folder behavior are implemented; replacement/removal source was added, but Storage policy migration is unapplied. |
| 8 | Product admin creation and catalog notification timing | COMPLETE | Validation and dispatch-after-persistence behavior migrated. |
| 9 | Promotions admin and catalog events | COMPLETE | MAIN event behavior and production SQL preserved. |
| 10 | Order lifecycle notifications | PARTIAL | Production `fulfillment_started` and local payment/shipping/delivery event source are verified; live preference/retry/duplicate/device validation remains pending. |
| 11 | Notification inbox, unread state and preferences | COMPLETE | Event icons, stale-reload protection and owner preference policy source represented. |
| 12 | Notification swipe-to-delete | COMPLETE (application) | MAIN uses owner-authorized soft deletion, preserves audit/outbox rows, and provides loading/error feedback; migration is unapplied. |
| 13 | Notification bulk delete/select-all/clear-all | COMPLETE (application) | MAIN provides long-press selection, select-all, confirmation, bulk/clear RPC calls, and badge/unread synchronization; migration is unapplied. |
| 14 | Admin profile-role changes | COMPLETE | Guarded RPC, final-admin/self-demotion protection and client call represented; SQL is unapplied. |
| 15 | Preferences, device tokens and staff address visibility | PARTIAL | Device-token upsert and sign-out removal are implemented and owner-scoped; profile/preference policy migrations remain unapplied. |
| 16 | `send-push-notification` | COMPLETE | MAIN's verified production v17 is preserved; STAGING's different implementation was not substituted. |
| 17 | Catalog event/outbox/fencing SQL and scheduler layout | COMPLETE | MAIN production SQL bodies match artifacts and the separate five-minute scheduler remains intact. |
| 18 | `process-catalog-notification-outbox` | COMPLETE | Source behavior retained; Deno validation passes; deployed v1 unchanged. |
| 19 | Scheduler activation | STAGING-ONLY | STAGING's one-minute job is not copied or applied to production. |
| 20 | Regression scripts and package scripts | COMPLETE | MAIN coverage includes corrected auth/icon assertions and migration-artifact comparison. |
| 21 | Catalog data transfer utility and manifests | STAGING-ONLY | Write-capable, project-specific tooling remains isolated to STAGING. |
| 22 | Package and local build configuration | COMPLETE | Project-specific scripts/dependencies retained; safe admin-order navigation test and script are now in MAIN. |
| 23 | Profile-edit, Help Center, and shipping-map actions | COMPLETE | Profile route, mail composer, and Apple/Google Maps actions replace shared placeholders. |
| 24 | Migration and deployment documentation/artifacts | COMPLETE | Environment-specific evidence and migration-ledger findings are reconciled; STAGING artifacts remain isolated. |
| 25 | Rewards | BLOCKED | Both repositories show coming-soon UI; no verified reward schema or redemption workflow exists. |

### Exact feature totals

| Classification | Count |
|---|---:|
| COMPLETE | 17 |
| PARTIAL | 5 |
| MISSING | 0 |
| DIFFERENT | 0 |
| STAGING-ONLY | 2 |
| BLOCKED | 1 |
| **Total** | **25** |

The prior seven PARTIAL areas are accounted for. Notification deletion is now application-COMPLETE with an unapplied soft-delete migration. Profile/lifecycle/fulfillment/checkout/avatar remain backend-dependent or evidence-dependent. Rewards is the only intentionally placeholder feature with no verified backend contract.

Feature parity classification is distinct from investigation status: application parity is substantially complete, while controlled backend migration and isolated integration verification remain pending.

## Migration reconciliation

### Production-applied migrations

All four recorded production migration names were compared with the available execution artifacts. Executable SQL bodies now match exactly:

| Version | Applied name | MAIN SQL source | Git status | Result |
|---|---|---|---|---|
| `20261106000100` | `create_notification_center` | `supabase/migrations/20261106000100_create_notification_center.sql` | Untracked | Exact match, including the production `PUBLIC, anon` function revoke. |
| `20261118103000` | `catalog_notification_events` | `supabase/migrations/20261118103000_catalog_notification_events.sql` | Tracked | Exact match. |
| `20261118113000` | `catalog_notification_outbox` | `supabase/migrations/20261118113000_catalog_notification_outbox.sql` | Tracked | Exact match, including `pg_net WITH SCHEMA extensions`. |
| `20261118123000` | `catalog_outbox_fencing` | `supabase/migrations/20261118123000_catalog_outbox_fencing.sql` | Tracked | Exact match. |

Thus **3 of 4 files are Git-tracked**; the prerequisite file remains untracked and unstaged. The source corrections do not alter the remote migration ledger or apply SQL. Historical `20260718000000` remains untouched.

### All 15 reconciliation-relevant STAGING migrations

| Staging migration | MAIN representation / classification |
|---|---|
| `20261106000100_create_notification_center.sql` | Production prerequisite source matches verified production artifact; untracked in MAIN. |
| `20261107114000_staging_profile_security_baseline.sql` | PARTIAL/BLOCKED: guarded role RPC exists; production profile policy/grant gap is verified and hardening source added, but unapplied. |
| `20261107120500_staging_catalog_profile_notifications.sql` | PARTIAL/BLOCKED: production device-token owner policies and public avatar bucket are verified; profile/avatar hardening source is unapplied. |
| `20261107123000_staging_order_checkout_fulfillment.sql` | BLOCKED: production RPC and reservation shapes are verified but differ from STAGING; do not copy expiry/cleanup semantics or reconcile production orders here. |
| `20261107131500_staging_auth_profile_trigger.sql` | BLOCKED: deployed auth triggers/profile creation behavior not verified. |
| `20261107133000_staging_device_tokens_select.sql` | BLOCKED: production device-token owner policies and upsert uniqueness are verified; STAGING's broader SELECT change is not needed in MAIN. |
| `20261112110000_staging_payment_proof_reservation_guard.sql` | BLOCKED: depends on unverified reservation schema. |
| `20261112120000_staging_admin_shipping_address_read.sql` | Represented by `20261119120000_admin_shipping_address_read.sql`; source-only/unapplied. |
| `20261112130000_staging_notification_preferences_update_grant.sql` | Represented by owner-scoped `20261119121000_notification_preferences_owner_access.sql`; source-only/unapplied. |
| `20261112164300_staging_payment_verification_confirms_order.sql` | BLOCKED: changes payment/order state transitions and depends on reservations. |
| `20261112172200_staging_order_lifecycle_notifications.sql` | BLOCKED: equivalent source-only MAIN lifecycle event migration added; it remains unapplied and needs isolated idempotency/delivery tests. |
| `20261112203100_staging_notification_delete_policy.sql` | BLOCKED/INTENTIONALLY EXCLUDED: production no-delete permissions verified; STAGING deletion can erase outbox/delivery idempotency evidence. |
| `20261118103000_staging_catalog_notification_events.sql` | Production behavior represented; MAIN production SQL body matches execution artifact. |
| `20261118113000_staging_catalog_notification_outbox.sql` | Production behavior represented; STAGING scheduler/layout intentionally differs. |
| `20261118123000_staging_catalog_outbox_fencing.sql` | Production behavior represented; STAGING cron changes intentionally excluded. |

**Migration totals:** all 15 STAGING files are reviewed and classified; 14 STAGING-specific ledger version/name pairs match local filenames, while the shared prerequisite is absent from that ledger. The ledger has no checksum field, so exact STAGING SQL-body equivalence is not claimed. Four production-applied SQL bodies match their available execution artifacts. Six relevant MAIN forward-only migrations are present and unapplied; the latest three cover lifecycle integrity, profile/avatar access, and notification soft deletion.

The three MAIN migrations were reviewed for dependency order and source invariants:

- `20261119120000_admin_shipping_address_read.sql`
- `20261119121000_notification_preferences_owner_access.sql`
- `20261119122000_admin_profile_role_rpc.sql`

They remain unapplied and require validation against a disposable schema matching verified production before separate deployment approval.

The six-blocker pass also added two unapplied, source-only migrations:

- `20261119130000_order_lifecycle_event_integrity.sql`
- `20261119131000_harden_profile_avatar_access.sql`

The notification parity pass added:

- `20261119132000_notification_soft_delete.sql`

Read-only production evidence now verifies reservation/order RPC behavior, profile/device-token policy shape, and avatar bucket visibility. The STAGING ledger has 14 unique version/name entries matching 14 local migration filenames, no checksum column, and no `20261106000100` prerequisite entry. Exact STAGING SQL-body equivalence is not claimed.

## Edge Functions

- `send-push-notification`: production **v17**, preserved; no redeployment.
- `process-catalog-notification-outbox`: production **v1**, preserved; no redeployment.
- Both MAIN Edge Function entry points passed `deno check`.
- STAGING implementations and scheduler behavior were not deployed or copied over production-specific behavior.

## Verification

| Verification | Result |
|---|---|
| MAIN `npm run typecheck` | Passed. |
| MAIN `npm run test:admin-order-navigation` | 3/3 passed. |
| MAIN `npm run test:reconciliation` | 15/15 passed. |
| MAIN `npm run test:auth-notifications` | 4/4 passed. |
| MAIN `npm run test:catalog-notifications` | 11/11 passed. |
| MAIN `npm run test:supabase-workflow` | 14/14 passed. |
| MAIN Edge Function `deno check` | Both functions passed in the previous reconciliation pass; no Edge Function source changed in this six-blocker pass. |
| STAGING auth-callback/icon tests rerun | 2/4 passed; two stale assertions remain in STAGING, which was not edited. Corrected MAIN equivalents pass 4/4. |
| STAGING catalog-transfer tests | 8/8 passed; no transfer was run. |

MAIN automated test suites rerun for this pass: **47 passed, 0 failed** across the five npm suites. The checkout/inventory/order-lifecycle test suites do not exist in MAIN's current script inventory, and no disposable database was available; those workflows are not claimed runtime-verified.

## MAIN file changes

Reconciliation-owned modified files:

- `app/_layout.tsx`
- `app/admin/orders/[id].tsx`
- `app/admin/products/newProduct.tsx`
- `app/admin/users.tsx`
- `app/profile/edit.tsx`
- `hooks/index.ts`
- `hooks/useAdminProducts.ts`
- `hooks/useAdminUsers.ts`
- `hooks/useImageUpload.ts`
- `hooks/useNotificationInbox.ts`
- `hooks/useOrders.ts`
- `hooks/usePaymentProof.ts`
- `hooks/usePaymentProofs.ts`
- `package.json`
- `scripts/reconciliation-regression.test.mjs`
- `services/orderFulfillmentService.ts`
- `services/pushNotificationService.ts`
- `supabase/functions/process-catalog-notification-outbox/index.ts`
- `supabase/migrations/20261106000100_create_notification_center.sql`
- `supabase/migrations/20261118113000_catalog_notification_outbox.sql`
- `outputs/staging-to-main-reconciliation/FULL_RECONCILIATION_REPORT.md`
- `outputs/staging-to-main-reconciliation/FEATURE_PARITY_MATRIX.md`
- `outputs/staging-to-main-reconciliation/DATABASE_MIGRATION_RECONCILIATION.md`
- `outputs/staging-to-main-reconciliation/EDGE_FUNCTION_RECONCILIATION.md`
- `outputs/staging-to-main-reconciliation/IMPLEMENTATION_CHANGELOG.md`
- `outputs/staging-to-main-reconciliation/REMAINING_BLOCKERS.md`
- `outputs/staging-to-main-reconciliation/TEST_RESULTS.md`
- `outputs/production-catalog-notification-deployment/PRODUCTION_DEPLOYMENT_READINESS.md`

Reconciliation-owned added files:

- `app/notifications.tsx`
- `hooks/useAdminOrder.ts`
- `services/notificationInboxService.ts`
- `services/orderNotificationService.ts`
- `scripts/auth-callback.test.mjs`
- `scripts/notification-icons.test.mjs`
- `scripts/reconciliation-regression.test.mjs`
- `supabase/migrations/20261119120000_admin_shipping_address_read.sql`
- `supabase/migrations/20261119121000_notification_preferences_owner_access.sql`
- `supabase/migrations/20261119122000_admin_profile_role_rpc.sql`
- `outputs/staging-to-main-reconciliation/FINAL_STAGING_TO_MAIN_PARITY.md`

No reconciliation-owned MAIN files were deleted. Unrelated or pre-existing dirty worktree content was preserved and is not attributed here. No staging files were changed; no database, Edge Function, scheduler, secret or Storage change was made; no commit or push occurred.

### Six-blocker pass files

Modified:

- `hooks/useOrderCreation.ts`
- `hooks/useAdminPayments.ts`
- `hooks/useAdminProducts.ts`
- `services/orderFulfillmentService.ts`
- `scripts/reconciliation-regression.test.mjs`
- `outputs/staging-to-main-reconciliation/FINAL_STAGING_TO_MAIN_PARITY.md`
- `outputs/staging-to-main-reconciliation/FEATURE_PARITY_MATRIX.md`
- `outputs/staging-to-main-reconciliation/DATABASE_MIGRATION_RECONCILIATION.md`
- `outputs/staging-to-main-reconciliation/EDGE_FUNCTION_RECONCILIATION.md`
- `outputs/staging-to-main-reconciliation/IMPLEMENTATION_CHANGELOG.md`
- `outputs/staging-to-main-reconciliation/REMAINING_BLOCKERS.md`
- `outputs/staging-to-main-reconciliation/TEST_RESULTS.md`

Added:

- `supabase/migrations/20261119130000_order_lifecycle_event_integrity.sql`
- `supabase/migrations/20261119131000_harden_profile_avatar_access.sql`
 - `supabase/migrations/20261119132000_notification_soft_delete.sql`
- `outputs/staging-to-main-reconciliation/SIX_BLOCKERS_RESOLUTION_REPORT.md`

## Remaining blockers

The six feature areas remain blocked for parity/rollout: checkout/reservations, admin fulfillment/cancellation/refunds, avatar access, lifecycle events, notification deletion, and device/profile access. Investigation results, exact remaining evidence, and separate future operations are in [SIX_BLOCKERS_RESOLUTION_REPORT.md](./SIX_BLOCKERS_RESOLUTION_REPORT.md) and [REMAINING_BLOCKERS.md](./REMAINING_BLOCKERS.md). The STAGING ledger snapshot resolves 14 version/name identities but cannot establish checksums; the shared prerequisite remains absent from its ledger.
