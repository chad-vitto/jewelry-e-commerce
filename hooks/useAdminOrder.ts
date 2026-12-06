import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store';
import { mapCustomerOrder } from '@/utils/orderMapper';
import type { CustomerOrder } from '@/types';
import type { CustomerOrderCard } from '@/hooks/useOrders';

export function useAdminOrder(id: string) {
  const [order, setOrder] = useState<CustomerOrderCard | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const canAccessDashboard = useAuthStore((state) => state.canAccessDashboard);

  const refetch = useCallback(async () => {
    if (!id || !canAccessDashboard) {
      setOrder(null);
      setError(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const { data, error: fetchError } = await supabase
        .from('orders')
        .select(`
          *,
          shipping_address:shipping_addresses!orders_shipping_address_id_fkey (*),
          order_items (
            *,
            products (
              *,
              product_images (*)
            )
          )
        `)
        .eq('id', id)
        .maybeSingle();

      if (fetchError) throw fetchError;
      if (!data) {
        setOrder(null);
        setError('Order not found');
        return;
      }

      setOrder(mapCustomerOrder(data as CustomerOrder));
    } catch (err) {
      console.error('Error fetching admin order:', err);
      setOrder(null);
      setError(err instanceof Error ? err.message : 'Failed to load order');
    } finally {
      setIsLoading(false);
    }
  }, [canAccessDashboard, id]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  useEffect(() => {
    if (!id || !canAccessDashboard) return;

    const channel = supabase
      .channel(`admin-order:${id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `id=eq.${id}`,
        },
        () => {
          void refetch();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [canAccessDashboard, id, refetch]);

  return { order, isLoading, error, refetch };
}
