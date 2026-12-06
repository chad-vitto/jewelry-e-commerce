import { ContactInfo, Order, OrderItem, ShippingAddressForm } from '@/types';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/store';
import { useState } from 'react';
import { saveShippingAddress } from '@/services/addressServices';

interface CreateOrderInput {
  items: OrderItem[];
  subtotal_php: number;
  discount_amount_php: number;
  promotion_id: string | null;
  promotion_title: string | null;
  shipping_fee_php: number;
  payment_method: 'gcash' | 'paymaya' | 'bank_transfer';
  shipping_address: ShippingAddressForm;
  contact_info: ContactInfo;
  notes?: string;
}

interface UseOrderCreationReturn {
  isCreating: boolean;
  error: string | null;
  createOrder: (input: CreateOrderInput) => Promise<{ error: string | null; data?: Order }>;
}

export function useOrderCreation(): UseOrderCreationReturn {
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const user = useAuthStore((state) => state.user);

  const createOrder = async (input: CreateOrderInput): Promise<{ error: string | null; data?: Order }> => {
    setIsCreating(true);
    setError(null);

    try {
      if (!user) throw new Error('You must be signed in to create an order');
      if (input.items.some((item) => !item.product_id)) {
        throw new Error('Every order item must reference a product');
      }

      const address = await saveShippingAddress(
        user.id,
        input.shipping_address,
        null,
        'Home',
        false,
      );

      const { data: orderId, error: createError } = await supabase.rpc(
        'create_order',
        {
          p_items: input.items.map((item) => ({
            product_id: item.product_id,
            quantity: item.quantity,
            size: item.size,
          })),
          p_shipping_address_id: address.id,
          p_payment_method: input.payment_method === 'paymaya' ? 'maya' : input.payment_method,
          p_promotion_id: input.promotion_id,
          p_notes: input.notes || input.contact_info.notes || null,
        },
      );

      if (createError) throw createError;
      if (!orderId) throw new Error('Order creation returned no order ID');

      const { data, error: fetchError } = await supabase
        .from('orders')
        .select('*')
        .eq('id', orderId)
        .single();

      if (fetchError) throw fetchError;

      return { error: null, data: data as Order };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to create order';
      setError(errorMessage);
      return { error: errorMessage };
    } finally {
      setIsCreating(false);
    }
  };

  return {
    isCreating,
    error,
    createOrder,
  };
}
