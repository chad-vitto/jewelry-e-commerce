import { supabase } from '@/lib/supabase';

export type OrderLifecycleEvent =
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
      console.warn('Failed to send order update notification:', error);
    } else if (data?.success === false && data?.skipped !== true) {
      console.warn(
        'Order update notification was not accepted:',
        data?.error ?? 'Unknown notification error',
      );
    }
  } catch (error) {
    console.warn('Failed to send order update notification:', error);
  }
}
