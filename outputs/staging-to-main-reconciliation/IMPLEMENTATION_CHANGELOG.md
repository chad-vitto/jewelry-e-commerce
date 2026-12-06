# Implementation Changelog

## Reconciliation-owned changes in MAIN

### Modified files

- `app/_layout.tsx` — initialize foreground notification presentation and Android notification channel.
- `app/admin/orders/[id].tsx` — use separate staff-authorized order hook.
- `app/admin/products/newProduct.tsx` — validate/catalog-notification timing after image persistence.
- `app/admin/users.tsx` — prevent self-role changes.
- `app/profile/edit.tsx` — store avatars under the authenticated user's folder.
- `hooks/index.ts` — export the admin order hook.
- `hooks/useAdminProducts.ts` — product creation validation and after-persistence notification dispatch.
- `hooks/useAdminUsers.ts` — use the hardened profile-role RPC instead of direct role-column updates.
- `hooks/useImageUpload.ts` — support owner-scoped storage folders.
- `hooks/useNotificationInbox.ts` — ignore stale reload responses.
- `hooks/useOrders.ts` — keep customer order reads owner-scoped.
- `hooks/usePaymentProof.ts` and `hooks/usePaymentProofs.ts` — use the existing guarded payment-rejection RPC.
- `package.json` — add the reconciliation and auth/notification regression test commands.
- `services/orderFulfillmentService.ts` — dispatch the existing persisted `fulfillment_started` event after a successful status mutation.
- `services/pushNotificationService.ts` — initialize/retain foreground notification behavior.
- `supabase/functions/process-catalog-notification-outbox/index.ts` — Deno import type-check annotation.

### Added files

- `app/notifications.tsx` — notification inbox presentation and event-specific icons.
- `hooks/useAdminOrder.ts`
- `services/notificationInboxService.ts`
- `services/orderNotificationService.ts`
- `scripts/reconciliation-regression.test.mjs` — focused coverage for the migrated behavior.
- `supabase/migrations/20261119120000_admin_shipping_address_read.sql`
- `supabase/migrations/20261119121000_notification_preferences_owner_access.sql`
- `supabase/migrations/20261119122000_admin_profile_role_rpc.sql`
- Eight reconciliation reports in this directory, including the final parity report.

The new source files and reports remain untracked because no commit was requested. Existing untracked work was preserved.

### Deleted files

- None.

The migration files above are source-only and unapplied. No production or staging SQL was executed.

## Final gap-closing pass

### Modified files

- `package.json` — added `test:auth-notifications`.
- `scripts/reconciliation-regression.test.mjs` — added exact comparison of production-applied SQL bodies with their execution artifacts.
- `supabase/functions/process-catalog-notification-outbox/index.ts` — changed the import suppression to `@ts-ignore` because Deno reported the prior `@ts-expect-error` as unused; both Deno and TypeScript checks now pass.
- `supabase/migrations/20261106000100_create_notification_center.sql` — added the production-verified revoke of `PUBLIC` and `anon` execution on `start_order_processing`.
- `supabase/migrations/20261118113000_catalog_notification_outbox.sql` — qualified the `pg_net` extension schema to match the verified production SQL.
- The seven existing reconciliation reports — updated final classifications, migration evidence, blockers, test results and changed-file history.
- `outputs/production-catalog-notification-deployment/PRODUCTION_DEPLOYMENT_READINESS.md` — corrected the superseded source-vs-artifact comparison.

### Added files

- `scripts/auth-callback.test.mjs` — correct assertions for PKCE, signup/email OTP, fragment sessions and credential-safe logging.
- `scripts/notification-icons.test.mjs` — assertions for actual event icon mappings.
- `outputs/staging-to-main-reconciliation/FINAL_STAGING_TO_MAIN_PARITY.md` — final matrix and remaining gaps.

No MAIN files were deleted. No file was staged, committed or pushed. Changes in STAGING were not made. Worktree changes predating this final pass remain preserved and are not attributed to this pass.

## Preserved pre-existing MAIN worktree changes

MAIN already had unrelated and earlier-task changes before this reconciliation. They were not reverted or attributed to this task. The current worktree also contains production verification artifacts under `outputs/production-catalog-notification-deployment/`, root-level untracked migration copies, local logs, and unrelated application/theme/auth/cart changes. Consult `git status --short --untracked-files=all` for the live full inventory; these pre-existing files were preserved.

## No infrastructure or Git operations

- No Edge Function deploy.
- No SQL execution or migration application.
- No cron, Vault, or secret changes.
- No staging or production data mutation.
- No commit or push.

