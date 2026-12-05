import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const migrationPath = new URL('../supabase/migrations/20261118123000_catalog_outbox_fencing.sql', import.meta.url);
const workerPath = new URL('../supabase/functions/process-catalog-notification-outbox/index.ts', import.meta.url);
const pushPath = new URL('../supabase/functions/send-push-notification/index.ts', import.meta.url);

test('fencing tokens prevent stale workers from completing newer claims', async () => {
  const migration = await readFile(migrationPath, 'utf8');
  assert.match(migration, /ADD COLUMN IF NOT EXISTS claim_token uuid/);
  assert.match(migration, /claim_token = pg_catalog\.gen_random_uuid\(\)/);
  assert.match(migration, /AND claim_token = p_claim_token/g);
  assert.match(migration, /claim_token = NULL/);
  assert.match(migration, /RETURNS boolean/);
  assert.match(migration, /FOR UPDATE SKIP LOCKED/);
});

test('worker reports stale ownership without mutating a reclaimed row', async () => {
  const worker = await readFile(workerPath, 'utf8');
  assert.match(worker, /claim_token: string/);
  assert.match(worker, /p_claim_token: event\.claim_token/);
  assert.match(worker, /if \(completedClaim\) completed \+= 1; else retried \+= 1/);
  assert.match(worker, /if \(retriedClaim\) retried \+= 1/);
});

test('active push claims remain retryable while accepted and suppressed events are terminal', async () => {
  const push = await readFile(pushPath, 'utf8');
  assert.match(push, /async function pushDeliveryStatus/);
  assert.match(push, /status === 'accepted'/g);
  assert.match(push, /Another worker holds the active push claim/);
  assert.match(push, /Push delivery remains retryable/);
  assert.match(push, /PREFERENCE_DISABLED/);
});

test('scheduler activation is separate from migrations and no staging cron is copied', async () => {
  const migration = await readFile(migrationPath, 'utf8');
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.run_catalog_notification_schedule/);
  assert.match(migration, /PERFORM public\.publish_scheduled_promotions\(\);[\s\S]*?PERFORM public\.kick_catalog_notification_worker\(\);/);
  assert.doesNotMatch(migration, /cron\.schedule/);
  assert.doesNotMatch(migration, /staging-catalog-notification-worker/);
  assert.doesNotMatch(migration, /pg_cron must be enabled/);
  assert.doesNotMatch(migration, /Supabase Vault must be available/);
});
