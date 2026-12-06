import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const rootLayoutPath = new URL('../app/_layout.tsx', import.meta.url);
const orderNotificationServicePath = new URL('../services/orderNotificationService.ts', import.meta.url);
const orderFulfillmentServicePath = new URL('../services/orderFulfillmentService.ts', import.meta.url);
const pushFunctionPath = new URL('../supabase/functions/send-push-notification/index.ts', import.meta.url);
const customerOrderHookPath = new URL('../hooks/useOrders.ts', import.meta.url);
const adminOrderHookPath = new URL('../hooks/useAdminOrder.ts', import.meta.url);
const adminOrderRoutePath = new URL('../app/admin/orders/[id].tsx', import.meta.url);
const notificationInboxHookPath = new URL('../hooks/useNotificationInbox.ts', import.meta.url);
const orderCreationHookPath = new URL('../hooks/useOrderCreation.ts', import.meta.url);
const adminPaymentsHookPath = new URL('../hooks/useAdminPayments.ts', import.meta.url);
const shippingAddressPolicyPath = new URL('../supabase/migrations/20261119120000_admin_shipping_address_read.sql', import.meta.url);
const notificationPreferencesPolicyPath = new URL('../supabase/migrations/20261119121000_notification_preferences_owner_access.sql', import.meta.url);
const adminProfileRoleMigrationPath = new URL('../supabase/migrations/20261119122000_admin_profile_role_rpc.sql', import.meta.url);
const orderLifecycleMigrationPath = new URL('../supabase/migrations/20261119130000_order_lifecycle_event_integrity.sql', import.meta.url);
const profileAvatarAccessMigrationPath = new URL('../supabase/migrations/20261119131000_harden_profile_avatar_access.sql', import.meta.url);
const notificationSoftDeleteMigrationPath = new URL('../supabase/migrations/20261119132000_notification_soft_delete.sql', import.meta.url);
const pushServicePath = new URL('../services/pushNotificationService.ts', import.meta.url);
const authStorePath = new URL('../store/authStore.ts', import.meta.url);
const adminUsersHookPath = new URL('../hooks/useAdminUsers.ts', import.meta.url);
const profileEditPath = new URL('../app/profile/edit.tsx', import.meta.url);
const imageUploadHookPath = new URL('../hooks/useImageUpload.ts', import.meta.url);
const notificationScreenPath = new URL('../app/notifications.tsx', import.meta.url);
const notificationCenterMigrationPath = new URL('../supabase/migrations/20261106000100_create_notification_center.sql', import.meta.url);
const productionNotificationCenterArtifactPath = new URL('../outputs/production-catalog-notification-deployment/00-notification-center-prerequisite.sql', import.meta.url);
const productionCatalogMigrationsArtifactPath = new URL('../outputs/production-catalog-notification-deployment/02-production-migrations.sql', import.meta.url);

