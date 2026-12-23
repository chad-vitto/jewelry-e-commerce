declare const Deno: {
  env: {
    get: (key: string) => string | undefined;
  };
};

interface PushNotificationRequest {
  user_id?: string;
  title?: string;
  body?: string;
  notification_type?:
  | 'order_updates'
  | 'promotions'
  | 'wishlist_alerts'
  | 'new_arrivals';
  order_id?: string;
  event_type?: OrderLifecycleEvent;
  notification_source?: CatalogSource;
  source_id?: string;
}

type OrderLifecycleEvent =
  | 'order_placed'
  | 'order_cancelled'
  | 'payment_verified'
  | 'fulfillment_started'
  | 'order_shipped'
  | 'order_delivered';
type CatalogSource = 'promotion' | 'product';
interface NotificationEvent {
  event_key: string;
  user_id: string;
  event_type: string;
  title: string;
  body: string;
  notification_type: NotificationType;
  data?: Record<string, string>;
}
type NotificationType =
  | 'order_updates'
  | 'promotions'
  | 'wishlist_alerts'
  | 'new_arrivals';

const lifecycleEvents: Record<OrderLifecycleEvent, { title: string; body: string }> = {
  order_placed: { title: 'Order Placed', body: "We've received your order! Thank you for shopping with Reloved Gold." },
  order_cancelled: { title: 'Order Cancelled', body: 'Your order has been cancelled successfully.' },
  payment_verified: { title: 'Payment Verified', body: 'Your payment has been verified. Your order is confirmed.' },
  fulfillment_started: { title: 'Order Update ✨', body: 'Your order is now being processed.' },
  order_shipped: { title: 'Order Shipped', body: 'Your order has been shipped. Your tracking information is available.' },
  order_delivered: { title: 'Order Delivered', body: 'Your order has been delivered. We hope you enjoy your purchase!' },
};
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getDefaultKey(
  jsonEnvName: string,
  legacyEnvName: string,
): string {
  const jsonValue = Deno.env.get(jsonEnvName);

  if (jsonValue) {
    const keys = JSON.parse(jsonValue);
    return keys.default;
  }

  const legacyValue = Deno.env.get(legacyEnvName);

  if (!legacyValue) {
    throw new Error(`Missing ${jsonEnvName}`);
  }

  return legacyValue;
}

function serviceHeaders(key: string): HeadersInit {
  return { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
}

async function json(url: string, key: string, init: RequestInit = {}) {
  const response = await fetch(url, {
    ...init,
    headers: { ...serviceHeaders(key), ...(init.headers ?? {}) },
  });
  if (!response.ok) throw new Error(await response.text());
  return response.status === 204 ? null : response.json();
}

async function claim(supabaseUrl: string, key: string, eventKey: string) {
  return (await json(`${supabaseUrl}/rest/v1/rpc/claim_notification_push`, key, {
    method: 'POST',
    body: JSON.stringify({ p_event_key: eventKey }),
  })) === true;
}

async function pushDeliveryStatus(
  supabaseUrl: string,
  key: string,
  eventKey: string,
): Promise<'sending' | 'accepted' | 'failed' | null> {
  const url = new URL(`${supabaseUrl}/rest/v1/notification_push_deliveries`);
  url.searchParams.set('select', 'status');
  url.searchParams.set('event_key', `eq.${eventKey}`);
  url.searchParams.set('limit', '1');
  return (await json(url.toString(), key))[0]?.status ?? null;
}

async function updateDelivery(
  supabaseUrl: string,
  key: string,
  eventKey: string,
  status: 'accepted' | 'failed',
  ticketId: string | null,
  errorCode: string | null,
) {
  const url = new URL(`${supabaseUrl}/rest/v1/notification_push_deliveries`);
  url.searchParams.set('event_key', `eq.${eventKey}`);
  await json(url.toString(), key, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({
      status,
      expo_ticket_id: ticketId,
      error_code: errorCode,
      updated_at: new Date().toISOString(),
    }),
  });
}

