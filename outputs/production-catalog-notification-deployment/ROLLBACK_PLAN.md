# Rollback plan

## Current state

This package is preparation only. No production migration, function, cron job, or secret has been changed. There is no production-specific rollback SQL because the live schema has not been inspected; do not generate or execute destructive rollback SQL from assumptions.

## If a deployment is later approved and fails

1. Stop or disable the production scheduler using the exact job ID/name verified at deployment time. Do not issue a broad `cron.unschedule` or remove unrelated jobs.
2. Pause worker invocations. Preserve `notifications`, `notification_push_deliveries`, and `catalog_notification_outbox` rows for diagnosis and audit.
3. If the merged `send-push-notification` deployment causes a regression, redeploy the approved archived production-v14 artifact through the release process. The artifact and its configuration must be verified before rollback; do not use a staging source.
4. Do not remove the outbox or notification tables as an automatic rollback. Prefer a reviewed forward fix. The fencing migration replaces RPC signatures, and dropping those functions/tables can affect active workers or remove delivery state.
5. Before any schema reversal, stop workers, capture a database backup, inspect the exact live dependencies and row counts, and obtain explicit database-owner approval. Prepare a new rollback migration from that evidence.

## Before rollout

- Record the existing production Edge Function version/configuration and confirm the v14 direct-send canary.
- Save the complete schema-validation output and migration ledger snapshot.
- Verify the exact production scheduler job name, schedule, and permissions.
- Agree on a rollback owner and a tested recovery path for both Edge Functions and the database.

No commands in this plan have been executed.
