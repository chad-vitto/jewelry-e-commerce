import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const notificationsScreenPath = new URL('../app/notifications.tsx', import.meta.url);

test('notification icons reflect the event type and use Bell for unknown events', async () => {
  const screen = await readFile(notificationsScreenPath, 'utf8');
  const resolver = screen.match(
    /function getNotificationIcon\(eventType: string\) \{[\s\S]*?\n\}/,
  )?.[0];

  assert.ok(resolver);
  assert.match(resolver, /case 'payment_verified':\s+return CreditCard;/);
  assert.match(resolver, /case 'fulfillment_started':\s+return Package;/);
  assert.match(resolver, /case 'order_shipped':\s+return Truck;/);
  assert.match(resolver, /case 'order_delivered':\s+return PackageCheck;/);
  assert.match(resolver, /case 'promotion_published':\s+return Gift;/);
  assert.match(resolver, /case 'wishlist_back_in_stock':[\s\S]*?case 'wishlist_price_drop':\s+return Heart;/);
  assert.match(resolver, /case 'new_arrival':\s+return Star;/);
  assert.match(resolver, /default:\s+return Bell;/);
  assert.doesNotMatch(resolver, /is_read|\.title|\.body/);
});

test('notification cards use event icons for read and unread states', async () => {
  const screen = await readFile(notificationsScreenPath, 'utf8');

  assert.match(screen, /getNotificationIcon\(item\.event_type\)/);
  assert.match(screen, /<NotificationIcon size=\{19\} color=\{colors\.gold\.DEFAULT\} strokeWidth=\{1\.8\} \/>/);
  assert.match(screen, /styles\.iconCircle, !item\.is_read && styles\.unreadIconCircle/);
});
