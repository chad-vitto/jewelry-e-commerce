import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const routePath = new URL('../app/admin/orders/index.tsx', import.meta.url);
const detailPath = new URL('../app/admin/orders/[id].tsx', import.meta.url);
const adminHookPath = new URL('../hooks/useAdminOrder.ts', import.meta.url);
const customerHookPath = new URL('../hooks/useOrders.ts', import.meta.url);
const addressPolicyPath = new URL(
  '../supabase/migrations/20261119120000_admin_shipping_address_read.sql',
  import.meta.url,
);

test('admin order card navigates using the database order UUID', async () => {
  const route = await readFile(routePath, 'utf8');
  assert.match(route, /params:\s*\{\s*id:\s*order\.id\s*\}/);
  assert.match(route, /#\{order\.id\.slice\(0,\s*8\)\.toUpperCase\(\)\}/);
  assert.doesNotMatch(route, /params:\s*\{\s*id:\s*order\.(?:shortId|order_number)\s*\}/);
});

test('admin detail uses the unscoped admin lookup, not the customer-owned order hook', async () => {
  const detail = await readFile(detailPath, 'utf8');
  const adminHook = await readFile(adminHookPath, 'utf8');
  const customerHook = await readFile(customerHookPath, 'utf8');

  assert.match(detail, /useAdminOrder\(id\)/);
  assert.doesNotMatch(detail, /useOrder\(id\)/);
  assert.match(adminHook, /\.eq\('id',\s*id\)/);
  assert.doesNotMatch(adminHook, /\.eq\('customer_id'/);
  assert.match(adminHook, /canAccessDashboard/);
  assert.match(adminHook, /shipping_address:shipping_addresses!orders_shipping_address_id_fkey/);
  assert.match(adminHook, /order_items\s*\([\s\S]*?products\s*\([\s\S]*?product_images/);
  assert.match(customerHook, /\.eq\('customer_id',\s*userId\)/);
});

test('shipping-address visibility is extended only to staff reads', async () => {
  const policy = await readFile(addressPolicyPath, 'utf8');
  assert.match(policy, /FOR SELECT\s+TO authenticated\s+USING \(public\.is_staff\(\)\)/i);
  assert.doesNotMatch(policy, /FOR ALL|FOR INSERT|FOR UPDATE|FOR DELETE/i);
});
