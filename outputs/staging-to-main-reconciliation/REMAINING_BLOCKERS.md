# Remaining Blockers

Full parity and production rollout are not claimed. The six blocker investigations are complete to the extent read-only evidence allowed; five are partially resolved and one is resolved by retaining a verified no-delete authorization model. The forward-only MAIN migrations remain untested and unapplied. No production or STAGING schema, data, function, scheduler, secret, policy, or Storage object was changed.

## Six blocker dispositions

| Area | Investigation status | Exact remaining prerequisite |
|---|---|---|
| Inventory reservation and order-transition RPCs | PARTIALLY RESOLVED | Production `create_order`, reservation shape, cancellation/payment/refund/processing behavior were inspected; STAGING's expiry/consumption model differs. Validate MAIN client changes and the new `advance_order_fulfillment` source against a disposable production-equivalent schema, reconcile current reservations/orders/stock, and test transitions before rollout. |
| Profile and device-token policies | PARTIALLY RESOLVED | Production profile grants/policies are broader than intended; device-token access is owner-scoped and unchanged. Validate exact policies/grants, signup behavior, and the proposed profile hardening migration against a disposable schema. |
| Avatar bucket/storage | PARTIALLY RESOLVED | Production bucket is public with broad write policies; MAIN owner-folder behavior exists and candidate hardening is unapplied. Validate policy/grant behavior and upload/replace/read/delete in an isolated environment. |
| Order lifecycle notifications | PARTIALLY RESOLVED | MAIN source now persists deterministic payment/shipping/delivery inbox events in the transition migration and dispatches after success. No lifecycle device delivery, preference test, retry, or duplicate-processing integration test was run. Order lifecycle has no scheduled outbox retry worker; decide on a separately approved reliability design if automatic retries are required. |
| Rewards | BLOCKED — no backend specification/evidence | Both repositories contain a coming-soon placeholder. No balance, transaction, redemption, or reward rule schema is evidenced. Implementing it now would require an invented backend contract. |
| Conflicting STAGING migration ledger | PARTIALLY RESOLVED | Fourteen version/name pairs match STAGING files, but no checksum column exists and the shared prerequisite is absent from the ledger. Exact statement equivalence/application state needs recorded statement-array comparison; preserve remote history. |

## Migration-ledger evidence

- Read-only STAGING snapshot (`gctjqkqjhtgtutqnwnhg`) contains 14 unique `version`/`name` pairs; all match the 14 STAGING-specific migration filenames.
- The ledger has `version`, `name`, and `statements`, but no checksum column. Exact SQL-body equivalence is therefore not claimed.
- The shared `20261106000100` prerequisite is absent from the STAGING ledger. Production's applied marker is not evidence of STAGING application.
- `20260718000000` remains untouched. Do not insert, delete, rename, repair, or replay remote history.

If exact statement equivalence is required, retrieve and normalize the recorded statement arrays for comparison to local source. No remote ledger operation is authorized here.

## Forward-only SQL and deployment boundary

These six MAIN files are source-only and unapplied:

- `20261119120000_admin_shipping_address_read.sql`
- `20261119121000_notification_preferences_owner_access.sql`
- `20261119122000_admin_profile_role_rpc.sql`
- `20261119130000_order_lifecycle_event_integrity.sql`
- `20261119131000_harden_profile_avatar_access.sql`
- `20261119132000_notification_soft_delete.sql`

The lifecycle, profile/avatar, and notification soft-delete migrations have not been syntax-checked against a disposable PostgreSQL schema. Review function signatures/owners/grants, policy names, and existing constraints against a production-equivalent snapshot before any separate deployment approval.

## Other resolved findings

- The four production-applied migration bodies match the available production execution artifacts. Three canonical files are Git-tracked; the Notification Center prerequisite is present but untracked and remains unstaged.
- The corrected MAIN auth/icon assertions pass. STAGING remains unchanged.
- Staging-only catalog transfer tooling and scheduler changes remain excluded.
- Existing production Edge Function versions (`send-push-notification` v17 and `process-catalog-notification-outbox` v1) remain untouched.

See [SIX_BLOCKERS_RESOLUTION_REPORT.md](./SIX_BLOCKERS_RESOLUTION_REPORT.md) for per-blocker evidence, source comparisons, files changed, tests, and future operations.
