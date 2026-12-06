# Production catalog notification outbox readiness

## Status: enabled/disabled preference paths, test-device receipt, duplicate suppression, and retry scheduling verified; deployed-SQL reconciliation remains

Target: production project `vgqlqzjpwnckwvpubrvb` (`jewelry-ecommerce`). The committed implementation is `6081565729f167e0e4fae756ebe018df27534f2d`.

The committed catalog files are present and ordered:

1. `20261118103000_catalog_notification_events.sql`
2. `20261118113000_catalog_notification_outbox.sql`
3. `20261118123000_catalog_outbox_fencing.sql`

## Verification attempt — 2026-12-05

Read-only production checks were run against project `vgqlqzjpwnckwvpubrvb`.
The production project reference in the linked CLI configuration was checked
before using linked database commands. The initial deployment-claim checks
were read-only; the controlled test events documented below were subsequently
authorized. No real-customer notification was sent.

### Migration tracking and source comparison

The production migration list and a direct read of
`supabase_migrations.schema_migrations` both returned these four exact
versions and names:

| Version | Production name | MAIN SQL file | Git tracking | Comparison with available applied-SQL artifact |
|---|---|---|---|---|
| `20261106000100` | `create_notification_center` | `supabase/migrations/20261106000100_create_notification_center.sql` | Present but untracked | Executable SQL body matches `00-notification-center-prerequisite.sql`, including the `PUBLIC, anon` function revoke. |
| `20261118103000` | `catalog_notification_events` | `supabase/migrations/20261118103000_catalog_notification_events.sql` | Tracked | Executable SQL body matches its section in `02-production-migrations.sql`. |
| `20261118113000` | `catalog_notification_outbox` | `supabase/migrations/20261118113000_catalog_notification_outbox.sql` | Tracked | Executable SQL body matches its section in `02-production-migrations.sql`, including `pg_net WITH SCHEMA extensions` and push-claim SQL. |
| `20261118123000` | `catalog_outbox_fencing` | `supabase/migrations/20261118123000_catalog_outbox_fencing.sql` | Tracked | Executable SQL body matches its section in `02-production-migrations.sql`. |

Thus, all four markers are applied in production; the executable bodies in the
canonical MAIN migration files now exactly match the available production
execution artifacts. **Three of four SQL files are Git-tracked**; the
Notification Center prerequisite remains untracked. These source corrections
do not alter migration history and must not be replayed against production.

The three same-named SQL copies at the repository root are also untracked;
the canonical migration files are under `supabase/migrations/`. Those root
copies were not treated as canonical migration sources and were not changed
during this verification.

### Current worker and outbox evidence

- Production function inventory reports `send-push-notification` **ACTIVE,
  version 17**, and `process-catalog-notification-outbox` **ACTIVE, version 1**.
- The production cron job `production-catalog-notification-outbox` is active
  on `*/5 * * * *`. The latest queried run succeeded at
  `2026-12-05 13:55:00 UTC`; the job-run record reports `1 row` from the
  scheduled SQL call.
- The deployment execution record documents the first worker invocation at
  `11:40 UTC` returning HTTP 200 with `claimed=0`, `completed=0`, and
  `retried=0`. That run demonstrated an empty-queue invocation, not delivery.
- Before the controlled test event was created, an aggregate-only production
  query returned **0** catalog outbox rows, **0** catalog notification rows,
  and **0** push-delivery claim rows.

### Test boundary and remaining results

No explicitly designated test customer or test device was identified in the
available test documentation or deployment configuration. The owner then
designated a test account and confirmed the newest registered Android token
belongs to the device they will observe. Read-only checks confirmed a
customer profile, four Android device-token records, and `new_arrivals`
enabled. Token values were not selected or exposed. The production catalog
triggers can fan out to all customers, so no real product or promotion was
changed to manufacture the event.

One recipient-scoped test inbox event was inserted directly for that account,
without touching catalog records:

| Field | Evidence |
|---|---|
| Notification ID | `b040cfea-f339-4a02-8b48-3abe989b10ae` |
| Event key | `production-e2e:new-arrival:f0448abc-435f-4a75-99e1-8b0c77486289` |
| Event type | `new_arrival` |
| Created | `2026-12-05 13:21:47 UTC` |
| Outbox status | `pending` → `processing` → `completed`; first completion `13:25:03 UTC`; duplicate replay completed `13:40:02 UTC`; final attempt count `2` |
| Push delivery status | `accepted` by Expo at `13:25:03 UTC`; no delivery error |
| Duplicate-delivery check | One push-delivery record; its accepted status and update timestamp did not change on replay |
| Physical-device receipt | Confirmed by the owner on the designated Android device |

A separate event was used for preference suppression:

| Field | Evidence |
|---|---|
| Notification ID | `fb5d50fe-ac1e-429b-926b-95da335e3be6` |
| Event key | `production-e2e:preference-disabled:3f0b6bfe-7069-4d57-b161-3d03c230da4c` |
| Outbox status | `pending` → `processing` → `completed`; attempt count `1`; completed `13:35:02 UTC` |
| Delivery status | Terminal `accepted` with `PREFERENCE_DISABLED`; no Expo push was attempted |
| Preference cleanup | `new_arrivals` restored to `true` after the worker completed |

One failure-injection event used an explicitly authorized synthetic,
unregistered Expo token for the same test account:

| Field | Evidence |
|---|---|
| Notification ID | `7015206c-84e0-4a5e-a636-0ffa0bb1e737` |
| Event key | `production-e2e:retry-failure:f0732582-93e4-40c9-8a8b-e9178bf7b71d` |
| Delivery failure | `DeviceNotRegistered`; delivery status `failed` |
| Outbox retry | `processing` → `pending`; attempt count `1`; retry scheduled for `13:52:02 UTC` |
| Cleanup | Synthetic token and event removed before the next retry could run; no real device token was altered |

After recording the event IDs and transitions here, both test notification rows
were deleted. The failure-injection event and synthetic token were also
removed. Their outbox and push-delivery rows were removed by the existing
cascades. A final read-only check found zero remaining test notification,
outbox, delivery, and synthetic-token rows, with `new_arrivals` restored to
`true` and all four original test-account device-token rows intact.

| Check | Result |
|---|---|
| Test-device delivery confirmation | Confirmed by the owner on the designated Android device |
| Notifications enabled | Passed; Expo accepted the push and device receipt was confirmed |
| Notifications disabled | Passed; worker marked `PREFERENCE_DISABLED`, no push attempt; setting restored |
| Retry behavior | Passed for failure detection/backoff scheduling; the retry event was removed before its scheduled retry |
| Duplicate-processing prevention | Passed on the test event; replay completed at attempt 2 without a second delivery claim |
| Worker failure handling | Expo `DeviceNotRegistered` was recorded and retried; a fatal Edge Function/HTTP 500 was not injected |
| Existing order notification regression | No live order or notification was generated. Source review confirms the order service still calls `start_order_processing` and the direct-send path, and the sender retains its order lifecycle branch. This is not a live delivery test. |

The focused local catalog/outbox suite passed **11/11** tests, including the
additive direct-send contract, fenced claim behavior, retryability rules, and
worker authentication. This is code-level regression evidence only; it does
not verify production push delivery or an order notification to a device.

**Remaining blockers:** reconciliation of deployed SQL with the
untracked/different MAIN sources. The failure-path test verified retry
scheduling but did not wait for a later retry attempt; no fatal worker/HTTP 500
was injected. No order was created or modified.

## Current production deployment record — 2026-12-05 UTC

The following changes were approved and applied to production project
`vgqlqzjpwnckwvpubrvb`:

- The separately approved Notification Center prerequisite was applied at
  approximately 10:25:08 UTC.
- The three catalog migrations completed successfully in order:
  `20261118103000_catalog_notification_events.sql` at approximately 10:49 UTC,
  `20261118113000_catalog_notification_outbox.sql` at approximately 10:50 UTC,
  and `20261118123000_catalog_outbox_fencing.sql` at approximately 10:51 UTC.
