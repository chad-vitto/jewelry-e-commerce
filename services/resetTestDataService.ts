import { supabase } from '@/lib/supabase';

export type ResetScope = 'customer' | 'global';

export interface ResetPreview {
  scope: ResetScope;
  actor_id: string;
  orders: number;
  order_items: number;
  payment_proofs: number;
  inventory_reservations: number;
  cart_items: number;
  wishlist_entries: number;
  inquiries: number;
  order_notifications: number;
  notification_push_deliveries: number;
  catalog_notification_outbox: number;
  receipt_files: number;
  receipt_paths: string[];
  safe_to_reset: boolean;
  unsafe_reserved_delivered_count: number;
  affected_products: number;
  inventory_blockers: Array<Record<string, unknown>>;
  preserved: string[];
}

export interface ResetResult {
  success: boolean;
  request_id: string;
  scope: ResetScope;
  deleted_orders: number;
  deleted_order_items: number;
  deleted_payment_proofs: number;
  deleted_inventory_reservations: number;
  restored_reservations: number;
  deleted_cart_items: number;
  deleted_wishlist_entries: number;
  deleted_inquiries: number;
  deleted_order_notifications: number;
  deleted_push_deliveries: number;
  deleted_catalog_outbox: number;
  receipt_files: number;
  deleted_storage_files: number;
  failed_storage_files: Array<{ path: string; error: string }>;
  storage_cleanup_complete: boolean;
}

export async function previewResetTestData(): Promise<ResetPreview> {
  const { data, error } = await supabase.functions.invoke('reset-test-data', {
    body: { operation: 'preview' },
  });
  if (error) throw error;
  if (!data?.preview) throw new Error(data?.error ?? 'Unable to preview reset test data.');
  return data.preview as ResetPreview;
}

export async function executeResetTestData(
  confirmation: string,
): Promise<{
  success: boolean;
  result?: ResetResult;
  preview?: ResetPreview;
  status?: string;
  error?: string;
  request_id?: string;
}> {
  const { data, error } = await supabase.functions.invoke('reset-test-data', {
    body: {
      operation: 'reset',
      confirmation,
    },
  });

  if (error) throw error;

  return data;
}