test('foreground notification presentation and Android channel are configured at app startup', async () => {
  const [rootLayout, pushService] = await Promise.all([
    readFile(rootLayoutPath, 'utf8'),
    readFile(pushServicePath, 'utf8'),
  ]);

  assert.match(rootLayout, /Notifications\.setNotificationHandler\(\{/);
  assert.match(rootLayout, /shouldShowBanner:\s*true/);
  assert.match(rootLayout, /shouldShowList:\s*true/);
  assert.match(rootLayout, /handleError:\s*\(notificationId,\s*error\)/);
  assert.match(rootLayout, /ensureDefaultNotificationChannel\(\)/);
  assert.match(pushService, /setNotificationChannelAsync\('default'/);
  assert.match(pushService, /enableVibrate:\s*true/);
  assert.match(pushService, /showBadge:\s*true/);
});

test('customer order reads are owner-scoped while admin order reads use the staff route', async () => {
  const [customerHook, adminHook, adminRoute, shippingPolicy] = await Promise.all([
    readFile(customerOrderHookPath, 'utf8'),
    readFile(adminOrderHookPath, 'utf8'),
    readFile(adminOrderRoutePath, 'utf8'),
    readFile(shippingAddressPolicyPath, 'utf8'),
  ]);

  assert.match(customerHook, /\.eq\('customer_id',\s*userId\)/);
  assert.match(customerHook, /if \(!queryCustomerId\)/);
  assert.match(adminHook, /canAccessDashboard/);
  assert.doesNotMatch(adminHook, /\.eq\('customer_id'/);
  assert.match(adminRoute, /useAdminOrder\(id\)/);
  assert.match(shippingPolicy, /FOR SELECT\s+TO authenticated\s+USING \(public\.is_staff\(\)\)/i);
  assert.doesNotMatch(shippingPolicy, /FOR ALL|FOR INSERT|FOR UPDATE|FOR DELETE/i);
});

test('notification preference reads and writes are restricted to the authenticated owner', async () => {
  const migration = await readFile(notificationPreferencesPolicyPath, 'utf8');

  assert.match(migration, /ENABLE ROW LEVEL SECURITY/);
  assert.match(migration, /FOR SELECT[\s\S]*?USING \(user_id = auth\.uid\(\)\)/);
  assert.match(migration, /FOR INSERT[\s\S]*?WITH CHECK \(user_id = auth\.uid\(\)\)/);
  assert.match(migration, /FOR UPDATE[\s\S]*?USING \(user_id = auth\.uid\(\)\)[\s\S]*?WITH CHECK \(user_id = auth\.uid\(\)\)/);
  assert.match(migration, /REVOKE ALL[\s\S]*FROM PUBLIC, anon, authenticated/);
});

test('admin role changes use the hardened RPC and preserve profile editing permissions', async () => {
  const migration = await readFile(adminProfileRoleMigrationPath, 'utf8');
  const hook = await readFile(adminUsersHookPath, 'utf8');

  assert.match(migration, /Only admins can change profile roles/);
  assert.match(migration, /Admins cannot change their own role/);
  assert.match(migration, /The final admin cannot be demoted/);
  assert.match(migration, /GRANT UPDATE \(full_name, phone_number, avatar_url\)/);
  assert.match(hook, /\.rpc\('admin_set_profile_role'/);
  assert.doesNotMatch(hook, /\.update\(\{\s*role:\s*newRole\s*\}\)/);
});

test('order creation uses the transactional production RPC and authoritative address ID', async () => {
  const hook = await readFile(orderCreationHookPath, 'utf8');

  assert.match(hook, /saveShippingAddress\(\s*user\.id/);
  assert.match(hook, /\.rpc\(\s*'create_order'/);
  assert.match(hook, /p_shipping_address_id:\s*address\.id/);
  assert.match(hook, /p_payment_method:\s*input\.payment_method === 'paymaya' \? 'maya'/);
  assert.match(hook, /Every order item must reference a product/);
  assert.doesNotMatch(hook, /\.from\('orders'\)\s*\.insert/);
});

test('verified order transitions persist deterministic events before dispatch', async () => {
  const [migration, fulfillmentService, adminPayments] = await Promise.all([
    readFile(orderLifecycleMigrationPath, 'utf8'),
    readFile(orderFulfillmentServicePath, 'utf8'),
    readFile(adminPaymentsHookPath, 'utf8'),
  ]);

  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.verify_payment_proof/);
  assert.match(migration, /'order:' \|\| v_order\.id::text \|\| ':payment_verified'/);
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.advance_order_fulfillment/);
  assert.match(migration, /FOR UPDATE/);
  assert.match(migration, /A tracking number is required before shipping/);
  assert.match(migration, /ON CONFLICT \(event_key\) DO NOTHING/);
  assert.doesNotMatch(migration, /EXCEPTION WHEN OTHERS/i);
  assert.match(migration, /ALTER FUNCTION public\.advance_order_fulfillment[\s\S]*OWNER TO postgres/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.verify_payment_proof\(uuid\)\s+FROM PUBLIC, anon/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.advance_order_fulfillment/);

  for (const [service, event] of [
    ['startProcessing', 'fulfillment_started'],
    ['shipOrder', 'order_shipped'],
    ['markDelivered', 'order_delivered'],
  ]) {
    const operationStart = fulfillmentService.indexOf(`export async function ${service}`);
    const nextOperation = fulfillmentService.indexOf('\n/**', operationStart + 1);
    const operation = operationStart < 0
      ? ''
      : fulfillmentService.slice(
        operationStart,
        nextOperation < 0 ? undefined : nextOperation,
      );
    assert.ok(operation, `Expected ${service} implementation`);
    assert.ok(
      operation.indexOf('if (error) throw error;') <
        operation.indexOf(`sendOrderLifecyclePush(order.id, '${event}')`),
      `${event} dispatch must follow its successful transition`,
    );
  }

  assert.ok(
    adminPayments.indexOf('if (error) throw error;') <
      adminPayments.indexOf("sendOrderLifecyclePush((data as PaymentProof).order_id, 'payment_verified')"),
    'Payment notification must follow successful payment verification',
  );
});

test('profile and avatar policies constrain writes to authenticated owners', async () => {
  const migration = await readFile(profileAvatarAccessMigrationPath, 'utf8');

  for (const policy of [
    'insert_own_profile',
    'profiles_admin_update',
    'profiles_insert',
    'profiles_select_own',
    'profiles_staff_update',
    'profiles_update_own',
    'select_own_profile',
    'update_own_profile',
  ]) {
    assert.ok(
      migration.includes(`DROP POLICY IF EXISTS "${policy}"`),
      `Expected migration to replace observed profile policy ${policy}`,
    );
  }
  for (const policy of [
    'Give users authenticated access to folder 1oj01fe_1',
    'Give users authenticated access to folder 1oj01fe_2',
    'Give users authenticated access to folder 1oj01fe_3',
  ]) {
    assert.ok(
      migration.includes(`DROP POLICY IF EXISTS "${policy}"`),
      `Expected migration to replace observed avatar policy ${policy}`,
    );
  }
  assert.match(migration, /WITH CHECK \(id = auth\.uid\(\) AND role = 'customer'\)/);
  assert.match(migration, /GRANT UPDATE \(full_name, phone_number, avatar_url\)/);
  assert.match(migration, /bucket_id = 'avatars'[\s\S]*?storage\.foldername\(name\)\)\[1\] = auth\.uid\(\)::text/);
  assert.doesNotMatch(migration, /CREATE POLICY avatars_storage_public_read/);
  assert.doesNotMatch(migration, /WITH CHECK \(bucket_id = 'avatars'\);/);
});

test('avatar uploads use an owner-scoped storage folder', async () => {
  const profileEdit = await readFile(profileEditPath, 'utf8');
  const imageUpload = await readFile(imageUploadHookPath, 'utf8');

  assert.match(profileEdit, /'avatars',\s*user\.id/);
  assert.match(profileEdit, /storage\/v1\/object\/public\/avatars/);
  assert.match(profileEdit, /\.from\('avatars'\)[\s\S]*\.remove\(\[oldPath\]\)/);
  assert.match(imageUpload, /const storagePath = folder \? `\$\{folder\}\/\$\{fileName\}` : fileName/);
  assert.match(imageUpload, /\.upload\(storagePath,/);
});

test('profile, support, and shipping map placeholder actions are functional', async () => {
  const [profile, helpCenter, customerOrder, adminOrder, mapUtility] = await Promise.all([
    readFile(profileEditPath, 'utf8').catch(() => ''),
    readFile(new URL('../app/profile/settings/help-center.tsx', import.meta.url), 'utf8'),
    readFile(new URL('../app/profile/orders/[id].tsx', import.meta.url), 'utf8'),
    readFile(new URL('../app/admin/orders/[id].tsx', import.meta.url), 'utf8'),
    readFile(new URL('../utils/openAddressInMaps.ts', import.meta.url), 'utf8'),
  ]);

  assert.ok(profile !== undefined);
  const profileScreen = await readFile(new URL('../app/(tabs)/profile.tsx', import.meta.url), 'utf8');
  assert.match(profileScreen, /router\.push\('\/profile\/edit'\)/);
  assert.match(helpCenter, /Linking\.openURL[\s\S]*mailto:/);
  assert.match(customerOrder, /openAddressInMaps\(shippingAddress\)/);
  assert.match(adminOrder, /openAddressInMaps\(order\.shipping_address\)/);
  assert.match(mapUtility, /maps\.apple\.com/);
  assert.match(mapUtility, /google\.com\/maps\/search/);
});

test('notification inbox supports owner-scoped swipe, bulk, and soft deletion', async () => {
  const [migration, screen, hook, service] = await Promise.all([
    readFile(notificationSoftDeleteMigrationPath, 'utf8'),
    readFile(notificationScreenPath, 'utf8'),
    readFile(notificationInboxHookPath, 'utf8'),
    readFile(new URL('../services/notificationInboxService.ts', import.meta.url), 'utf8'),
  ]);

  assert.match(migration, /ADD COLUMN IF NOT EXISTS deleted_at/);
  assert.match(migration, /WHERE user_id = auth\.uid\(\)[\s\S]*deleted_at = pg_catalog\.now\(\)/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.soft_delete_notification/);
  assert.match(migration, /GRANT EXECUTE[\s\S]*TO authenticated/);
  assert.match(screen, /ReanimatedSwipeable/);
  assert.match(screen, /startSelection/);
  assert.match(screen, /toggleSelectAll/);
  assert.match(screen, /Delete Selected/);
  assert.match(screen, /clearAllNotifications/);
  assert.match(hook, /deleteSelectedNotifications/);
  assert.match(hook, /clearAllNotifications/);
  assert.match(service, /soft_delete_notification/);
  assert.match(service, /soft_delete_notifications/);
  assert.match(service, /soft_delete_all_notifications/);
});

test('push-token registration and sign-out removal remain owner-scoped', async () => {
  const [pushService, authStore] = await Promise.all([
    readFile(pushServicePath, 'utf8'),
    readFile(authStorePath, 'utf8'),
  ]);

  assert.match(pushService, /\.from\('device_tokens'\)[\s\S]*\.upsert/);
  assert.match(pushService, /onConflict:\s*'user_id,expo_push_token'/);
  assert.match(pushService, /export async function removePushToken/);
  assert.match(pushService, /\.from\('device_tokens'\)[\s\S]*\.delete\(\)/);
  assert.match(pushService, /\.eq\('user_id',\s*user\.id\)/);
  assert.match(pushService, /\.eq\('expo_push_token',\s*token\)/);
  assert.match(authStore, /removePushToken/);
  assert.ok(
    authStore.indexOf('removePushToken') < authStore.indexOf('supabase.auth.signOut()'),
    'The current device token must be removed before auth sign-out',
  );
});

test('notification reloads ignore stale responses after a newer filter or focus request', async () => {
  const hook = await readFile(notificationInboxHookPath, 'utf8');

  assert.match(hook, /const reloadGenerationRef = useRef\(0\)/);
  assert.match(hook, /const generation = \+\+reloadGenerationRef\.current/);
  assert.match(hook, /if \(generation !== reloadGenerationRef\.current\) return/);
  assert.match(hook, /if \(generation === reloadGenerationRef\.current\) setIsLoading\(false\)/);
});

test('order lifecycle pushes use the deployed event contract after successful mutations', async () => {
  const [orderNotificationService, fulfillmentService, pushFunction] = await Promise.all([
    readFile(orderNotificationServicePath, 'utf8'),
    readFile(orderFulfillmentServicePath, 'utf8'),
    readFile(pushFunctionPath, 'utf8'),
  ]);

  const startProcessing = fulfillmentService.match(
    /export async function startProcessing[\s\S]*?(?=\n\/\*\*|$)/,
  )?.[0];
  assert.ok(startProcessing);
  assert.ok(
    startProcessing.indexOf('if (error) throw error;') <
      startProcessing.indexOf("sendOrderLifecyclePush(order.id, 'fulfillment_started')"),
    'Fulfillment notification must follow the RPC that persists its inbox event',
  );
  assert.match(orderNotificationService, /order_id:\s*orderId/);
  assert.match(orderNotificationService, /event_type:\s*eventType/);
  assert.match(pushFunction, /Only admins can dispatch notifications/);
  assert.match(pushFunction, /The order lifecycle event does not exist/);
  assert.match(pushFunction, /claim_notification_push/);
});

test('notification cards use event-specific icons and product creation dispatches after image persistence', async () => {
  const [notificationScreen, productScreen] = await Promise.all([
    readFile(notificationScreenPath, 'utf8'),
    readFile(new URL('../app/admin/products/newProduct.tsx', import.meta.url), 'utf8'),
  ]);

  for (const event of [
    'payment_verified',
    'fulfillment_started',
    'order_shipped',
    'order_delivered',
    'promotion_published',
    'wishlist_back_in_stock',
    'wishlist_price_drop',
    'new_arrival',
  ]) {
    assert.ok(notificationScreen.includes(`case '${event}'`), `Expected icon mapping for ${event}`);
  }

  assert.ok(
    productScreen.indexOf('if (imageError) throw imageError;') <
      productScreen.indexOf("dispatchCatalogNotificationSource('product', product.id)"),
    'A product notification must follow successful image persistence',
  );
});

test('production-applied migration bodies match their recorded SQL artifacts', async () => {
  const [notificationCenterMigration, notificationCenterArtifact, catalogArtifact] = await Promise.all([
    readFile(notificationCenterMigrationPath, 'utf8'),
    readFile(productionNotificationCenterArtifactPath, 'utf8'),
    readFile(productionCatalogMigrationsArtifactPath, 'utf8'),
  ]);
  const normalize = (sql) => sql.replace(/\r\n/g, '\n').trim();
  const prerequisiteStart = notificationCenterArtifact.indexOf('-- Persistent customer inbox records');

  assert.notEqual(prerequisiteStart, -1);
  assert.equal(
    normalize(notificationCenterMigration),
    normalize(notificationCenterArtifact.slice(prerequisiteStart)),
  );

  const migrationNames = [
    '20261118103000_catalog_notification_events.sql',
    '20261118113000_catalog_notification_outbox.sql',
    '20261118123000_catalog_outbox_fencing.sql',
  ];

  for (let index = 0; index < migrationNames.length; index += 1) {
    const marker = `-- ${migrationNames[index]}`;
    const start = catalogArtifact.indexOf(marker);
    assert.notEqual(start, -1, `Missing production artifact section for ${migrationNames[index]}`);
    const bodyStart = catalogArtifact.indexOf('\n', start) + 1;
    const nextMarker = migrationNames[index + 1]
      ? catalogArtifact.indexOf(`-- ${migrationNames[index + 1]}`, bodyStart)
      : catalogArtifact.length;
    assert.notEqual(nextMarker, -1);

    const localMigration = await readFile(
      new URL(`../supabase/migrations/${migrationNames[index]}`, import.meta.url),
      'utf8',
    );
    assert.equal(
      normalize(localMigration),
      normalize(catalogArtifact.slice(bodyStart, nextMarker)),
      `Production SQL differs from MAIN source for ${migrationNames[index]}`,
    );
  }
});
