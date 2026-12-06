# Reconciliation Test Results

## Six-blocker pass rerun

The following MAIN checks were run after the six-blocker source changes:

| Check | Result |
|---|---|
| `npm run typecheck` | Passed (`tsc --noEmit`). |
| `npm run test:admin-order-navigation` | Passed: 3/3. |
| `npm run test:reconciliation` | Passed: 15/15. Includes order RPC source, lifecycle event sequencing, profile/avatar policy assertions, functional profile/support/map actions, notification swipe/bulk soft-delete, and device-token sign-out assertions. |
| `npm run test:auth-notifications` | Passed: 4/4. |
| `npm run test:catalog-notifications` | Passed: 11/11. |
| `npm run test:supabase-workflow` | Passed: 14/14. |

Total targeted MAIN Node tests rerun: **47 passed, 0 failed**. These are static/source and workflow-guard tests, not database integration tests. No Edge Function source changed in this pass.

The six source-only MAIN migrations include lifecycle, profile/avatar, and notification soft-delete migrations. They were not executed against production, STAGING, or a disposable PostgreSQL schema. Docker is unavailable in this environment, so no disposable database could be started. No live order, payment, notification, retry, avatar upload, or deletion test was run.

## MAIN

| Check | Result |
|---|---|
| `npm run typecheck` | Passed (`tsc --noEmit`). |
| `npm run test:admin-order-navigation` | Passed: 3/3. |
| `npm run test:reconciliation` | Passed: 15/15. Includes owner/staff policy checks, lifecycle dispatch sequencing, order RPC source, profile/avatar policy assertions, functional profile/support/map actions, notification soft deletion, device-token removal, and exact comparison of four production-applied SQL bodies with their execution artifacts. |
| `npm run test:auth-notifications` | Passed: 4/4. Covers cold-start Router parameter fallback, PKCE/code exchange, signup/email OTP, fragment sessions, event icons, and read/unread card rendering. |
| `npm run test:catalog-notifications` | Passed: 11/11. Covers event idempotency, direct-send compatibility, fenced claims, retry behavior, worker authentication and scheduler separation. |
| `npm run test:supabase-workflow` | Passed: 14/14. Covers local migration validation, full-ledger diagnostics, approval invalidation and push guards. |
| `deno check` on both MAIN Edge Function entry points | Passed for `send-push-notification/index.ts` and `process-catalog-notification-outbox/index.ts`. |

MAIN automated test suites in the final parity rerun: **47/47 passed** across the five npm test commands above. TypeScript passed; Deno checks for both Edge Function entry points passed in the previous reconciliation pass and were not rerun because no Edge Function source changed.

## STAGING checks

- Reran only `scripts/auth-callback.test.mjs` and `scripts/notification-icons.test.mjs`: **2/4 passed**. The auth assertion expects only `type: 'signup'`, but the implementation correctly accepts both `signup` and `email`; the icon assertion expects `Bell` for `order_delivered`, while the implementation maps it to `PackageCheck`. The other icon assertion also expects a different default icon than the current implementation.
- MAIN-side tests now cover the implementation contracts and pass **4/4**. STAGING files were not edited.
- `npm run test:catalog-transfer`: **8/8 passed** in STAGING. The utility was not copied or run against either project.
- A prior report recorded 27/29 selected STAGING checks; that broader selection was not rerun in this final pass, so 27/29 is historical evidence, not the current rerun result.

## Unavailable or intentionally not run

- No checkout, inventory-reservation, or order-lifecycle integration test files are present in MAIN's `scripts` test inventory. No disposable PostgreSQL schema was available for migration execution.
- No migration was applied or executed; no production/staging SQL was run.
- No Edge Function was invoked against either project; no deployment, secret, scheduler or database mutation occurred.
- No real order, payment, product, promotion, customer notification or Storage object was created or changed.
- A repository-wide `git diff --check` reported one trailing-whitespace line in pre-existing worktree content at `store/authStore.ts:202`. It was not changed as unrelated to this pass.
