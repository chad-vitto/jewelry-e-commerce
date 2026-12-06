# Edge Function deployment preparation

## Production deployment record — 2026-12-05 UTC

Both functions are active in production project `vgqlqzjpwnckwvpubrvb`.

- `send-push-notification`: version 17, reported updated at 10:58:39 UTC.
  The deployed code is the additive committed change, reviewed against the
  downloaded production v14 source; existing direct-send behavior was kept.
- `process-catalog-notification-outbox`: version 1, reported updated at
  11:26:43 UTC.
- The worker secret is configured in the Edge Function environment and Vault.
  Their SHA-256 digests match; secret values are not recorded here.
- An unauthenticated POST to each production function returned 401. No
  notification was sent by these checks.
- The scheduled pg_cron → pg_net → worker path succeeded with HTTP 200; the
  worker reported `claimed=0`, `completed=0`, `retried=0` because the outbox
  was empty.
- No controlled event delivery test has been performed. A designated test
  account/device is required before validating actual push delivery.

## Function contracts and safeguards

### `send-push-notification`

- Keep `verify_jwt = false` as in the local Supabase config; the function validates the caller's bearer JWT itself.
- It authenticates through Supabase Auth and reads the caller's `profiles.role`.
- The existing v14 direct-send request (`user_id`, `title`, `body`, `notification_type`) remains supported. Non-admin users can only send to themselves; notification preferences are checked before looking up the latest device token and sending through Expo.
- The new catalog and order-event branches are additive and admin-authorized. They read recipient/event data server-side and use delivery claims to suppress duplicates.
- The source diff was reviewed against the downloaded deployed v14 version
  before production deployment. Do not deploy an older staging implementation.

### `process-catalog-notification-outbox`

- Keep `verify_jwt = false`; the worker rejects requests without the matching `x-catalog-worker-secret`.
- It uses the service key to claim batches, send through the shared delivery code, and complete/retry with the claim token. The RPC fencing prevents an expired worker from mutating a newer claim.
- Push delivery checks preferences and token availability. Accepted or preference-suppressed events are terminal; failed or unavailable deliveries remain retryable with database backoff.
- Deployed after migrations 1–3 were applied and the RPC
  signatures/permissions were confirmed.

## Runtime configuration names

Values are intentionally omitted:

- Shared Supabase runtime: `SUPABASE_URL`.
- Publishable/anon key accepted by the sender: `SUPABASE_PUBLISHABLE_KEYS` or `SUPABASE_ANON_KEY`.
- Service key accepted by sender and worker: `SUPABASE_SECRET_KEYS` or `SUPABASE_SERVICE_ROLE_KEY`.
- Worker-only shared secret: `CATALOG_NOTIFICATION_WORKER_SECRET`.
- Database Vault names used by the scheduler function: `catalog_notification_worker_url` and `catalog_notification_worker_secret`.

Use the platform's protected secret configuration. Never place secret values in this package, shell history, source files, or deployment logs.

## Deployment commands (executed)

The following commands were run against the explicit production project after
the database migrations, secret configuration, and required approvals:

```powershell
supabase functions deploy send-push-notification --project-ref vgqlqzjpwnckwvpubrvb
supabase functions deploy process-catalog-notification-outbox --project-ref vgqlqzjpwnckwvpubrvb
```

The sender's legacy no-token request was verified to return 401. The worker
was deployed only after the database dependencies and matching production
secrets were ready. The production schedule is recorded in
`04-scheduler-configuration.sql`.