- The applied migration history was repaired for
  `20261106000100`, `20261118103000`, `20261118113000`, and
  `20261118123000`. Read-only verification confirmed all four markers and the
  unchanged historical `20260718000000` entry.
- `pg_net` 0.20.4 is installed in schema `extensions`; `pg_cron` 1.6.4 is
  installed in `pg_catalog`.
- `send-push-notification` is active as version 17 (Dashboard/CLI reports
  updated at 10:58:39 UTC). The additive committed change was deployed only
  after review against the downloaded production v14 source. Its pre-existing
  direct-send path was retained. A POST without a bearer token returned 401;
  no push was sent by this check.
- The Vault names `catalog_notification_worker_url` and
  `catalog_notification_worker_secret` are present. The production worker URL
  points to the production project. The Edge Function secret
  `CATALOG_NOTIFICATION_WORKER_SECRET` is present; its SHA-256 digest matches
  the Vault secret digest. Secret values were not selected or logged.
- `process-catalog-notification-outbox` is active as version 1, updated at
  11:26:43 UTC. A POST without the worker secret returned 401; no event was
  processed by this check.
- Cron job ID 1, `production-catalog-notification-outbox`, is active with
  schedule `*/5 * * * *`, command
  `SELECT public.run_catalog_notification_schedule();`, running as `postgres`.
  The name was checked as unused before creation. At 11:27 UTC, no execution
  record had yet appeared in `cron.job_run_details`. The first recorded run
  succeeded at 11:40:00 UTC. Its pg_net request returned HTTP 200 at
  11:40:00 UTC, with worker response `claimed=0`, `completed=0`, `retried=0`.
  At that time the production outbox had no rows, so no customer push was sent.
- Read-only verification confirmed the fenced RPC signatures, RLS on the
  outbox/delivery tables, `pg_net`/`pg_cron` versions, and the unchanged
  `trigger_orders_updated_at` and `start_order_processing(uuid)` objects.
  The historical `20260718000000` ledger entry was not changed.

A controlled test inbox event was processed and accepted by Expo, with device
receipt confirmed by the owner. A disabled-preference event was suppressed and
the preference restored. Duplicate processing did not create a second
delivery claim. A synthetic Expo failure was handled and placed into retry
backoff; a later retry attempt and fatal worker/HTTP failure were not tested.
No order or promotion data was changed for the test. Cron's real schedule
remains active and may publish eligible scheduled promotions for opted-in
recipients.

The sections below record the pre-deployment schema investigation and draft
readiness assessment; the deployment record above supersedes their earlier
“not applied” status statements.

The functions and app integration are prepared in the commit. The worker claims and retries catalog events using fencing tokens. The local push function adds catalog delivery while retaining its commit-parent direct-send path; its production v14 comparison was completed before deployment. No staging project reference or secret value is hardcoded in the committed feature files.

Code-level validation had previously passed: catalog notification tests, Supabase workflow tests, TypeScript checking, and Deno checks for both Edge Functions. These checks do not prove compatibility with the production database.

## Pre-deployment production inspection findings

The authenticated Supabase SQL Editor was confirmed on the production project. Read-only metadata queries were run; no DDL or data mutation was performed, no secret values were read, and no secret values were displayed.

Verified production facts:

