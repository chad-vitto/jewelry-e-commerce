import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const migrationPath = new URL(
  '../supabase/migrations/20261119133000_reset_test_data.sql',
  import.meta.url,
);
const edgePath = new URL(
  '../supabase/functions/reset-test-data/index.ts',
  import.meta.url,
);
const settingsPath = new URL(
  '../app/profile/settings/index.tsx',
  import.meta.url,
);
const screenPath = new URL(
  '../app/profile/settings/reset-test-data.tsx',
  import.meta.url,
);
const servicePath = new URL(
  '../services/resetTestDataService.ts',
  import.meta.url,
);

test('reset test data migration enforces scope and inventory stop conditions', async () => {
  const migration = await readFile(migrationPath, 'utf8');
  assert.match(
    migration,
    /p_scope IS NULL OR p_scope NOT IN \('customer', 'global'\)/,
  );
  assert.match(migration, /Only administrators can perform a global reset/);
  assert.match(migration, /RESET_BLOCKED_DELIVERED_RESERVATIONS/);
  assert.match(migration, /o\.order_status = ''delivered''/);
  assert.match(
    migration,
    /CREATE TEMP TABLE IF NOT EXISTS reset_restore_products/,
  );
  assert.match(migration, /FOR UPDATE OF ir/);
  assert.match(migration, /app\.reset_test_data/);
  assert.match(migration, /DELETE FROM public\.notifications/);
  assert.match(migration, /DELETE FROM public\.orders/);
  assert.match(migration, /reset_test_data_audit/);
});

test('edge function authenticates server-side and protects global scope', async () => {
  const edge = await readFile(edgePath, 'utf8');
  assert.match(edge, /\/auth\/v1\/user/);
  assert.match(edge, /'is_admin'/);
  assert.match(edge, /const isAdmin = adminResult === true/);
  assert.match(edge, /Only administrators can perform a global reset/);
  assert.match(edge, /payload\.confirmation !== 'RESET TEST DATA'/);
  assert.match(edge, /crypto\.randomUUID\(\)/);
  assert.match(edge, /storage\/v1\/object\/payment-proofs/);
  assert.match(edge, /failed_storage_files/);
  assert.match(edge, /record_reset_test_data_result/);
});

test('settings and reset screen expose customer/admin scope safely', async () => {
  const [settings, screen, service] = await Promise.all([
    readFile(settingsPath, 'utf8'),
    readFile(screenPath, 'utf8'),
    readFile(servicePath, 'utf8'),
  ]);
  assert.match(settings, /Developer Tools/);
  assert.match(settings, /Reset Test Data/);
  assert.match(
    settings,
    /Clear test transactions and reset your testing environment\./,
  );
  assert.match(settings, /reset-test-data/);
  assert.match(screen, /Personal Data Reset/);
  assert.match(screen, /Global Development Reset/);
  assert.match(screen, /RESET TEST DATA/);
  assert.match(screen, /confirmation === CONFIRMATION_PHRASE/);
  assert.match(screen, /Deleted Storage files/);
  assert.match(service, /previewResetTestData/);
  assert.match(service, /executeResetTestData/);
});