async function deliverEvent(
  supabaseUrl: string,
  key: string,
  event: NotificationEvent,
) {
  const preferenceUrl = new URL(`${supabaseUrl}/rest/v1/notification_preferences`);
  preferenceUrl.searchParams.set('select', event.notification_type);
  preferenceUrl.searchParams.set('user_id', `eq.${event.user_id}`);
  preferenceUrl.searchParams.set('limit', '1');
  const preferences = await json(preferenceUrl.toString(), key);

  if (!(preferences[0]?.[event.notification_type] ?? false)) {
    if (await claim(supabaseUrl, key, event.event_key)) {
      await updateDelivery(supabaseUrl, key, event.event_key, 'accepted', null, 'PREFERENCE_DISABLED');
      return { skipped: true, completed: true, reason: 'Notification preference is disabled.' };
    }
    const status = await pushDeliveryStatus(supabaseUrl, key, event.event_key);
    return status === 'accepted'
      ? { skipped: true, completed: true, reason: 'This notification was already sent.' }
      : { skipped: true, retry: true, reason: 'Another worker holds the active push claim.' };
  }

  if (!(await claim(supabaseUrl, key, event.event_key))) {
    const status = await pushDeliveryStatus(supabaseUrl, key, event.event_key);
    return status === 'accepted'
      ? { skipped: true, completed: true, reason: 'This notification was already sent.' }
      : { skipped: true, retry: true, reason: status === 'sending' ? 'Another worker holds the active push claim.' : 'Push delivery remains retryable.' };
  }

  const tokenUrl = new URL(`${supabaseUrl}/rest/v1/device_tokens`);
  tokenUrl.searchParams.set('select', 'expo_push_token');
  tokenUrl.searchParams.set('user_id', `eq.${event.user_id}`);
  tokenUrl.searchParams.set('order', 'updated_at.desc');
  tokenUrl.searchParams.set('limit', '1');
  const token = (await json(tokenUrl.toString(), key))[0]?.expo_push_token;
  if (!token) {
    await updateDelivery(supabaseUrl, key, event.event_key, 'failed', null, 'NO_EXPO_PUSH_TOKEN');
    return { skipped: true, retry: true, reason: 'No Expo push token found for this user.' };
  }

  let response: Response;
  try {
    response = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: token,
        title: event.title,
        body: event.body,
        sound: 'default',
        channelId: 'default',
        ...(event.data ? { data: event.data } : {}),
      }),
    });
  } catch (error) {
    await updateDelivery(supabaseUrl, key, event.event_key, 'failed', null, 'EXPO_REQUEST_FAILED');
    throw error;
  }

  let expo: { data?: { id?: unknown; status?: unknown; details?: { error?: unknown } } | Array<{ id?: unknown; status?: unknown; details?: { error?: unknown } }> };
  try {
    expo = await response.json();
  } catch {
    await updateDelivery(supabaseUrl, key, event.event_key, 'failed', null, 'INVALID_EXPO_RESPONSE');
    return { success: false, retry: true };
  }
  const ticket = Array.isArray(expo.data) ? expo.data[0] : expo.data;
  const accepted = response.ok && ticket?.status === 'ok';
  await updateDelivery(
    supabaseUrl,
    key,
    event.event_key,
    accepted ? 'accepted' : 'failed',
    typeof ticket?.id === 'string' ? ticket.id : null,
    typeof ticket?.details?.error === 'string' ? ticket.details.error : (accepted ? null : `EXPO_HTTP_${response.status}`),
  );
  return accepted ? { success: true, completed: true } : { success: false, retry: true };
}

export async function deliverCatalogOutboxEvent(
  supabaseUrl: string,
  key: string,
  event: Omit<NotificationEvent, 'notification_type' | 'data'>,
) {
  const notificationType: NotificationType = event.event_type === 'promotion_published'
    ? 'promotions'
    : event.event_type === 'new_arrival'
      ? 'new_arrivals'
      : 'wishlist_alerts';
  return deliverEvent(supabaseUrl, key, {
    ...event,
    notification_type: notificationType,
    data: { event_type: event.event_type },
  });
}

