# Database and Migration Reconciliation

## Comparison rules and evidence

STAGING contains 15 reconciliation-relevant migration files: the shared Notification Center prerequisite plus 14 staging-specific files. A read-only snapshot of the STAGING ledger was obtained during the six-blocker investigation; it contains 14 matching version/name entries for the 14 staging-specific files. The shared Notification Center prerequisite is absent from that ledger. The ledger has no checksum column, so exact applied-SQL equivalence is not claimed.

MAIN production migration history and the deployment readiness record confirm these four production entries:

| Version | Production migration name | MAIN source | Git status in MAIN | Deployed SQL evidence |
|---|---|---|---|---|
| `20261106000100` | `create_notification_center` | `supabase/migrations/20261106000100_create_notification_center.sql` | **Untracked** | Executable SQL body now matches `00-notification-center-prerequisite.sql`, including the `PUBLIC, anon` revoke. |
| `20261118103000` | `catalog_notification_events` | `supabase/migrations/20261118103000_catalog_notification_events.sql` | Tracked | Exact executable-body match with the production execution artifact. |
| `20261118113000` | `catalog_notification_outbox` | `supabase/migrations/20261118113000_catalog_notification_outbox.sql` | Tracked | Exact executable-body match after adding `WITH SCHEMA extensions` to `CREATE EXTENSION pg_net`. The production artifact includes push-claim SQL; it is present in this canonical file. |
| `20261118123000` | `catalog_outbox_fencing` | `supabase/migrations/20261118123000_catalog_outbox_fencing.sql` | Tracked | Exact executable-body match with the production execution artifact. Production scheduling remains separate from this migration. |

All four executable SQL bodies were compared to the production execution artifacts and are exact matches after the two source corrections above. The prerequisite file remains untracked; it was not staged or committed.

The three root-level catalog SQL copies are noncanonical and untracked. No remote production SQL, migration ledger, or historical `20260718000000` entry was edited. Two local canonical SQL sources were synchronized to exact production artifacts; no SQL was executed.

### STAGING migration-ledger snapshot

| Evidence | Result |
|---|---|
| Project | STAGING `gctjqkqjhtgtutqnwnhg`; read-only query only. |
| Unique ledger rows | 14. |
| Version/name matching | All 14 entries match a local STAGING migration filename/version. |
| Snapshot columns | `version`, `name`, and `statements`; no checksum column exists. |
| Shared prerequisite | `20261106000100` is not present in the STAGING ledger. Its production application does not prove STAGING application. |
| Historical record | `20260718000000` was preserved and not modified. |

This resolves the conflicting reports about the 14 staging-specific version/name pairs, but does not prove statement-body equivalence. If exact body reconciliation is required, retrieve/normalize the ledger's statement arrays against the local files. No remote ledger repair, insertion, deletion, rename, or replay is recommended.

## Staging migration inventory

