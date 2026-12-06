import { useState, useCallback, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { Product, Order, AdminOrder, Inquiry } from '@/types';
import { MOCK_PRODUCTS, MOCK_ADMIN_ORDERS } from '@/mock';
import { useAuthStore } from '@/store';
import { dispatchCatalogNotificationSource } from '@/services/catalogNotificationService';
import { sendOrderLifecyclePush } from '@/services/orderNotificationService';

// Admin Products Hook
interface UseAdminProductsReturn {
  products: Product[];
  isLoading: boolean;
  error: string | null;
  fetchProducts: () => Promise<void>;
  createProduct: (product: Partial<Product>) => Promise<{ error: string | null; data: Product | null }>;
  updateProduct: (id: string, updates: Partial<Product>) => Promise<{ error: string | null }>;
  deleteProduct: (id: string) => Promise<{ error: string | null }>;
  toggleActive: (id: string, isActive: boolean) => Promise<{ error: string | null }>;
}

export function useAdminProducts(): UseAdminProductsReturn {
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = useAuthStore((state) => state.isAdmin);

  const fetchProducts = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const { data, error } = await supabase
        .from('products')
        .select(`
    *,
    product_images (
      image_url,
      display_order
    )
  `)
        .order('created_at', { ascending: false });

      if (error) {
        setProducts(MOCK_PRODUCTS);
        return;
      }

      setProducts((data as Product[]) || []);
    } catch (err) {
      console.error('Error fetching admin products:', err);
      setProducts(MOCK_PRODUCTS);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) {
      return;
    }

    void (async () => {
      await fetchProducts();
    })();
  }, [isAdmin, fetchProducts]);

  const createProduct = async (productData: Partial<Product>) => {
    const name = productData.name?.trim();
    if (!name) {
      return { error: 'Product name is required', data: null };
    }

    const slug = productData.slug?.trim() || name
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-');
    if (!slug) {
      return { error: 'Product name must contain letters or numbers', data: null };
    }

    try {
      const { data, error: insertError } = await supabase
        .from('products')
        .insert({
          sku: productData.sku?.trim() || `SKU-${Date.now()}`,
          slug,
          name,
          description: productData.description,
          category: productData.category,
          price_php: productData.price_php,
          gold_purity: productData.gold_purity,
          weight_grams: productData.weight_grams,
          available_sizes: productData.available_sizes || [],
          stock_quantity: productData.stock_quantity || 0,
          is_featured: productData.is_featured || false,
          is_active: productData.is_active ?? true,
        })
        .select()
        .single();

      if (insertError) {
        return { error: insertError.message, data: null };
      }

      await dispatchCatalogNotificationSource('product', data.id);
      await fetchProducts();
      return { error: null, data: data as Product };
    } catch {
      return { error: 'An unexpected error occurred', data: null };
    }
  };


  const updateProduct = async (id: string, updates: Partial<Product>) => {
    try {
      const { error: updateError } = await supabase
        .from('products')
        .update(updates)
        .eq('id', id);

      if (updateError) {
        return { error: updateError.message };
      }

      await dispatchCatalogNotificationSource('product', id);
      await fetchProducts();
      return { error: null };
    } catch {
      return { error: 'An unexpected error occurred' };
    }
  };

  const deleteProduct = async (id: string) => {
    try {
      const { error: deleteError } = await supabase
        .from('products')
        .delete()
        .eq('id', id);

      if (deleteError) {
        return { error: deleteError.message };
      }

      await fetchProducts();
      return { error: null };
    } catch {
      return { error: 'An unexpected error occurred' };
    }
  };

  const toggleActive = async (id: string, isActive: boolean) => {
    return updateProduct(id, { is_active: isActive });
  };

  return {
    products,
    isLoading,
    error,
    fetchProducts,
    createProduct,
    updateProduct,
    deleteProduct,
    toggleActive,
  };
}

// Admin Orders Hook
interface UseAdminOrdersReturn {
  orders: AdminOrder[];
  isLoading: boolean;
  error: string | null;
  fetchOrders: () => Promise<void>;
  updateOrderStatus: (id: string, status: Order['order_status'], trackingNumber?: string) => Promise<{ error: string | null }>;
  updatePaymentStatus: (id: string, status: Order['payment_status']) => Promise<{ error: string | null }>;
  refundOrder: (id: string) => Promise<{ error: string | null }>;
}