async function catalogEvents(
  supabaseUrl: string,
  key: string,
  source: CatalogSource,
  sourceId: string,
): Promise<NotificationEvent[]> {
  const sourceUrl = new URL(`${supabaseUrl}/rest/v1/${source === 'promotion' ? 'promotions' : 'products'}`);
  sourceUrl.searchParams.set('select', source === 'promotion' ? 'id,is_active,starts_at,ends_at' : 'id,is_active,stock_quantity');
  sourceUrl.searchParams.set('id', `eq.${sourceId}`);
  sourceUrl.searchParams.set('limit', '1');
  const record = (await json(sourceUrl.toString(), key))[0];
  const eligible = source === 'promotion'
    ? record?.is_active && new Date(record.starts_at).getTime() <= Date.now() && new Date(record.ends_at).getTime() > Date.now()
    : record?.is_active && record.stock_quantity > 0;
  if (!eligible) throw new Error(source === 'promotion' ? 'Promotion is not currently available.' : 'Product is not currently available.');

  const eventUrl = new URL(`${supabaseUrl}/rest/v1/notifications`);
  eventUrl.searchParams.set('select', 'event_key,user_id,event_type,title,body');
  eventUrl.searchParams.set('event_key', `like.${source}:${sourceId}:%`);
  eventUrl.searchParams.set('event_type', source === 'promotion' ? 'eq.promotion_published' : 'in.(new_arrival,wishlist_back_in_stock,wishlist_price_drop)');
  const rows = await json(eventUrl.toString(), key);
  return rows.map((row: Omit<NotificationEvent, 'notification_type' | 'data'>) => ({
    ...row,
    notification_type: row.event_type === 'promotion_published' ? 'promotions' : row.event_type === 'new_arrival' ? 'new_arrivals' : 'wishlist_alerts',
    data: { source, source_id: sourceId, event_type: row.event_type },
  }));
}

