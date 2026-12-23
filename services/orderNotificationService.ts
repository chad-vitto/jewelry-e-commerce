import { supabase } from '@/lib/supabase';

export type OrderLifecycleEvent =
  | 'order_placed'
  | 'order_cancelled'
  | 'payment_verified'
  | 'fulfillment_started'
  | 'order_shipped'
  | 'order_delivered';

export async function sendOrderLifecyclePush(
  orderId: string,
  eventType: OrderLifecycleEvent,
): Promise<void> {
  try {
    const { data, error } = await supabase.functions.invoke(
      'send-push-notification',
      {
        body: {
          order_id: orderId,
          event_type: eventType,
        },
      },
    );

    if (error) {
      console.warn(
        `[Order Notification] Failed (${eventType}):`,
        error.message,
      );
    } else if (data?.success === false && data?.skipped !== true) {
      console.warn(
        `[Order Notification] Not accepted (${eventType}):`,
        data?.error ?? 'Unknown notification error',
      );
    }
  } catch (error) {
    console.warn(
      `[Order Notification] Unexpected error (${eventType}):`,
      error,
    );
  }
}