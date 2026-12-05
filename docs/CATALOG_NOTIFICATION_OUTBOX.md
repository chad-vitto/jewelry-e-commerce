# Catalog notification outbox

The catalog notification feature records recipient-specific inbox events when promotions or products become publishable, when wishlist items return to stock, and when wishlist prices fall. A database trigger enqueues each event once. The outbox worker uses fenced claims and retries, and push delivery respects each recipient's notification preferences and device token.

## Migration order

1. `20261118103000_catalog_notification_events.sql`
2. `20261118113000_catalog_notification_outbox.sql`
3. `20261118123000_catalog_outbox_fencing.sql`

These migrations depend on the production catalog, profile, wishlist, notification-preference, device-token, and notification schemas matching the SQL assumptions. In particular, `public.notifications.event_key` must be unique. The notification table must already exist, for example through `20261106000100_create_notification_center.sql`, or be verified as an equivalent production object. Check existing column types, triggers, grants, and same-named indexes before applying; `IF NOT EXISTS` does not validate existing definitions.

The migrations do not create a cron job or Vault secrets. Before enabling a production schedule, verify `pg_cron`, `pg_net`, and Supabase Vault availability and authorization, choose a production-specific job name and schedule, and provision Vault entries `catalog_notification_worker_url` and `catalog_notification_worker_secret`. Configure the Edge Function secret `CATALOG_NOTIFICATION_WORKER_SECRET` to match the Vault secret. Keep secret values and production URLs out of source control.

The merged `send-push-notification` function adds catalog dispatch while preserving the deployed v14 direct-send request and delivery path. The outbox worker is separately configured in `supabase/config.toml` and authenticates requests with `x-catalog-worker-secret`.

Run the focused checks with:

```powershell
node --test scripts/catalog-notification-events.test.mjs scripts/catalog-notification-outbox.test.mjs scripts/catalog-notification-outbox-fencing.test.mjs
```

No production migrations, Edge Functions, cron jobs, or secrets are changed by these local files.
