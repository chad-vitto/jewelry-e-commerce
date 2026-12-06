import React, { useState } from 'react';
import { formatCurrency, Shadows } from '@/constants';
import { Dimensions, Platform, Pressable, StyleSheet, Text, View, Alert, Modal } from 'react-native';
import { useCartStore } from '@/store';
import { Heart, ShoppingCart, Plus } from 'lucide-react-native';
import { Image } from 'expo-image';
import { Product } from '@/types';
import { useRouter } from 'expo-router';
import { useTheme } from '@/hooks/useTheme';

import type { AppColors } from '@/constants/themes';

const { width } = Dimensions.get('window');
const CARD_WIDTH = (width - 48) / 2;

interface ProductCardProps {
  product: Product;
  onPress?: (product: Product) => void;
  isWishlisted?: boolean;
  onWishlistToggle?: (productId: string) => void;
  onAddToCart?: (product: Product, size?: string) => void;
}

function ProductCardComponent({
  product,
  onPress,
  isWishlisted = false,
  onWishlistToggle,
  onAddToCart,
}: ProductCardProps) {

  const router = useRouter();
  const { addItem: addToCart } = useCartStore();

  const { colors } = useTheme();
  const isLightMode = colors.primary.toLowerCase() === '#faf9f6';
  const styles = createStyles(colors, isLightMode);

  const handlePress = () => {
    if (onPress) {
      onPress(product);
    } else {
      router.push({
        pathname: "/products/[id]" as any,
        params: { id: product.id },
      });
    }
  };

  const [showSizeSelector, setShowSizeSelector] = useState(false);
  const [selectedSize, setSelectedSize] = useState<string>();

  const addSelectedProduct = (size?: string) => {
    if (onAddToCart) {
      onAddToCart(product, size);
    } else {
      addToCart(product, 1, size);
    }

    setShowSizeSelector(false);
    setSelectedSize(undefined);
  };

  const handleAddToCart = () => {
    if (product.stock_quantity <= 0) {
      Alert.alert('Out of Stock', 'This item is currently unavailable.');
      return;
    }

    if (product.available_sizes?.length > 0) {
      setShowSizeSelector(true);
      return;
    }

    addSelectedProduct();
  };

  const imageUrl =
    product.product_images?.[0]?.image_url ||
    'https://images.pexels.com/photos/269228/pexels-photo-269228.jpeg';

  return (
    <View style={styles.cardShadow}>
      <Pressable
        style={styles.container}
        onPress={handlePress}
        accessibilityLabel={`${product.name}, ${formatCurrency(product.price_php)}`}
      >
        <View style={styles.imageContainer}>
          <Image source={imageUrl} style={styles.image} contentFit="cover" />
          <Pressable
            style={styles.wishlistButton}
            onPress={() => onWishlistToggle?.(product.id)}
            accessibilityLabel={
              isWishlisted ? 'Remove from wishlist' : 'Add to wishlist'
            }
          >
            <Heart
              size={20}
              color={isWishlisted ? colors.gold.DEFAULT : colors.text.muted}
              fill={isWishlisted ? colors.gold.DEFAULT : 'transparent'}
            />
          </Pressable>

          {product.is_featured && (
            <View style={styles.featuredBadge}>
              <Text style={styles.featuredText}>Featured</Text>
            </View>
          )}
        </View>

        <View style={styles.content}>
          <Text style={styles.name} numberOfLines={1}>
            {product.name}
          </Text>
          <Text style={styles.productSpecs}>
            <Text style={styles.karatText}>{product.gold_purity}</Text>
            {product.weight_grams ? (
              <Text> • {product.weight_grams}g</Text>
            ) : null}
          </Text>
          <View style={styles.priceRow}>
            <Text style={styles.price}>{formatCurrency(product.price_php)}</Text>

            <Pressable
              style={styles.addToCartButton}
              onPress={handleAddToCart}
              disabled={product.stock_quantity <= 0}
              accessibilityRole="button"
              accessibilityLabel={`Add ${product.name} to cart`}
              hitSlop={6}
            >
              <View style={styles.cartIcon}>
                <ShoppingCart
                  size={20}
                  color={colors.gold.DEFAULT}
                  strokeWidth={2}
                />
                <Plus
                  size={10}
                  color={colors.gold.DEFAULT}
                  strokeWidth={3}
                  style={styles.cartPlus}
                />
              </View>
            </Pressable>
          </View>
        </View>
      </Pressable>
      <Modal
        visible={showSizeSelector}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setShowSizeSelector(false);
          setSelectedSize(undefined);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.sizeModal}>
            <Text style={styles.modalTitle}>Select Size</Text>
            <Text style={styles.modalSubtitle}>
              Choose your preferred size before adding to cart.
            </Text>

            <View style={styles.sizeOptions}>
              {product.available_sizes.map((size) => (
                <Pressable
                  key={size}
                  onPress={() => setSelectedSize(size)}
                  style={[
                    styles.sizeOption,
                    selectedSize === size && styles.sizeOptionSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.sizeOptionText,
                      selectedSize === size && styles.sizeOptionTextSelected,
                    ]}
                  >
                    {size}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              disabled={!selectedSize}
              onPress={() => addSelectedProduct(selectedSize)}
              style={[
                styles.confirmSizeButton,
                !selectedSize && styles.confirmSizeButtonDisabled,
              ]}
            >
              <Text style={styles.confirmSizeText}>Add to Cart</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setShowSizeSelector(false);
                setSelectedSize(undefined);
              }}
              style={styles.cancelSizeButton}
            >
              <Text style={styles.cancelSizeText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

export const ProductCard = React.memo(ProductCardComponent);

const createStyles = (colors: AppColors, isLightMode: boolean) =>
  StyleSheet.create({
    cardShadow: {
      width: CARD_WIDTH,
      marginBottom: 16,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: isLightMode ? '#EDE2D0' : '#3A3328',
      borderRadius: 16,
      ...(isLightMode
        ? Platform.select({
          ios: {
            shadowColor: '#3D3520',
            shadowOffset: { width: 0, height: 3 },
            shadowOpacity: 0.10,
            shadowRadius: 7,
          },
          android: {
            elevation: 3,
          },
          default: {},
        })
        : Platform.select({
          ios: {
            shadowColor: '#000000',
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.45,
            shadowRadius: 10,
          },
          android: {
            elevation: 7,
          },
          default: {},
        })),
    },

    container: {
      width: '100%',
      backgroundColor: isLightMode ? colors.surface : '#1C1A18',
      borderRadius: 16,
      overflow: 'hidden',
    },
    imageContainer: {
      width: '100%',
      aspectRatio: 1,
      position: 'relative',
    },
    image: {
      width: '100%',
      height: '100%',
      backgroundColor: colors.surfaceLight,
    },

    wishlistButton: {
      position: 'absolute',
      top: 14,
      right: 14,
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: isLightMode
        ? 'rgba(35, 30, 24, 0.30)'
        : 'rgba(28, 26, 24, 0.30)',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: isLightMode
        ? 'rgba(255, 255, 255, 0.22)'
        : 'rgba(201, 168, 76, 0.12)',
      alignItems: 'center',
      justifyContent: 'center',
    },

    featuredBadge: {
      position: 'absolute',
      bottom: 12,
      left: 12,
      paddingHorizontal: 10,
      paddingVertical: 4,
      backgroundColor: colors.gold.DEFAULT,
      borderRadius: 12,
      borderWidth: isLightMode ? StyleSheet.hairlineWidth : 0,
      borderColor: isLightMode ? 'rgba(255, 255, 255, 0.45)' : 'transparent',
      ...(isLightMode
        ? Platform.select({
          ios: {
            shadowColor: '#80651F',
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.12,
            shadowRadius: 3,
          },
          android: { elevation: 2 },
          default: {},
        })
        : {}),
    },
    featuredText: {
      fontFamily: 'Inter_600SemiBold',
      fontSize: 10,
      color: colors.primary,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
      ...Shadows.lg,
    },
    content: {
      paddingHorizontal: 12,
      paddingTop: 10,
      paddingBottom: 8,
    },
    name: {
      fontFamily: 'CormorantGaramond_600SemiBold',
      fontSize: 16,
      color: colors.text.primary,
      marginBottom: 4,
    },
    price: {
      transform: [{ translateY: -4 }],
      fontFamily: 'Inter_700Bold',
      fontSize: 16,
      color: colors.text.primary,
    },
    productSpecs: {
      marginBottom: 2,
      fontFamily: 'Inter_500Medium',
      fontSize: 12,
      color: colors.text.secondary,
    },
    karatText: {
      color: colors.gold.DEFAULT,
      fontFamily: 'Inter_600SemiBold',
    },
    priceRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },

    addToCartButton: {
      width: 38,
      height: 38,
      borderRadius: 12,
      alignItems: 'center',
      justifyContent: 'center',
      transform: [{ translateY: -10 }],
      backgroundColor: isLightMode
        ? 'rgba(201, 168, 76, 0.10)'
        : 'rgba(201, 168, 76, 0.12)',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: isLightMode
        ? 'rgba(160, 125, 45, 0.35)'
        : 'rgba(201, 168, 76, 0.35)',
    },
    cartIcon: {
      position: 'relative',
      alignItems: 'center',
      justifyContent: 'center',
    },
    cartPlus: {
      position: 'absolute',
      top: -4,
      right: -5,
      backgroundColor: isLightMode ? colors.surface : '#1C1A18',
    },

    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.65)',
      justifyContent: 'center',
      alignItems: 'center',
      padding: 20,
    },

    sizeModal: {
      width: '100%',
      backgroundColor: colors.surface,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: colors.gold.DEFAULT,
    },

    modalTitle: {
      fontFamily: 'CormorantGaramond_700Bold',
      fontSize: 21,
      color: colors.text.primary,
      marginBottom: 2,
    },

    modalSubtitle: {
      fontFamily: 'Inter_400Regular',
      fontSize: 12,
      color: colors.text.secondary,
      marginBottom: 14,
    },

    sizeOptions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: 14,
    },

    sizeOption: {
      width: 42,
      height: 42,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border.DEFAULT,
      alignItems: 'center',
      justifyContent: 'center',
    },

    sizeOptionSelected: {
      backgroundColor: colors.gold.DEFAULT,
      borderColor: colors.gold.DEFAULT,
    },

    sizeOptionText: {
      color: colors.text.primary,
      fontFamily: 'Inter_500Medium',
      fontSize: 13,
    },

    sizeOptionTextSelected: {
      color: colors.primary,
      fontFamily: 'Inter_700Bold',
    },

    confirmSizeButton: {
      height: 44,
      backgroundColor: colors.gold.DEFAULT,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
    },

    confirmSizeButtonDisabled: {
      opacity: 0.4,
    },

    confirmSizeText: {
      color: colors.primary,
      fontFamily: 'Inter_700Bold',
      fontSize: 13,
    },

    cancelSizeButton: {
      paddingVertical: 8,
      alignItems: 'center',
    },

    cancelSizeText: {
      color: colors.text.secondary,
      fontFamily: 'Inter_500Medium',
      fontSize: 12,
    },
  });
