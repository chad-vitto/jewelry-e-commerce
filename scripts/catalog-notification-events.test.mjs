import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const migrationPath = new URL('../supabase/migrations/20261118103000_catalog_notification_events.sql', import.meta.url);
const pushFunctionPath = new URL('../supabase/functions/send-push-notification/index.ts', import.meta.url);
const promotionHookPath = new URL('../hooks/useAdminPromotions.ts', import.meta.url);
const productHookPath = new URL('../hooks/useAdminProducts.ts', import.meta.url);

test('catalog events use recipient-specific idempotent keys and meaningful changes', async () => {
  const migration = await readFile(migrationPath, 'utf8');
  assert.match(migration, /NEW\.is_active\s+AND NEW\.starts_at <= pg_catalog\.now\(\)\s+AND NEW\.ends_at > pg_catalog\.now\(\)/);
  assert.match(migration, /NEW\.is_active AND NEW\.stock_quantity > 0\s+AND NEW\.new_arrival_published_at IS NULL/);
  assert.match(migration, /OLD\.stock_quantity <= 0/);
  assert.match(migration, /NEW\.price_php < OLD\.price_php/);
  assert.match(migration, /FROM public\.wishlist w/);
  assert.match(migration, /p\.role = 'customer'/);
  assert.match(migration, /ON CONFLICT \(event_key\) DO NOTHING/g);
});

test('catalog delivery is additive to the production v14 direct-send contract', async () => {
  const edge = await readFile(pushFunctionPath, 'utf8');
  assert.match(edge, /interface PushNotificationRequest/);
  assert.match(edge, /Missing user_id/);
  assert.match(edge, /payload\.notification_type/);
  assert.match(edge, /Only admins can dispatch notifications/);
  assert.match(edge, /deliverCatalogOutboxEvent/);
  assert.match(edge, /PREFERENCE_DISABLED/);
  assert.match(edge, /claim_notification_push/);
  assert.match(edge, /Product is not currently available/);
});

test('admin catalog mutations dispatch only after a successful database write', async () => {
  const [promotions, products] = await Promise.all([
    readFile(promotionHookPath, 'utf8'),
    readFile(productHookPath, 'utf8'),
  ]);
  assert.match(promotions, /await dispatchCatalogNotificationSource\('promotion', data\.id\)/);
  assert.match(promotions, /await dispatchCatalogNotificationSource\('promotion', id\)/);
  assert.match(products, /await dispatchCatalogNotificationSource\('product', data\.id\)/);
  assert.match(products, /await dispatchCatalogNotificationSource\('product', id\)/);
  assert.ok(promotions.indexOf('await dispatchCatalogNotificationSource') > promotions.indexOf('if (insertError)'));
  assert.ok(products.indexOf('await dispatchCatalogNotificationSource') > products.indexOf('if (insertError)'));
});