export default {
  async fetch(req: Request) {
    if (req.method !== "POST") {
      return Response.json(
        {
          success: false,
          error: "Method not allowed",
        },
        { status: 405 },
      );
    }

    try {
      // --------------------------------------------------
      // 1. Authenticate the caller
      // --------------------------------------------------

      const authHeader = req.headers.get("Authorization");

      if (!authHeader?.startsWith("Bearer ")) {
        return Response.json(
          {
            success: false,
            error: "Missing authentication token.",
          },
          { status: 401 },
        );
      }

      const supabaseUrl = Deno.env.get("SUPABASE_URL")!;

      const publishableKey = getDefaultKey(
        "SUPABASE_PUBLISHABLE_KEYS",
        "SUPABASE_ANON_KEY",
      );

      const secretKey = getDefaultKey(
        "SUPABASE_SECRET_KEYS",
        "SUPABASE_SERVICE_ROLE_KEY",
      );

      // Ask Supabase Auth who owns this JWT.
      const userResponse = await fetch(
        `${supabaseUrl}/auth/v1/user`,
        {
          method: "GET",
          headers: {
            apikey: publishableKey,
            Authorization: authHeader,
          },
        },
      );

      if (!userResponse.ok) {
        return Response.json(
          {
            success: false,
            error: "Invalid authentication token.",
          },
          { status: 401 },
        );
      }

      const user = await userResponse.json();

      // Check caller role
      const profileUrl = new URL(
        `${supabaseUrl}/rest/v1/profiles`,
      );

      profileUrl.searchParams.set(
        "select",
        "role",
      );

      profileUrl.searchParams.set(
        "id",
        `eq.${user.id}`,
      );

      profileUrl.searchParams.set(
        "limit",
        "1",
      );

      const profileResponse = await fetch(
        profileUrl.toString(),
        {
          method: "GET",
          headers: {
            apikey: secretKey,
            Authorization: `Bearer ${secretKey}`,
          },
        },
      );

      if (!profileResponse.ok) {
        const details = await profileResponse.text();

        return Response.json(
          {
            success: false,
            error: "Failed to verify caller role.",
            details,
          },
          { status: 500 },
        );
      }

      const profiles = await profileResponse.json();
      const callerRole = profiles[0]?.role ?? "customer";
      const isAdmin = callerRole === "admin";

      // --------------------------------------------------
      // 2. Read request
      // --------------------------------------------------

      const payload: PushNotificationRequest = await req.json();

      // Catalog and lifecycle events use the durable claim path. The legacy
      // direct-send contract below remains unchanged for existing clients.
      if (payload.notification_source || payload.event_type) {
        // Catalog notifications remain admin-only.
        if (payload.notification_source) {
          if (!isAdmin) {
            return Response.json(
              { success: false, error: 'Only admins can dispatch catalog notifications.' },
              { status: 403 },
            );
          }

          if (
            !payload.source_id ||
            !uuidPattern.test(payload.source_id) ||
            !['promotion', 'product'].includes(payload.notification_source)
          ) {
            return Response.json(
              { success: false, error: 'Invalid catalog notification source.' },
              { status: 400 },
            );
          }
          const results = await Promise.all(
            (await catalogEvents(supabaseUrl, secretKey, payload.notification_source, payload.source_id))
              .map((event) => deliverEvent(supabaseUrl, secretKey, event)),
          );
          return Response.json({
            success: true,
            delivered: results.filter((result) => result.success).length,
            skipped: results.filter((result) => result.skipped).length,
          });
        }

        if (
          !payload.event_type ||
          !payload.order_id ||
          !uuidPattern.test(payload.order_id) ||
          !Object.hasOwn(lifecycleEvents, payload.event_type)
        ) {
          return Response.json(
            { success: false, error: 'Invalid order lifecycle event.' },
            { status: 400 },
          );
        }

        const customerLifecycleEvents: Partial<Record<OrderLifecycleEvent, 'pending' | 'cancelled'>> = {
          order_placed: 'pending',
          order_cancelled: 'cancelled',
        };

        // Customers may dispatch only their own Order Placed or Order
        // Cancelled event, and only while the order is in the expected state.
        // All existing payment/fulfillment lifecycle events remain admin-only.
        if (!isAdmin) {
          const requiredStatus = customerLifecycleEvents[payload.event_type];
          if (!requiredStatus) {
            return Response.json(
              { success: false, error: 'Only admins can dispatch this order lifecycle event.' },
              { status: 403 },
            );
          }

          const orderUrl = new URL(`${supabaseUrl}/rest/v1/orders`);
          orderUrl.searchParams.set('select', 'customer_id,order_status');
          orderUrl.searchParams.set('id', `eq.${payload.order_id}`);
          orderUrl.searchParams.set('limit', '1');
          const order = (await json(orderUrl.toString(), secretKey))[0];

          if (!order || order.customer_id !== user.id || order.order_status !== requiredStatus) {
            return Response.json(
              { success: false, error: 'You are not authorized to dispatch this event for this order.' },
              { status: 403 },
            );
          }
        }

        const eventKey = `order:${payload.order_id}:${payload.event_type}`;
        const eventUrl = new URL(`${supabaseUrl}/rest/v1/notifications`);
        eventUrl.searchParams.set('select', 'event_key,user_id,event_type,order_id');
        eventUrl.searchParams.set('event_key', `eq.${eventKey}`);
        eventUrl.searchParams.set('user_id', 'not.is.null');
        eventUrl.searchParams.set('order_id', `eq.${payload.order_id}`);
        eventUrl.searchParams.set('event_type', `eq.${payload.event_type}`);
        eventUrl.searchParams.set('limit', '1');
        const event = (await json(eventUrl.toString(), secretKey))[0];
        if (!event) {
          return Response.json(
            { success: false, error: 'The order lifecycle event does not exist.' },
            { status: 404 },
          );
        }

        // Defense in depth: the notification recipient must also be the
        // authenticated customer for customer-initiated lifecycle events.
        if (!isAdmin && event.user_id !== user.id) {
          return Response.json(
            { success: false, error: 'You are not authorized to dispatch this notification.' },
            { status: 403 },
          );
        }

        const result = await deliverEvent(supabaseUrl, secretKey, {
          ...event,
          title: lifecycleEvents[payload.event_type].title,
          body: lifecycleEvents[payload.event_type].body,
          notification_type: 'order_updates',
          data: { order_id: payload.order_id, event_type: payload.event_type },
        });
        return Response.json({ success: result.success ?? true, ...result });
      }

      if (!payload.user_id) {
        return Response.json(
          {
            success: false,
            error: "Missing user_id.",
          },
          { status: 400 },
        );
      }

      // Users can only send to themselves.
      if (!isAdmin && payload.user_id !== user.id) {
        return Response.json(
          {
            success: false,
            error: "You can only send notifications to your own user.",
          },
          { status: 403 },
        );
      }

      if (!payload.notification_type) {
        return Response.json(
          {
            success: false,
            error: "Missing notification_type.",
          },
          { status: 400 },
        );
      }

      // 3. Check notification preferences
      const preferencesUrl = new URL(
        `${supabaseUrl}/rest/v1/notification_preferences`,
      );

      preferencesUrl.searchParams.set(
        "select",
        payload.notification_type,
      );

      preferencesUrl.searchParams.set(
        "user_id",
        `eq.${payload.user_id}`,
      );

      preferencesUrl.searchParams.set(
        "limit",
        "1",
      );

      const preferencesResponse = await fetch(
        preferencesUrl.toString(),
        {
          method: "GET",
          headers: {
            apikey: secretKey,
            Authorization: `Bearer ${secretKey}`,
          },
        },
      );

      if (!preferencesResponse.ok) {
        const details = await preferencesResponse.text();

        return Response.json(
          {
            success: false,
            error: "Failed to read notification preferences.",
            details,
          },
          { status: 500 },
        );
      }

      const preferences = await preferencesResponse.json();
      const preferenceEnabled =
        preferences[0]?.[payload.notification_type] ?? false;

      if (!preferenceEnabled) {
        return Response.json({
          success: true,
          skipped: true,
          reason: "Notification preference is disabled.",
        });
      }
      // --------------------------------------------------
      // 4. Find user's Expo push token
      // --------------------------------------------------

      const tokenUrl = new URL(
        `${supabaseUrl}/rest/v1/device_tokens`,
      );

      tokenUrl.searchParams.set(
        "select",
        "expo_push_token",
      );

      tokenUrl.searchParams.set(
        "user_id",
        `eq.${payload.user_id}`,
      );

      tokenUrl.searchParams.set(
        "order",
        "updated_at.desc",
      );

      tokenUrl.searchParams.set(
        "limit",
        "1",
      );

      const tokenResponse = await fetch(
        tokenUrl.toString(),
        {
          method: "GET",
          headers: {
            apikey: secretKey,
            Authorization: `Bearer ${secretKey}`,
          },
        },
      );

      if (!tokenResponse.ok) {
        const details = await tokenResponse.text();

        return Response.json(
          {
            success: false,
            error: "Failed to find device token.",
            details,
          },
          { status: 500 },
        );
      }

      const tokens = await tokenResponse.json();

      const expoPushToken = tokens[0]?.expo_push_token;

      if (!expoPushToken) {
        return Response.json(
          {
            success: false,
            error: "No Expo push token found for this user.",
          },
          { status: 404 },
        );
      }

      // --------------------------------------------------
      // 4. Send notification through Expo
      // --------------------------------------------------

      const expoResponse = await fetch(
        "https://exp.host/--/api/v2/push/send",
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Accept-Encoding": "gzip, deflate",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            to: expoPushToken,
            title: payload.title ?? "Reloved Gold ✨",
            body: payload.body ?? "You have a new notification.",
            sound: "default",
          }),
        },
      );

      const expoResult = await expoResponse.json();

      return Response.json(
        {
          success: expoResponse.ok,
          expo: expoResult,
        },
        { status: expoResponse.status },
      );

    } catch (error) {
      return Response.json(
        {
          success: false,
          error: error instanceof Error
            ? error.message
            : "Unknown error",
        },
        { status: 500 },
      );
    }
  },
};
