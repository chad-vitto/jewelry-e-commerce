# Four Different and Six Blocked Resolution Report

## Working checklist

### DIFFERENT

1. `send-push-notification`
2. Catalog event/outbox/fencing SQL and scheduler layout
3. Package and local build configuration
4. Migration and deployment documentation/artifacts

### BLOCKED

1. Checkout, inventory reservations and order transitions
2. Admin fulfillment, shipping, cancellation and refunds
3. Profile image upload and avatar storage
4. Order lifecycle notifications
5. Notification preferences, device tokens and staff address visibility
6. Rewards

## Four DIFFERENT areas

### 1. send-push-notification

- **Original root cause:** STAGING differs in direct-send compatibility and implementation structure.
- **Evidence:** MAIN deployed v17 and the live-tested two-phone production contract were verified; the STAGING source removes or changes contracts MAIN depends on.
- **Resolution:** RESOLVED by preserving MAIN v17 and not substituting STAGING.
- **Files changed:** None for this reconciliation pass.
- **Tests:** Catalog and reconciliation suites pass.

### 2. Catalog event/outbox/fencing SQL and scheduler layout

- **Original root cause:** STAGING has a staging cron layout and migration numbering; MAIN uses separately managed production scheduling.
- **Evidence:** Four canonical production SQL bodies match available execution artifacts; production worker v1 and five-minute scheduler are verified.
- **Resolution:** RESOLVED by preserving canonical MAIN SQL and the separate production scheduler.
- **Files changed:** No source change in this pass.
- **Tests:** `npm run test:catalog-notifications` 11/11 and `npm run test:supabase-workflow` 14/14.

### 3. Package and local build configuration

- **Original root cause:** STAGING includes a catalog-transfer utility and admin-navigation test script absent from MAIN.
- **Evidence:** Supabase configs compare equal; catalog-transfer tooling writes database/storage data and remains project-specific.
- **Resolution:** Migrated only the safe admin-order navigation test/script. Catalog-transfer tooling remains STAGING-ONLY.
- **Files changed:** `package.json`, `scripts/admin-order-navigation.test.mjs`.
- **Tests:** `npm run test:admin-order-navigation` 3/3.

### 4. Migration and deployment documentation/artifacts

- **Original root cause:** Environment-specific reports and ledgers describe different projects.
- **Evidence:** Production and STAGING project refs, ledgers, and report artifacts are identified separately.
- **Resolution:** Report directories now distinguish production evidence, STAGING ledger evidence, and local source-only migrations.
- **Files changed:** Reconciliation reports under `outputs/staging-to-main-reconciliation/`.
- **Tests:** Migration workflow suite 14/14.

## Six BLOCKED areas

### 1. Checkout, inventory reservations and order transitions

- **Original blocker:** STAGING's expiry/consumption reservation model differs from production.
- **Evidence discovered:** Production `create_order`, `cancel_order`, `verify_payment_proof`, `reject_payment_proof`, `refund_order`, `start_order_processing`, and reservation table shape were read-only inspected. MAIN checkout already calls `create_order`; customer cancellation already calls `cancel_order`.
- **Resolution:** PARTIALLY RESOLVED. Safe app paths are preserved and tested statically.
- **Files changed:** No additional change in this pass.
- **Remaining dependency:** Disposable or isolated database integration, stock/reservation consistency, and existing-order reconciliation.
- **Final classification:** PARTIALLY RESOLVED.

### 2. Admin fulfillment, shipping, cancellation and refunds

- **Original blocker:** Exact production transition signatures and deployed RPC state differed from STAGING.
- **Evidence discovered:** Production processing, shipping, delivery, cancellation, refund, and verification behaviors were inspected.
- **Resolution:** PARTIALLY RESOLVED. MAIN uses guarded RPC calls and lifecycle dispatch after successful transitions. Local lifecycle migration is prepared.
- **Files changed:** `services/orderFulfillmentService.ts`, `hooks/useAdminProducts.ts`, `hooks/useAdminPayments.ts`, `supabase/migrations/20261119130000_order_lifecycle_event_integrity.sql`.
- **Remaining dependency:** Disposable SQL validation and isolated transition tests.
- **Final classification:** PARTIALLY RESOLVED.

### 3. Profile image upload and avatar storage

