import React, { useRef } from 'react';
import { ColorValue, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs } from 'expo-router';
import { useCartStore, useFlyToCartStore, useWishlistStore } from '@/store';
import { Home, ShoppingBag, Heart, User, ShoppingCart, } from 'lucide-react-native';
import { useTheme } from '@/hooks/useTheme';
import type { AppColors } from '@/constants/themes';

export default function TabLayout() {
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors);

  const itemCount = useCartStore((state) =>
    state.items.reduce((total, item) => total + item.quantity, 0),
  );

  const wishlistCount = useWishlistStore((state) => state.productIds.length,);

  const ICON_SIZE = 26;

  return (
    <>
      <Tabs
        screenOptions={{
          headerShown: false,

          tabBarItemStyle: {
            height: '100%',
            justifyContent: 'center',
            alignItems: 'center',
          },

          tabBarButton: (props) => (
            <Pressable
              onPress={props.onPress}
              onLongPress={props.onLongPress}
              accessibilityRole="button"
              accessibilityLabel={props.accessibilityLabel}
              accessibilityState={props.accessibilityState}
              testID={props.testID}
              style={props.style}
              android_ripple={{ color: 'transparent' }}
            >
              {props.children}
            </Pressable>
          ),

          tabBarStyle: {
            position: 'absolute',
            marginHorizontal: 21,
            bottom: 16,
            height: Platform.OS === 'ios' ? 68 : 65,
            backgroundColor: colors.surface,
            borderRadius: 30,
            borderTopWidth: 0,

            ...(isDark
              ? {
                elevation: 12,
                shadowColor: '#000',
                shadowOffset: { width: 0, height: 4 },
                shadowOpacity: 0.25,
                shadowRadius: 12,
              }
              : Platform.select({
                ios: {
                  shadowColor: '#80651F',
                  shadowOffset: { width: 0, height: 6 },
                  shadowOpacity: 0.12,
                  shadowRadius: 14,
                },
                android: {
                  elevation: 8,
                },
                default: {},
              })),

            borderWidth: isDark ? 0 : StyleSheet.hairlineWidth,
            borderColor: isDark ? 'transparent' : '#EDE2D0',
          },

          tabBarActiveTintColor: colors.gold.DEFAULT,
          tabBarInactiveTintColor: colors.text.muted,
          tabBarShowLabel: false,
        }}

      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Home',
            tabBarIcon: ({ focused, color }) => (
              <TabIconWrapper focused={focused}>
                <Home
                  size={ICON_SIZE}
                  color={color}
                />
              </TabIconWrapper>
            ),
          }}
        />

        <Tabs.Screen
          name="shop"
          options={{
            title: 'Shop',
            tabBarIcon: ({ focused, color }) => (
              <TabIconWrapper focused={focused}>
                <ShoppingBag
                  size={ICON_SIZE}
                  color={color}
                />
              </TabIconWrapper>
            ),
          }}
        />

        <Tabs.Screen
          name="wishlist"
          options={{
            title: 'Wishlist',
            tabBarIcon: ({ focused, color }) => (
              <TabIconWrapper focused={focused}>
                <View>
                  <Heart
                    size={ICON_SIZE}
                    color={color}
                  />

                  {wishlistCount > 0 && (
                    <View style={styles.cartBadge}>
                      <Text style={styles.cartBadgeText}>
                        {wishlistCount > 99 ? '99+' : wishlistCount}
                      </Text>
                    </View>
                  )}
                </View>
              </TabIconWrapper>
            ),
          }}
        />

        <Tabs.Screen
          name="cart"
          options={{
            title: 'Cart',
            tabBarStyle: {
              display: 'none',
            },
            tabBarIcon: ({ focused, color }) => (
              <TabIconWrapper focused={focused}>
                <CartIcon
                  size={ICON_SIZE}
                  color={color}
                  count={itemCount}
                />
              </TabIconWrapper>
            ),
          }}
        />

        <Tabs.Screen
          name="profile"
          options={{
            title: 'Profile',
            tabBarIcon: ({ focused, color }) => (
              <TabIconWrapper focused={focused}>
                <User
                  size={ICON_SIZE}
                  color={color} />
              </TabIconWrapper>
            ),
          }}
        />
      </Tabs>
    </>
  );
}

function TabIconWrapper({
  focused,
  children,
}: {
  focused: boolean;
  children: React.ReactNode;
}) {
  const { colors, isDark } = useTheme();
  const styles = createStyles(colors);

  return (
    <View
      style={[
        styles.iconContainer,
        focused && !isDark && styles.activePill,
      ]}
    >
      {children}
    </View>
  );
}

function CartIcon({
  size,
  color,
  count,
}: {
  size: number;
  color: ColorValue;
  count: number;
}) {
  const { colors } = useTheme();
  const styles = createStyles(colors);

  const cartRef = useRef<View>(null);
  const setCartPosition = useFlyToCartStore((state) => state.setCartPosition);


  return (
    <View
      ref={cartRef}
      onLayout={() => {
        requestAnimationFrame(() => {
          cartRef.current?.measureInWindow((x, y, width, height) => {
            const position = {
              x: x + width / 2,
              y: y + height / 2,
            };

            // Ignore invalid measurements while the tab bar is hidden/not laid out
            if (
              width <= 0 ||
              height <= 0 ||
              (position.x === 0 && position.y === 0)
            ) {
              return;
            }

            setCartPosition(position);
          });
        });
      }}
    >
      <ShoppingCart size={size} color={color} />

      {count > 0 && (
        <View style={styles.cartBadge}>
          <Text style={styles.cartBadgeText}>{count > 99 ? '99+' : count}</Text>
        </View>
      )}
    </View>
  );
}

const createStyles = (colors: AppColors) => StyleSheet.create({
  iconContainer: {
    width: 68,
    height: 48,

    justifyContent: 'center',
    alignItems: 'center',

    transform: [{ translateY: 14 }],

    borderRadius: 56,
  },

  activePill: {
    position: 'absolute',
    width: 68,
    height: 56,
    borderRadius: 29,
    backgroundColor: '#F9F2E4',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E5D3AC',
    //bottom: 0, // pushes the active icon up
  },

  cartBadge: {
    position: 'absolute',
    right: -10,
    top: -6,

    backgroundColor: colors.gold.DEFAULT,

    minWidth: 18,
    height: 18,

    borderRadius: 9,

    justifyContent: 'center',
    alignItems: 'center',

    paddingHorizontal: 4,
  },

  cartBadgeText: {
    color: '#000',
    fontSize: 10,
    fontFamily: 'Inter_700Bold',
  },
});
