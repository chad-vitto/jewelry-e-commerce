import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const migrationPath = new URL('../supabase/migrations/20261118113000_catalog_notification_outbox.sql', import.meta.url);
const workerPath = new URL('../supabase/functions/process-catalog-notification-outbox/index.ts', import.meta.url);
const pushPath = new URL('../supabase/functions/send-push-notification/index.ts', import.meta.url);
const configPath = new URL('../supabase/config.toml', import.meta.url);

test('catalog inbox inserts enqueue durable deduplicated outbox events', async () => {
  const migration = await readFile(migrationPath, 'utf8');
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.catalog_notification_outbox/);
  assert.match(migration, /event_key text PRIMARY KEY REFERENCES public\.notifications\(event_key\)/);
  assert.match(migration, /AFTER INSERT ON public\.notifications/);
  assert.match(migration, /NEW\.event_type IN \([\s\S]*?'promotion_published'[\s\S]*?'wishlist_price_drop'/);
  assert.match(migration, /ON CONFLICT \(event_key\) DO NOTHING/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.notification_push_deliveries/);
});

test('outbox claims are service-only, locked atomically, and retry with backoff', async () => {
  const migration = await readFile(migrationPath, 'utf8');
  assert.match(migration, /Only the notification service can claim catalog outbox events/);
  assert.match(migration, /FOR UPDATE SKIP LOCKED/);
  assert.match(migration, /o\.status = 'processing' AND o\.locked_at < pg_catalog\.now\(\) - interval '10 minutes'/);
  assert.match(migration, /attempt_count = o\.attempt_count \+ 1/);
  assert.match(migration, /next_attempt_at = pg_catalog\.now\(\) \+ least\(interval '60 minutes'/);
});

test('the worker is secret-authenticated and uses fenced delivery RPCs', async () => {
  const [worker, push, config] = await Promise.all([
    readFile(workerPath, 'utf8'),
    readFile(pushPath, 'utf8'),
    readFile(configPath, 'utf8'),
  ]);
  assert.match(worker, /x-catalog-worker-secret/);
  assert.match(worker, /claim_catalog_notification_outbox/);
  assert.match(worker, /complete_catalog_notification_outbox/);
  assert.match(worker, /retry_catalog_notification_outbox/);
  assert.match(worker, /deliverCatalogOutboxEvent/);
  assert.match(push, /claim_notification_push/);
  assert.match(push, /PREFERENCE_DISABLED/);
  assert.match(config, /\[functions\.process-catalog-notification-outbox\]/);
});

test('scheduled promotion publishing is present without copying staging cron configuration', async () => {
  const migration = await readFile(migrationPath, 'utf8');
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.publish_scheduled_promotions/);
  assert.match(migration, /is_active AND starts_at <= pg_catalog\.now\(\) AND ends_at > pg_catalog\.now\(\)/);
  assert.match(migration, /notification_published_at IS NULL/);
  assert.match(migration, /FOR UPDATE SKIP LOCKED/);
  assert.doesNotMatch(migration, /staging-catalog-notification-worker/);
  assert.doesNotMatch(migration, /cron\.schedule/);
  assert.match(migration, /Scheduler creation is intentionally omitted/);
});