export function useAdminOrders(): UseAdminOrdersReturn {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = useAuthStore((state) => state.isAdmin);

  const fetchOrders = useCallback(async () => {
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
        .order('created_at', { ascending: false });

      if (fetchError) {
        setOrders(MOCK_ADMIN_ORDERS);
        return;
      }

      setOrders((data as AdminOrder[]) || []);
    } catch (err) {
      console.error('Error fetching admin orders:', err);
      setOrders(MOCK_ADMIN_ORDERS);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) {
      return;
    }

    void (async () => {
      await fetchOrders();
    })();
  }, [isAdmin, fetchOrders]);

  const updateOrderStatus = async (
    id: string,
    status: Order['order_status'],
    trackingNumber?: string
  ) => {
    try {
      if (status === 'processing') {
        const { error: transitionError } = await supabase.rpc(
          'start_order_processing',
          { p_order_id: id },
        );
        if (transitionError) return { error: transitionError.message };
        await sendOrderLifecyclePush(id, 'fulfillment_started');
      } else if (status === 'shipped' || status === 'delivered') {
        const { error: transitionError } = await supabase.rpc(
          'advance_order_fulfillment',
          {
            p_order_id: id,
            p_next_status: status,
            p_tracking_number: status === 'shipped' ? trackingNumber ?? null : null,
            p_shipping_carrier: null,
          },
        );
        if (transitionError) return { error: transitionError.message };
        await sendOrderLifecyclePush(
          id,
          status === 'shipped' ? 'order_shipped' : 'order_delivered',
        );
      } else {
        const updates: Partial<Order> = { order_status: status };
        if (trackingNumber) updates.tracking_number = trackingNumber;

        const { error: updateError } = await supabase
          .from('orders')
          .update(updates)
          .eq('id', id);

        if (updateError) return { error: updateError.message };
      }

      await fetchOrders();
      return { error: null };
    } catch (err) {
      return { error: 'An unexpected error occurred', err };
    }
  };

  const updatePaymentStatus = async (id: string, status: Order['payment_status']) => {
    void id;
    return {
      error: `Direct payment status changes to "${status}" are disabled; use payment verification or refund workflows.`,
    };
  };


  const refundOrder = async (id: string) => {
    try {
      const { error: refundError } = await supabase.rpc('refund_order', {
        p_order_id: id,
      });

      if (refundError) {
        return { error: refundError.message };
      }

      await fetchOrders();
      return { error: null };
    } catch (err) {
      console.error('Error refunding order:', err);
      return { error: 'An unexpected error occurred' };
    }
  };

  return {
    orders,
    isLoading,
    error,
    fetchOrders,
    updateOrderStatus,
    updatePaymentStatus,
    refundOrder,
  };
}

// Admin Inquiries Hook
interface UseAdminInquiriesReturn {
  inquiries: Inquiry[];
  isLoading: boolean;
  error: string | null;
  fetchInquiries: () => Promise<void>;
  markAsRead: (id: string) => Promise<{ error: string | null }>;
  replyToInquiry: (id: string, reply: string) => Promise<{ error: string | null }>;
}

export function useAdminInquiries(): UseAdminInquiriesReturn {
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isAdmin = useAuthStore((state) => state.isAdmin);

  const fetchInquiries = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const { data, error: fetchError } = await supabase
        .from('inquiries')
        .select('*')
        .order('created_at', { ascending: false });

      if (fetchError) {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { MOCK_INQUIRIES } = require('@/mock');
        setInquiries(MOCK_INQUIRIES);
        return;
      }

      setInquiries((data as Inquiry[]) || []);
    } catch (err) {
      console.error('Error fetching admin inquiries:', err);
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { MOCK_INQUIRIES } = require('@/mock');
      setInquiries(MOCK_INQUIRIES);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAdmin) {
      return;
    }

    void (async () => {
      await fetchInquiries();
    })();
  }, [isAdmin, fetchInquiries]);

  const markAsRead = async (id: string) => {
    try {
      const { error: updateError } = await supabase
        .from('inquiries')
        .update({ status: 'read' })
        .eq('id', id);

      if (updateError) {
        return { error: updateError.message };
      }

      await fetchInquiries();
      return { error: null };
    } catch (err) {
      return { error: 'An unexpected error occurred', err };
    }
  };

  const replyToInquiry = async (id: string, reply: string) => {
    try {
      const { error: updateError } = await supabase
        .from('inquiries')
        .update({
          admin_reply: reply,
          replied_at: new Date().toISOString(),
          status: 'replied',
        })
        .eq('id', id);

      if (updateError) {
        return { error: updateError.message };
      }

      await fetchInquiries();
      return { error: null };
    } catch (err) {
      return { error: 'An unexpected error occurred', err };
    }
  };

  return {
    inquiries,
    isLoading,
    error,
    fetchInquiries,
    markAsRead,
    replyToInquiry,
  };
}
