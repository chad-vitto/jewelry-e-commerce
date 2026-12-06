// services/orderFulfillmentService.ts
import { supabase } from '@/lib/supabase';
import type { Order } from '@/types';
import { sendOrderLifecyclePush } from '@/services/orderNotificationService';

/**
 * Start Processing
 * - Updates order status to "processing"
 * - Sets processing_started_at timestamp
 */
export async function startProcessing(orderId: string): Promise<Order | null> {
  const { data, error } = await supabase
    .rpc('start_order_processing', { p_order_id: orderId })
    .single();

  if (error) throw error;

  const order = data as Order;
  await sendOrderLifecyclePush(order.id, 'fulfillment_started');
  return order;
}

/**
 * Ship Order
 * - Updates order status to "shipped"
 * - Records tracking number, carrier, and shipped_at timestamp
 */
export async function shipOrder(
  orderId: string,
  params: { trackingNumber?: string | null; shippingCarrier?: string | null }
): Promise<Order | null> {
  const { data, error } = await supabase
    .rpc('advance_order_fulfillment', {
      p_order_id: orderId,
      p_next_status: 'shipped',
      p_tracking_number: params.trackingNumber ?? null,
      p_shipping_carrier: params.shippingCarrier ?? null,
    })
    .single();

  if (error) throw error;

  const order = data as Order;
  await sendOrderLifecyclePush(order.id, 'order_shipped');
  return order;
}

/**
 * Mark Delivered
 * - Updates order status to "delivered"
 * - Sets delivered_at timestamp
 */
export async function markDelivered(orderId: string): Promise<Order | null> {
  const { data, error } = await supabase
    .rpc('advance_order_fulfillment', {
      p_order_id: orderId,
      p_next_status: 'delivered',
      p_tracking_number: null,
      p_shipping_carrier: null,
    })
    .single();

  if (error) throw error;

  const order = data as Order;
  await sendOrderLifecyclePush(order.id, 'order_delivered');
  return order;
}
