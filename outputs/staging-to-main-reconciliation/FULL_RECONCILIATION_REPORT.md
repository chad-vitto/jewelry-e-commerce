# Staging-to-MAIN Reconciliation

## Result

MAIN now contains the safe, application-level changes identified in staging, plus forward-only SQL sources for owner-scoped notification preferences, staff-only order-address reads, and hardened admin role changes. The new SQL files have **not** been applied. The reconciliation is therefore partial: order/inventory RPCs, broader RLS/storage changes, and database-backed lifecycle events still require production-schema and deployment review.

No staging or production infrastructure was modified. No migration was executed, no Edge Function was deployed, no secret or scheduler setting was changed, and no commit or push was made.

## Comparison baseline

- Both repositories were on branch `main`.
- MAIN HEAD: `6081565729f167e0e4fae756ebe018df27534f2d`.
- STAGING HEAD: `ef873dd876186f231b567643ce402f0590d36433`, the shared base. MAIN was one commit ahead; there were no staging-only commits.
- The baseline working-tree comparison contained 334 paths: 224 identical, 32 same-path content differences, 63 STAGING-only paths, and 15 MAIN-only paths. Thus **95 staging-side path deltas** (32 + 63) were reviewed. This is a path-level count, not a feature count; generated outputs, local Supabase `.temp` files, and environment-file contents are not treated as application features.
- STAGING also had uncommitted and untracked work. Fifteen reconciliation-relevant migration files were inventoried (the shared Notification Center prerequisite plus 14 staging-specific files). Historical STAGING ledger reports conflict, and the available production ledger artifacts are not treated as STAGING evidence; no claim is made that every staging-specific file was applied there.
- Counts above are the pre-implementation baseline. Reconciliation-owned files and the requested reports were added afterwards. Pre-existing dirty changes in MAIN were preserved.

## Feature classification totals

The final feature matrix expands notification deletion and shared action gaps into 25 functional areas:

| Classification | Areas |
|---|---:|
| COMPLETE | 17 |
| PARTIAL | 5 |
| MISSING | 0 |
| DIFFERENT | 0 |
| STAGING-ONLY | 2 |
| BLOCKED | 1 |
| **Total** | **25** |

“MISSING” is zero because every clearly safe, self-contained application change was migrated. The remaining absent behavior is classified BLOCKED or STAGING-ONLY rather than silently omitted. “Complete” describes source-level parity only; it does not mean a new migration was applied to production.

The seven areas previously classified PARTIAL were resolved at source level or reclassified as genuine blockers: five are now COMPLETE (order detail/address-read source, product creation timing, inbox/preferences, admin role changes, regression coverage); lifecycle event persistence and device/profile access remain BLOCKED pending exact deployed database evidence.

## Safe changes implemented

The following ten implementation areas were migrated or completed in MAIN:

1. App-start foreground notification presentation and Android notification channel.
2. Owner-scoped customer order reads with a distinct staff-authorized admin detail hook.
3. Staff-only shipping-address SELECT policy source.
4. Owner-scoped notification-preference RLS and explicit client grants.
5. Admin role changes through a guarded RPC, with self-demotion/final-admin protection and column-scoped profile editing grants.
6. Order-processing notification dispatch using the existing persisted `fulfillment_started` event and deployed event contract.
7. Payment-proof rejection through the existing guarded RPC.
8. Event-specific notification icons and stale-response protection for inbox reloads.
9. Product creation validation and notification dispatch only after product/image persistence succeeds.
10. Deno TypeScript import annotation required for MAIN's worker to pass the repository TypeScript check.

The forward-only migrations are source-only and unapplied: admin shipping-address read, owner notification preferences, admin role RPC, lifecycle event integrity, profile/avatar hardening, and notification soft deletion.

## Remaining parity gaps

- The staging checkout, reservation, expiration, cancellation, refund, and payment-verification RPC set depends on tables and constraints that are absent from MAIN's migration history and whose production state has not been reconciled. Do not copy or execute it without a schema/deployment plan.
- Payment-verified, shipped, and delivered notifications depend on staging RPCs that persist matching inbox events. MAIN's deployed sender requires persisted lifecycle events for that path. Only `fulfillment_started` is currently safe to dispatch from MAIN.
- Device-token table policies, profile-baseline RLS, avatar bucket visibility/policies, and the auth-user profile trigger need production schema and existing-policy review.
- STAGING physical notification deletion is intentionally not migrated. MAIN implements owner-authorized soft deletion in application code and local migration `20261119132000_notification_soft_delete.sql`, preserving outbox and push-delivery audit records.
- MAIN's production `send-push-notification` v17 source is intentionally retained rather than replaced by the substantially different staging implementation.
- Staging-specific catalog-transfer tooling and cron setup remain excluded.

See [FEATURE_PARITY_MATRIX.md](./FEATURE_PARITY_MATRIX.md), [DATABASE_MIGRATION_RECONCILIATION.md](./DATABASE_MIGRATION_RECONCILIATION.md), [EDGE_FUNCTION_RECONCILIATION.md](./EDGE_FUNCTION_RECONCILIATION.md), and [REMAINING_BLOCKERS.md](./REMAINING_BLOCKERS.md) for per-area evidence.

## Final verification

- MAIN TypeScript check: passed.
- MAIN reconciliation regression tests: 15/15 passed, including notification soft deletion, device-token removal, and profile/support/map behavior.
- MAIN admin-order navigation tests: 3/3 passed.
- MAIN auth/notification tests: 4/4 passed.
- MAIN catalog-notification tests: 11/11 passed.
- MAIN Supabase workflow tests: 14/14 passed.
- MAIN Edge Function checks: both entry points passed `deno check`.
- STAGING auth-callback and icon tests were rerun: 2/4 passed; the two failing assertions are stale (OTP expects only `'signup'`; delivered icon expects `Bell` instead of `PackageCheck`). Corrected MAIN-side equivalents pass 4/4. STAGING catalog-transfer tests: 8/8 passed.
- All four production-applied migration SQL bodies match their local MAIN sources and verified execution artifacts. One production-applied prerequisite migration remains untracked.
- No local checkout/inventory/order-lifecycle test files are present; behavior remains unverified against a disposable database. No migrations were applied.
- No migration execution, Edge Function deployment, production/staging write, live order, payment, or customer notification was performed for this reconciliation.

Detailed output and changed-file lists are in [TEST_RESULTS.md](./TEST_RESULTS.md) and [IMPLEMENTATION_CHANGELOG.md](./IMPLEMENTATION_CHANGELOG.md).