| Staging file / ledger version | Scope and comparison | MAIN representation and status | Classification / action |
|---|---|---|---|
| `20261106000100_create_notification_center.sql` | Shared prerequisite; STAGING source differs from production by a production-specific revoke. | MAIN source now matches the verified production artifact; untracked. | RECONCILED for production SQL; do not infer STAGING application from production evidence. |
| `20261107114000_staging_profile_security_baseline.sql` | `is_staff`, `is_admin`, `admin_set_profile_role`, profile policy/grant baseline. | MAIN has separate policy history and focused `20261119122000_admin_profile_role_rpc.sql` plus client RPC call. | PARTIAL/BLOCKED. Role behavior is represented; broad policy/grant replacement requires deployed profile-policy evidence. |
| `20261107120500_staging_catalog_profile_notifications.sql` | Broad catalog, address, wishlist, notification preference, device-token, product-image and avatar schema/policies/buckets. | App tables exist in MAIN history; production device-token owner policies and public avatar bucket/broad mutation policies are verified; preference/profile/avatar forward-only sources exist. | PARTIAL/BLOCKED. Do not replay the broad baseline. Device-token policies remain unchanged; profile/avatar hardening is unapplied. |
| `20261107123000_staging_order_checkout_fulfillment.sql` | Creates reservation/payment/order schema, RPCs, RLS/grants, storage buckets, cron and realtime publication changes. | No equivalent reservation schema/RPC set in MAIN source history. | BLOCKED. Requires complete schema and existing-order reconciliation; includes infrastructure mutations. |
| `20261107131500_staging_auth_profile_trigger.sql` | Creates auth-user profile trigger. | No equivalent verified in MAIN source. | BLOCKED. Inspect existing production auth triggers and profile uniqueness/creation behavior before adding another trigger; the email-confirmation/PKCE client flow remains unchanged. |
| `20261107133000_staging_device_tokens_select.sql` | Adds authenticated SELECT grant on `device_tokens`. | MAIN app uses token registration; table/policy source is not fully represented in canonical migrations. | BLOCKED. Need deployed table shape, RLS policies and grants before altering token access. |
| `20261112110000_staging_payment_proof_reservation_guard.sql` | Adds reservation-aware proof eligibility function and storage/table policy conditions. | MAIN has no matching reservation table in migration history. | BLOCKED on reservation schema and deployed policy reconciliation. |
| `20261112120000_staging_admin_shipping_address_read.sql` | Adds staff-only shipping-address SELECT. | Added equivalent forward-only source: `20261119120000_admin_shipping_address_read.sql`. | COMPLETE at source level; unapplied and ordered after the existing address/helper schema. |
| `20261112130000_staging_notification_preferences_update_grant.sql` | Adds UPDATE grant. | Added owner-scoped SELECT/INSERT/UPDATE policies and explicit grants in `20261119121000_notification_preferences_owner_access.sql`. | COMPLETE at source level; stronger than a standalone grant; unapplied and ordered after the existing preferences table migration. |
| `20261112164300_staging_payment_verification_confirms_order.sql` | Rewrites proof verification to consume reservations and set order `confirmed`. | MAIN's order/payment status transitions are different; no verified reservation model. | BLOCKED. Do not replace payment verification with a divergent transition. |
| `20261112172200_staging_order_lifecycle_notifications.sql` | Adds durable `payment_verified`, `fulfillment_started`, `order_shipped` and `order_delivered` inbox events in order RPCs. | MAIN deployed sender's lifecycle path requires an existing persisted event; MAIN only safely dispatches `fulfillment_started` from an existing RPC event. | PARTIAL/BLOCKED. Other events require a separately reviewed DB transition/event migration. |
| `20261112203100_staging_notification_delete_policy.sql` | Grants physical owner DELETE on notifications. | MAIN uses no physical DELETE; local `20261119132000_notification_soft_delete.sql` adds owner-RPC soft deletion. | RESOLVED AS SOFT DELETE. Migration is unapplied; it preserves outbox/delivery/idempotency records. |
| `20261118103000_staging_catalog_notification_events.sql` | Adds product/promotion timestamps, trigger event generation and wishlist notifications. | Canonical MAIN production source exactly matches the production execution artifact. | COMPLETE for production source; preserve separate STAGING ledger uncertainty. |
| `20261118113000_staging_catalog_notification_outbox.sql` | Outbox/publisher; staging baseline supplies push claims and staging migration schedules a one-minute worker. | Canonical MAIN production source matches the production execution artifact, including push claims and `pg_net` schema. | DIFFERENT only in STAGING's scheduler/layout; do not copy STAGING cron changes. |
| `20261118123000_staging_catalog_outbox_fencing.sql` | Fenced RPCs plus staging cron changes. | Canonical MAIN production source matches the production execution artifact; production scheduler is separately managed. | DIFFERENT only in STAGING scheduling behavior; preserve MAIN scheduler separation. |

### Additional MAIN source-only migrations from the six-blocker pass

| MAIN file | Purpose/evidence | Status |
|---|---|---|
| `20261119130000_order_lifecycle_event_integrity.sql` | Adds deterministic payment/shipping/delivery inbox events and admin fulfillment transitions using the production order columns and verified status contract. | Unapplied; not syntax-validated against a disposable production-equivalent schema. |
| `20261119131000_harden_profile_avatar_access.sql` | Narrows profile client grants/policies and avatar object writes to owner folders while preserving the verified public avatar read model. | Unapplied; must be checked against the full deployed policy/grant set before any rollout. |
| `20261119132000_notification_soft_delete.sql` | Adds `deleted_at`, owner-scoped soft-delete RPCs, and a visible-row RLS predicate. It preserves notifications, outbox rows, and push-delivery records. | Unapplied; required for runtime swipe/individual/bulk/clear-all deletion. |

## Review of additional MAIN forward-only migrations

| MAIN file | Dependency/order review | Status |
|---|---|---|
| `20261119120000_admin_shipping_address_read.sql` | Uses the existing `shipping_addresses` table and `is_staff()` helper; follows their MAIN schema migration. | Source reviewed; not applied. |
| `20261119121000_notification_preferences_owner_access.sql` | Uses the existing `notification_preferences` table; owner checks constrain reads/writes. | Source reviewed; not applied. |
| `20261119122000_admin_profile_role_rpc.sql` | Uses existing `profiles(id, role, updated_at)` and grants only profile-display-column updates to clients; role changes remain in the guarded RPC. | Source reviewed; not applied. |

Source/regression tests cover these policy and role invariants. They were not validated against a live or disposable PostgreSQL schema and must remain unapplied pending a separate rollout review.

## Conclusions

- All four production migration markers and exact executable SQL bodies are confirmed against the available production execution artifacts.
- Three production migration sources are Git-tracked in MAIN; the Notification Center prerequisite source is present but untracked. No file was staged or committed.
- Five new forward-only migrations are now present in MAIN from the broader reconciliation and six-blocker pass. They are source-only and unapplied: staff address read, owner-scoped preferences, admin role RPC, lifecycle event integrity, and profile/avatar access hardening.
- All 15 staging migration files were individually inventoried. The read-only STAGING ledger snapshot confirms 14 version/name pairs; no checksum column is available, and the shared prerequisite is absent from the ledger. Exact SQL-body equivalence is not claimed. No staging migration was blindly copied, renamed, replayed, or applied.
- Do not alter the historical `20260718000000` entry. No migration-history edits were made in this reconciliation.
- No production or staging SQL was executed.