## Six-blocker resolution pass

The following MAIN-only changes were made after obtaining read-only production and STAGING evidence. They are source changes only; neither new migration has been applied.

### Modified files

- `hooks/useOrderCreation.ts` — replaced the alternate direct order insert with verified transactional `create_order`, using the saved shipping-address ID and server-authoritative totals.
- `hooks/useAdminPayments.ts` — dispatches `payment_verified` only after the verification RPC succeeds.
- `services/orderFulfillmentService.ts` — routes shipping/delivery through the forward-only transition RPC and dispatches events after successful RPC responses; preserves existing `start_order_processing`.
- `hooks/useAdminProducts.ts` — routes processing/shipping/delivery through the guarded transition RPC path and dispatches after success.
- `scripts/reconciliation-regression.test.mjs` — tests transactional order creation, event persistence/dispatch sequencing, owner-scoped profile/avatar rules, and added file-backed checks.
- Seven reports under `outputs/staging-to-main-reconciliation/` — updated from newly verified production policies, RPC behavior, avatar configuration, lifecycle event coverage, and the read-only STAGING ledger snapshot.

### Added files

- `supabase/migrations/20261119130000_order_lifecycle_event_integrity.sql` — forward-only payment/shipping/delivery event persistence and admin fulfillment RPC; unapplied.
- `supabase/migrations/20261119131000_harden_profile_avatar_access.sql` — owner-scoped profile and avatar write policy source while retaining public avatar reads; unapplied.
- `outputs/staging-to-main-reconciliation/SIX_BLOCKERS_RESOLUTION_REPORT.md` — individual status/evidence, exact changes, validation, and separate future operations.

## Notification and placeholder parity pass

### Modified files

- `app/notifications.tsx` — added swipe-to-delete, long-press selection, select-all/deselect-all, bulk delete confirmation, clear-all, loading feedback, badge/unread synchronization, and soft-delete RPC integration.
- `hooks/useNotificationInbox.ts` — added individual/bulk/clear-all soft-delete state and duplicate-operation guards.
- `services/notificationInboxService.ts` — added owner-RPC soft-delete calls and deleted-row filtering; unread queries now exclude hidden rows.
- `types/index.ts` — added optional `deleted_at` to the notification shape.
- `app/(tabs)/profile.tsx` — wired Edit Profile to `/profile/edit`.
- `app/profile/settings/help-center.tsx` — replaced the support placeholder with a mail composer action.
- `app/profile/orders/[id].tsx` — wired shipping address map action.
- `app/admin/orders/[id].tsx` — wired shipping address map action.
- `utils/openAddressInMaps.ts` — added platform Apple/Google Maps address opening with unavailable-address feedback.
- `scripts/reconciliation-regression.test.mjs` — added notification soft-delete and profile/support/map assertions.

### Added migration

- `supabase/migrations/20261119132000_notification_soft_delete.sql` — owner-authorized soft-delete RPCs, `deleted_at`, visible-row RLS predicate, and visible-row index. Unapplied and separate from existing outbox/push audit records.

### Verification and exclusions

`npm run typecheck`, `npm run test:admin-order-navigation` (3/3), `npm run test:reconciliation` (15/15), `npm run test:auth-notifications` (4/4), `npm run test:catalog-notifications` (11/11), and `npm run test:supabase-workflow` (14/14) passed. No Edge Function source changed. No live/disposable DB workflow, order, notification, retry, Storage operation, policy change, migration, or deployment was performed. No STAGING changes, commit, or push occurred.

## Four-Different/Six-Blocked resolution pass

### Modified files

- `package.json` — added `test:admin-order-navigation`.
- `services/pushNotificationService.ts` — removes the current Expo token during sign-out.
- `store/authStore.ts` — removes the device token before authentication sign-out.
- `app/profile/edit.tsx` — uploads the replacement avatar before removing the previous owner object.
- `scripts/reconciliation-regression.test.mjs` — added avatar replacement and device-token removal assertions.

### Added files

- `scripts/admin-order-navigation.test.mjs`
- `outputs/staging-to-main-reconciliation/FOUR_DIFFERENT_SIX_BLOCKED_RESOLUTION_REPORT.md`

### Resolution

- The four DIFFERENT areas were resolved by preserving MAIN's live-tested push and catalog implementations, migrating the safe staging admin-order test, and preserving environment-specific migration reports.
- Five of the six BLOCKED areas received safe source/implementation resolution and remain integration-dependent.
- Rewards remains BLOCKED BY MISSING EVIDENCE because no reward model or redemption contract exists.
