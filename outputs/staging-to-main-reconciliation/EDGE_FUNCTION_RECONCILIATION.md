# Edge Function Reconciliation

## Inventory

Both repositories contain the same two function directories:

1. `supabase/functions/send-push-notification/`
2. `supabase/functions/process-catalog-notification-outbox/`

Both local `supabase/config.toml` files compare equal for function routing and verification settings. No additional staging-only Edge Function was found.

## `send-push-notification`

| Area | MAIN | STAGING | Result |
|---|---|---|---|
| Source size/contract | Production-compatible implementation with legacy direct-send support and lifecycle-event delivery; supports catalog delivery. | Substantially different implementation; removes the direct-send request shape and resolves lifecycle event rows by order/event key. | DIFFERENT; preserve MAIN. |
| Authorization and data access | MAIN source retains deployed contract and its current server-side authorization/preferences/token handling. | Staging route has a different request/lookup path and role flow. | Do not transplant individual branches without matching database/RPC review. |
| Idempotency and retry | Uses MAIN's `notification_push_deliveries` claim/status flow for direct sends and corresponding outbox event handling. | Uses the same delivery claim concept but relies on staging baseline SQL and has altered request/retry behavior. | Keep MAIN's production integration. |
| Deployed evidence | Production function ACTIVE, version **17**. | Staging source only; no deployment performed for this task. | No deployment or function mutation. |
| Configuration/dependencies | `deno.json`, lockfile and `.npmrc` present. | Same files present. | No dependency/config replacement. |

The MAIN deployed v17 function is the production source of truth. Replacing it with staging would remove the MAIN legacy direct-send contract and risks changing notification authorization and delivery behavior. The lifecycle path requires a persisted notification row. Production already persists `fulfillment_started`; the six-blocker pass added source-only event persistence and post-transition dispatch for payment verification, shipping, and delivery. The associated migration is unapplied, and no lifecycle delivery was exercised.

## `process-catalog-notification-outbox`

- Both repositories contain the worker.
- Source behavior is equivalent; the only functional-file difference is MAIN's explicit TypeScript suppression for a Deno import that includes a `.ts` extension.
- Production function is ACTIVE, version **1** (readiness evidence).
- MAIN `deno check` and repository TypeScript check both pass with the annotation.
- No redeployment was performed.

## SQL dependencies and scheduler

Staging's outbox SQL moves direct push-claim setup into a staging baseline and schedules its worker every minute. Staging fencing also checks extensions/Vault and re-schedules a staging cron job. MAIN keeps production push claims in its canonical outbox source and manages scheduler activation separately. Do not copy the staging SQL or scheduler commands.

## Verification boundary

The production readiness record provides deployment/version evidence and controlled test-device receipt. This reconciliation did not execute either function against production or staging, change secrets, or alter cron. Repository TypeScript and focused catalog tests passed; see `TEST_RESULTS.md`.

### Order lifecycle delivery boundary

- Production v17 lifecycle delivery requires an existing order-linked notification, an authorized admin caller, enabled preference, and a registered token.
- `notification_push_deliveries` uses unique event keys and `sending`/`accepted`/`failed` claims. Reinvocation may retry failed/stale claims, but there is no scheduled retry worker for order events.
- The new MAIN lifecycle migration uses deterministic event keys with `ON CONFLICT DO NOTHING`, so repeated transition calls do not create additional inbox events. Its payment event insert is transactional; failure aborts payment verification rather than committing a status without the event.
- `sendOrderLifecyclePush` remains best-effort: invocation failures are logged and do not roll back a successful order transition. Unlike catalog events, the order path has no outbox queue to retry automatically.
- No order transition, enabled/disabled preference, notification retry, duplicate delivery, or device receipt was tested in this pass. The existing production catalog test-device evidence is not evidence of order-event delivery.

## Final validation

The previous reconciliation pass's MAIN `deno check` passed for both function entry points. No Edge Function source changed in the six-blocker pass. The outbox and fencing SQL sources were compared to the production execution artifact; their executable bodies now match exactly. The deployed versions remain **17** and **1** respectively; no deployment was performed.
