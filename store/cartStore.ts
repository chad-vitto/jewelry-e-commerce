import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CartItem, Product } from '@/types';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

interface CartStore {
  items: CartItem[];
  addItem: (product: Product, quantity?: number, size?: string) => void;
  removeItem: (productId: string, size?: string) => void;
  updateQuantity: (
    productId: string,
    quantity: number,
    size?: string
  ) => void;
  clearCart: () => void;
  getItemCount: () => number;
  selectedPromotionId: string | null;
  setSelectedPromotionId: (promotionId: string | null) => void;
  getSubtotal: () => number;
}

const triggerHaptic = () => {
  if (Platform.OS !== 'web') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }
};

export const useCartStore = create<CartStore>()(
  persist(
    (set, get) => ({
      items: [],


      addItem: (product: Product, quantity = 1, size?: string) => {
        const stock = product.stock_quantity ?? 0;

        if (stock <= 0 || quantity <= 0) {
          return;
        }

        if (
          product.available_sizes?.length > 0 &&
          (!size || !product.available_sizes.includes(size))
        ) {
          return;
        }

        set((state) => {
          // Count all quantities for this product, regardless of size.
          const currentProductQuantity = state.items
            .filter((item) => item.product.id === product.id)
            .reduce((total, item) => total + item.quantity, 0);

          const remainingStock = stock - currentProductQuantity;

          if (remainingStock <= 0) {
            return state;
          }

          const safeQuantity = Math.min(
            Math.floor(quantity),
            remainingStock
          );

          if (safeQuantity <= 0) {
            return state;
          }

          const existingIndex = state.items.findIndex(
            (item) =>
              item.product.id === product.id &&
              item.size === size
          );

          triggerHaptic();

          if (existingIndex >= 0) {
            return {
              items: state.items.map((item, index) =>
                index === existingIndex
                  ? {
                    ...item,
                    quantity: item.quantity + safeQuantity,
                  }
                  : item
              ),
            };
          }

          return {
            items: [...state.items, { product, quantity: safeQuantity, size, }],
          };
        });
      },


      removeItem: (productId: string, size?: string) => {
        triggerHaptic();

        set((state) => ({
          items: state.items.filter((item) => !(item.product.id === productId && item.size === size)),
        }));
      },


      updateQuantity: (productId: string, quantity: number, size?: string) => {
        set((state) => {
          const item = state.items.find(
            (i) => i.product.id === productId && i.size === size
          );

          if (!item) {
            return state;
          }

          if (quantity <= 0) {
            return {
              items: state.items.filter(
                (i) => !(i.product.id === productId && i.size === size)
              ),
            };
          }

          const otherQuantity = state.items
            .filter((i) => i.product.id === productId && i.size !== size)
            .reduce((total, i) => total + i.quantity, 0);

          const availableStock = Math.max(
            0,
            (item.product.stock_quantity ?? 0) - otherQuantity
          );

          const safeQuantity = Math.min(
            Math.floor(quantity),
            availableStock
          );

          if (safeQuantity <= 0) {
            return {
              items: state.items.filter(
                (i) => !(i.product.id === productId && i.size === size)
              ),
            };
          }

          return {
            items: state.items.map((i) =>
              i.product.id === productId && i.size === size
                ? { ...i, quantity: safeQuantity }
                : i
            ),
          };
        });
      },

      clearCart: () => set({ items: [], selectedPromotionId: null, }),

      getItemCount: () => {
        return get().items.reduce((total, item) => total + item.quantity, 0);
      },
      selectedPromotionId: null,

      setSelectedPromotionId: (promotionId) =>
        set({ selectedPromotionId: promotionId }),

      getSubtotal: () => {
        return get().items.reduce(
          (total, item) => total + item.product.price_php * item.quantity,
          0
        );
      },
    }),
    {
      name: 'reloved-cart',
      storage: createJSONStorage(() => AsyncStorage),
    }
  )
);