- **Original blocker:** Public avatar visibility and broad write policies/grants were not reconciled.
- **Evidence discovered:** `avatars` is public; broad avatar mutation policies/grants exist; MAIN already uploads UID-folder paths.
- **Resolution:** PARTIALLY RESOLVED. Avatar replacement now uploads first and then removes the previous owner avatar as best-effort cleanup. Local owner-policy migration preserves public reads and narrows writes.
- **Files changed:** `app/profile/edit.tsx`, `supabase/migrations/20261119131000_harden_profile_avatar_access.sql`, reconciliation tests.
- **Remaining dependency:** Migration deployment approval and isolated upload/update/delete integration testing.
- **Final classification:** PARTIALLY RESOLVED.

### 4. Order lifecycle notifications

- **Original blocker:** Production did not persist every lifecycle event and lacked a scheduled order-event retry worker.
- **Evidence discovered:** Production v17 requires a persisted event, preference, recipient token, and admin authorization. Production only persisted `fulfillment_started`.
- **Resolution:** PARTIALLY RESOLVED. MAIN dispatches payment, processing, shipping, and delivery events after successful transitions; a local migration persists deterministic payment/shipping/delivery rows. Catalog outbox behavior remains separate.
- **Files changed:** `hooks/useAdminPayments.ts`, `services/orderFulfillmentService.ts`, `hooks/useAdminProducts.ts`, `services/orderNotificationService.ts`, `supabase/migrations/20261119130000_order_lifecycle_event_integrity.sql`.
- **Remaining dependency:** Disposable SQL validation and isolated preference/retry/duplicate/live-device lifecycle tests.
- **Final classification:** PARTIALLY RESOLVED.

### 5. Notification preferences, device tokens and staff address visibility

- **Original blocker:** Profile/policy state and device-token lifecycle were not fully integrated.
- **Evidence discovered:** Production device-token policies are owner-scoped and use `(user_id, expo_push_token)` uniqueness. Profile policies/grants are broad. Staff address and notification preference migrations are forward-only.
- **Resolution:** PARTIALLY RESOLVED. Device-token upsert and owner-scoped sign-out removal were implemented. Local profile, address, and preference migrations remain prepared.
- **Files changed:** `services/pushNotificationService.ts`, `store/authStore.ts`, `supabase/migrations/20261119120000_admin_shipping_address_read.sql`, `supabase/migrations/20261119121000_notification_preferences_owner_access.sql`, `supabase/migrations/20261119122000_admin_profile_role_rpc.sql`, `supabase/migrations/20261119131000_harden_profile_avatar_access.sql`.
- **Remaining dependency:** Migration deployment approval and disposable RLS integration testing.
- **Final classification:** PARTIALLY RESOLVED.

### 6. Rewards

- **Original blocker:** No rewards schema or service contract exists.
- **Evidence discovered:** Both repositories contain only a coming-soon Rewards card.
- **Resolution:** BLOCKED BY MISSING EVIDENCE.
- **Files changed:** None.
- **Missing evidence:** Balance schema, ledger/transaction design, earning/redemption rules, authorization model, expiry rules, UI contract, and controlled test data.
- **Final classification:** BLOCKED BY MISSING EVIDENCE.

## Migration ledger

The STAGING ledger snapshot has 14 unique version/name pairs matching local STAGING migration filenames and no checksum column. The shared `20261106000100` prerequisite is absent from the STAGING ledger. Historical `20260718000000` remains untouched. Remote migration history was not repaired.

## Verification

| Check | Result |
|---|---|
| `npm run typecheck` | Passed |
| `npm run test:admin-order-navigation` | 3/3 passed |
| `npm run test:reconciliation` | 15/15 passed |
| `npm run test:auth-notifications` | 4/4 passed |
| `npm run test:catalog-notifications` | 11/11 passed |
| `npm run test:supabase-workflow` | 14/14 passed |

**Total:** 47 passed, 0 failed.

Docker is unavailable in the environment, so no disposable PostgreSQL migration integration database was started. All six new/forward migrations remain unapplied and unvalidated by live SQL execution.

## Final feature classification

| Classification | Count |
|---|---:|
| COMPLETE | 17 |
| PARTIAL | 5 |
| MISSING | 0 |
| DIFFERENT | 0 |
| STAGING-ONLY | 2 |
| BLOCKED | 1 |
| MAIN-ONLY | 0 |
| **Total** | **25** |

## Remaining required authorization

- Approve and apply any of the six local forward-only migrations in a separately controlled environment.
- Approve disposable database validation and isolated order/lifecycle/profile/avatar/device-token tests.
- Supply a verified Rewards backend specification if Rewards is intended functionality.

## Safety confirmation

Production and staging were unchanged. No remote SQL, migration, data, Edge Function, secret, Vault, cron, scheduler, bucket, policy, or storage mutation occurred. No commit or push occurred.