- `public.products`, `public.promotions`, `public.wishlist`, `public.profiles`, `public.notification_preferences`, `public.device_tokens`, and `public.orders` exist. The inspected catalog columns used by migration 1 exist with compatible observed types, including product `id`/`name`/`price_php`/`stock_quantity`/`is_active`, promotion `id`/`message`/`starts_at`/`ends_at`/`is_active`, wishlist `customer_id`/`product_id`, and profile `id`/`role`.
- Initially, `public.notifications`, `public.notification_push_deliveries`, and `public.catalog_notification_outbox` did **not** exist. A name search found only `public.notification_preferences` among public tables containing `notif`.
- The required `notifications.event_key` unique constraint was initially absent. The Notification Center prerequisite below created and verified it; the outbox migrations can now be checked against this base table.
- Before the approved Notification Center prerequisite, `public.start_order_processing(uuid)` was absent. The prerequisite created `public.notifications` and introduced this function; the current definition and grants are verified above. Do not replay the migration.
- Production `orders.id` is a UUID primary key; `customer_id` references `profiles(id)`. The relevant order columns exist, and observed checks permit `paid`, `confirmed`, and `processing`. `profiles.id` is a UUID primary key referencing `auth.users(id)`. The only non-internal order trigger observed is `trigger_orders_updated_at`; no existing `start_order_processing(uuid)` function exists.
- The SQL Editor role is `postgres`. Its public-schema default ACL grants table privileges to `anon`, `authenticated`, and `service_role`, and function execution to those roles. The base migration revokes client table access then grants authenticated SELECT and `UPDATE(is_read)`, while preserving default service-role table access. The canonical untracked source now includes the production-verified `REVOKE ALL ... FROM PUBLIC, anon` before granting the RPC to `authenticated`; this is source synchronization only, not a SQL execution.
- The prerequisite draft was approved and applied to production at approximately `2026-12-05 10:25:08 UTC`. Verification confirmed all nine columns, the event-key unique constraint, both foreign keys, three nonblank checks, both inbox indexes, RLS enabled, the SELECT-own and UPDATE-own-read policies, and the intended authenticated `SELECT` plus column-scoped `UPDATE(is_read)` grant. `anon` has no table grant.
- The new `start_order_processing(uuid)` is `SECURITY DEFINER`, owned by `postgres`; `anon` cannot execute it and `authenticated` can. No test order was changed. The `orders` table and its existing `trigger_orders_updated_at` trigger were not altered.
- At the pre-deployment baseline, `pg_cron` 1.6.4 and `pg_net` 0.20.4 were available but not installed and `cron.job` was absent. They were subsequently installed/configured as recorded below; `pg_net` is in the existing `extensions` schema.
- At the pre-deployment baseline, a names-only Vault query returned no worker URL/secret entries. The approved worker secrets were subsequently configured; only their redacted verification evidence is recorded.
- The statement that only the Notification Center prerequisite had been applied describes an earlier deployment checkpoint. It was superseded by the production deployment record below, which documents the three catalog migrations, both Edge Functions, Vault configuration and scheduler.

Production schema compatibility was checked against observed catalog columns,
notification constraints/policies/grants, and feature-object definitions before
the approved migrations were applied. The production-specific pg_net schema
adaptation is documented in `02-production-migrations.sql`.

## Current verification and remaining test boundary

| Area | Status |
|---|---|
| Three catalog migrations | Applied in order; applied markers verified in production migration history |
| Notification Center prerequisite | Applied and registered as `20261106000100`; historical `20260718000000` unchanged |
| Outbox tables, triggers, RPCs, RLS | Present; fenced signatures and service-role boundary verified |
| Push function | Active version 17; additive change compared with deployed v14; unauthenticated POST returns 401 |
| Worker function | Active version 1; matching Edge/Vault secret digests; unauthenticated POST returns 401 |
| Scheduler | pg_cron 1.6.4 and pg_net 0.20.4 active; approved five-minute job active; first scheduled invocation HTTP 200 |
| End-to-end notification delivery | Controlled designated-device receipt confirmed; enabled/disabled preferences and duplicate suppression verified. Retry backoff was observed; a later retry attempt and fatal worker/HTTP 500 were not tested. |

`postgres` has the required execute/access permissions for the scheduler,
Vault, and pg_net calls. The scheduled job's name was confirmed unused before
creation and its active definition was verified afterwards. No extension
settings or historical migration entries were changed.

Remaining validation is limited to observing a scheduled retry attempt and
testing a fatal worker/HTTP 500 path. No live order-notification canary was
performed; source-level regression checks preserve the existing order path.
No real customer was used. The active schedule may publish eligible
promotions and send to opted-in recipients under normal production behavior.
