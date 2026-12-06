import { CartSnackbar } from '@/components/feedback/CartSnackbar';
import { formatCurrency } from '@/constants';
import { GoldButton } from '@/components/GoldGradient';
import { Image } from 'expo-image';
import { useCartStore, useFlyToCartStore, useWishlistStore } from '@/store';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useProduct, useProducts } from '@/hooks';
import { useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/useTheme';
import type { AppColors } from '@/constants/themes';
import { View, Text, StyleSheet, ScrollView, Pressable, Dimensions, FlatList, Alert, NativeScrollEvent, NativeSyntheticEvent, } from 'react-native';
import { SectionSkeleton, StockBadge, ProductCarousel } from '@/components';
import { Heart, ShoppingCart, Scale, MessageCircle, Tag, Package2, Gem } from 'lucide-react-native';
import ProductImagePreview from '@/components/ProductImagePreview';
import BackButton from '@/components/navigation/BackButton';

const { width, height } = Dimensions.get('window');
const IMAGE_HEIGHT = height * 0.5;

export default function ProductDetailScreen() {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { product, isLoading } = useProduct(id as string);
  const { productIds: wishlistIds, toggleItem: toggleWishlist } = useWishlistStore();
  const { items, addItem: addToCart } = useCartStore();
  const cartItemsCount = items.reduce((total, item) => total + item.quantity, 0);
  const { products: relatedProducts } = useProducts();

  const imageContainerRef = useRef<View>(null);
  const [currentImageIndex, setCurrentImageIndex] = useState(0);
  const [isImagePreviewVisible, setIsImagePreviewVisible] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [selectedSize, setSelectedSize] = useState<string>();
  const [showSnackbar, setShowSnackbar] = useState(false);
  const showAnimation = useFlyToCartStore(state => state.showAnimation);

  const isWishlisted = product ? wishlistIds.includes(product.id) : false;

  const relatedItems = relatedProducts
    .filter((p) => p.category === product?.category && p.id !== product?.id)
    .slice(0, 6);

  const handleImageScroll = (
    event: NativeSyntheticEvent<NativeScrollEvent>,
  ) => {
    const contentOffset = event.nativeEvent.contentOffset.x;
    const index = Math.round(contentOffset / width);
    setCurrentImageIndex(index);
  };

  const validatePurchase = () => {
    if (!product) return false;

    if (product.available_sizes.length > 0 && !selectedSize) {
      Alert.alert('Select Size', 'Please select a size before proceeding.');

      return false;
    }

    return true;
  };

  const handleAddToCart = () => {
    if (!validatePurchase() || !product) return;

    const existingItem = items.find(
      (item) => item.product.id === product.id && item.size === selectedSize,
    );

    const currentQty = existingItem?.quantity ?? 0;

    if (currentQty >= product.stock_quantity) {
      Alert.alert(
        'Stock Limit Reached',
        `Only ${product.stock_quantity} item(s) available in stock.`,
      );
      return;
    }


    requestAnimationFrame(() => {
      imageContainerRef.current?.measureInWindow((x, y, width, height) => {
        addToCart(product, 1, selectedSize);

        showAnimation(
          images[currentImageIndex],
          {
            x: x + width / 2,
            y: y + height / 2,
          },
          () => {
            setShowSnackbar(true);
          }
        );
      });
    });

  }

  const handleBuyNow = () => {
    if (!validatePurchase() || !product) return;

    addToCart(product, 1, selectedSize);
    router.push('/checkout');
  };

  const handleWishlistToggle = () => {
    if (product) {
      toggleWishlist(product.id);
    }
  };

  const handleInquire = () => {
    // Open inquiry modal (to be implemented)
  };

  if (isLoading) {
    return (
      <View style={styles.container}>
        <SectionSkeleton />
      </View>
    );
  }

  if (!product) {
    return (
      <View style={styles.container}>
        <Text style={styles.errorText}>Product not found</Text>
      </View>
    );
  }

  const images = product.product_images?.length
    ? product.product_images
      .sort(
        (a: { display_order: number }, b: { display_order: number }) =>
          a.display_order - b.display_order,
      )
      .map((img: { image_url: string }) => img.image_url)
    : ['https://images.pexels.com/photos/269228/pexels-photo-269228.jpeg'];

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <BackButton
          onPress={() => router.back()}
          accessibilityLabel="Go back"
        />
        <View style={styles.headerActions}>

          <Pressable style={styles.headerButton} onPress={handleWishlistToggle}>
            <Heart
              size={24}
              color={isWishlisted ? colors.gold.DEFAULT : colors.text.secondary}
              fill={isWishlisted ? colors.gold.DEFAULT : 'transparent'}
            />
          </Pressable>

          <Pressable
            style={styles.headerButton}
            onPress={() => router.push('/cart')}
            accessibilityRole="button"
            accessibilityLabel={`Go to cart, ${cartItemsCount} items`}
          >
            <ShoppingCart size={24} color={colors.text.secondary} />

            {cartItemsCount > 0 && (
              <View style={styles.cartBadge}>
                <Text style={styles.cartBadgeText}>{cartItemsCount > 99 ? '99+' : cartItemsCount}</Text>
              </View>
            )}
          </Pressable>
        </View>
      </View>

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Image Gallery */}
        <View style={styles.imageContainer}>
          <FlatList
            data={images}
            keyExtractor={(_, index) => index.toString()}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onScroll={handleImageScroll}
            renderItem={({ item, index }) => (
              <Pressable
                ref={index === currentImageIndex ? imageContainerRef : null}
                collapsable={false}
                onPress={() => {
                  setCurrentImageIndex(index);
                  setIsImagePreviewVisible(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={`View product image ${index + 1} of ${images.length}`}
              >
                <Image
                  source={{ uri: item }}
                  style={styles.productImage}
                  contentFit="cover"
                  transition={300}
                />
              </Pressable>
            )}
          />

          <View style={styles.paginationContainer}>
            {images.map((_: string, index: number) => (
              <View
                key={index}
                style={[
                  styles.paginationDot,
                  index === currentImageIndex && styles.paginationDotActive,
                ]}
              />
            ))}
          </View>
        </View>

        {/* Product Info */}
        <View style={styles.content}>
          <View style={styles.categoryRow}>
            <StockBadge quantity={product.stock_quantity} />
          </View>

          <Text style={styles.productName}>{product.name}</Text>
          <Text style={styles.price}>{formatCurrency(product.price_php)}</Text>

          {/* Specifications */}
          <View style={styles.specsSection}>
            <Text style={styles.specsTitle}>At a Glance</Text>

            <View style={styles.specsGrid}>

              {/* Weight */}
              <View style={styles.specCard}>
                <Scale
                  size={32}
                  color={colors.gold.DEFAULT}
                  strokeWidth={1.7}
                />
                <View style={styles.specCardInfo}>
                  <Text style={styles.specLabel}>Weight</Text>
                  <Text style={styles.specValue}>
                    {product.weight_grams} g
                  </Text>
                </View>
              </View>

              {/* Gold Purity */}
              <View style={styles.specCard}>
                <Gem
                  size={32}
                  color={colors.gold.DEFAULT}
                  strokeWidth={1.7}
                />
                <View style={styles.specCardInfo}>
                  <Text style={styles.specLabel}>Gold Purity</Text>
                  <Text style={styles.specValue}>
                    {product.gold_purity}
                  </Text>
                </View>
              </View>

              {/* Category */}
              <View style={styles.specCard}>
                <Tag
                  size={32}
                  color={colors.gold.DEFAULT}
                  strokeWidth={1.7}
                />
                <View style={styles.specCardInfo}>
                  <Text style={styles.specLabel}>Category</Text>
                  <Text style={styles.specValue} numberOfLines={1}>
                    {product.category.replace(/_/g, ' ')}
                  </Text>
                </View>
              </View>

              {/* Stock */}
              <View style={styles.specCard}>
                <Package2
                  size={32}
                  color={colors.gold.DEFAULT}
                  strokeWidth={1.7}
                />
                <View style={styles.specCardInfo}>
                  <Text style={styles.specLabel}>Stock</Text>
                  <Text
                    style={[
                      styles.specValue,
                      product.stock_quantity > 0 &&
                      product.stock_quantity <= 5 &&
                      styles.specValueLowStock,
                      product.stock_quantity === 0 &&
                      styles.specValueOutOfStock,
                    ]}
                    numberOfLines={1}
                  >
                    {product.stock_quantity === 0
                      ? 'Out of stock'
                      : product.stock_quantity <= 5
                        ? `${product.stock_quantity} left`
                        : 'In stock'}
                  </Text>
                </View>
              </View>

            </View>
          </View>


          {/* Available Sizes */}
          {product.available_sizes.length > 0 && (
            <View style={styles.sizesContainer}>
              <Text style={styles.sizesTitle}>Available Sizes</Text>
              <View style={styles.sizesRow}>
                {product.available_sizes.map((size: string) => (
                  <Pressable
                    key={size}
                    style={[
                      styles.sizeChip,
                      selectedSize === size && styles.sizeChipSelected,
                    ]}
                    onPress={() => setSelectedSize(size)}
                  >
                    <Text
                      style={[
                        styles.sizeText,
                        selectedSize === size && styles.sizeTextSelected,
                      ]}
                    >
                      {size}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          {/* Description */}
          <View style={styles.descriptionContainer}>
            <Text style={styles.descriptionTitle}>Description</Text>
            <Text
              style={styles.description}
              numberOfLines={isExpanded ? undefined : 4}
            >
              {product.description}
            </Text>
            {product.description.length > 150 && (
              <Pressable onPress={() => setIsExpanded(!isExpanded)}>
                <Text style={styles.expandText}>
                  {isExpanded ? 'Show Less' : 'Read More'}
                </Text>
              </Pressable>
            )}
          </View>

          {/* Action Buttons */}
          <View style={styles.actionsContainer}>
            <GoldButton
              title="Add to Cart"
              onPress={handleAddToCart}
              variant="gradient"
              size="lg"
              disabled={product.stock_quantity === 0}
            />
            <View style={styles.buttonSpacer} />
            <GoldButton
              title="Buy Now"
              onPress={handleBuyNow}
              variant="outline"
              size="lg"
              disabled={product.stock_quantity === 0}
            />
            <View style={styles.buttonSpacer} />
            <Pressable style={styles.inquireButton} onPress={handleInquire}>
              <MessageCircle size={18} color={colors.gold.DEFAULT} />
              <Text style={styles.inquireText}>Inquire About This Piece</Text>
            </Pressable>
          </View>

          {/* Related Products */}
          {relatedItems.length > 0 && (
            <View style={styles.relatedContainer}>
              <ProductCarousel
                title="You May Also Like"
                products={relatedItems}
                wishlistIds={wishlistIds}
                onWishlistToggle={toggleWishlist}
              />
            </View>
          )}
        </View>
        <ProductImagePreview
          images={images}
          imageIndex={currentImageIndex}
          visible={isImagePreviewVisible}
          onClose={() => setIsImagePreviewVisible(false)}
        />
      </ScrollView>

      {/* Floating Snackbar */}
      <CartSnackbar
        visible={showSnackbar}
        productName={product.name}
        imageUri={images[currentImageIndex] ?? images[0]}
        onDismiss={() => setShowSnackbar(false)}
        onViewCart={() => {
          setShowSnackbar(false);
          router.push('/cart');
        }}
      />
    </View>
  );
}


const createStyles = (colors: AppColors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.primary,
  },
  header: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 50,
    paddingBottom: 16,
    zIndex: 10,
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(20, 18, 16, 0.92)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(201, 168, 76, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  cartBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.gold.DEFAULT,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    zIndex: 1,
  },
  cartBadgeText: {
    color: '#000',
    fontSize: 10,
    fontFamily: 'Inter_700Bold',
  },
  scrollView: {
    flex: 1,
  },
  imageContainer: {
    height: IMAGE_HEIGHT,
  },
  paginationContainer: {
    position: 'absolute',
    bottom: 16,
    left: 0,
    right: 0,

    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',

    gap: 8,

    zIndex: 5,
  },
  productImage: {
    width: width,
    height: IMAGE_HEIGHT,
  },
  paginationDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(201, 168, 76, 0.4)',
  },
  paginationDotActive: {
    backgroundColor: colors.gold.DEFAULT,
    width: 24,
  },
  content: {
    padding: 20,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: colors.primary.toLowerCase() === '#0a0a0a'
      ? '#141311'
      : colors.primary,
    marginTop: -24,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.primary.toLowerCase() === '#0a0a0a'
      ? '#302B25'
      : 'transparent',
  },
  categoryRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  productName: {
    fontFamily: 'CormorantGaramond_700Bold',
    fontSize: 28,
    color: colors.text.primary,
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  price: {
    fontFamily: 'Inter_700Bold',
    fontSize: 32,
    color: colors.gold.DEFAULT,
    marginBottom: 20,
  },

  specsSection: {
    marginBottom: 24,
  },
  specsTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 17,
    color: colors.text.primary,
    marginBottom: 12,
  },
  specsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  specCard: {
    width: '48%',
    flexGrow: 1,
    flexBasis: '45%',
    minWidth: 0,
    minHeight: 86,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor:
      colors.primary.toLowerCase() === '#0a0a0a'
        ? '#191816'
        : colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor:
      colors.primary.toLowerCase() === '#0a0a0a'
        ? 'rgba(201, 168, 76, 0.42)'
        : '#E5D3AC',
    shadowColor: '#C9A84C',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity:
      colors.primary.toLowerCase() === '#0a0a0a' ? 0.22 : 0.08,
    shadowRadius: 7,
    elevation: 2,
  },
  specCardInfo: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  specLabel: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    color: colors.text.secondary,
  },
  specValue: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 21,
    color: colors.text.primary,
  },
  specValueLowStock: {
    color: colors.gold.DEFAULT,
  },
  specValueOutOfStock: {
    color: colors.status.error,
  },

  specCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  specBadgeValue: {
    alignItems: 'flex-start',
  },

  sizesContainer: {
    marginBottom: 20,
  },
  sizesTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    color: colors.text.secondary,
    marginBottom: 10,
  },
  sizesRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  sizeChip: {
    minWidth: 44,
    minHeight: 40,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.primary.toLowerCase() === '#0a0a0a'
      ? '#1C1A18'
      : colors.surface,
    borderWidth: 1,
    borderColor: colors.primary.toLowerCase() === '#0a0a0a'
      ? '#3A3328'
      : colors.border.DEFAULT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
    color: colors.text.secondary,
  },
  sizeChipSelected: {
    backgroundColor: colors.gold.DEFAULT,
    borderColor: colors.gold.DEFAULT,
  },
  sizeTextSelected: {
    color: colors.primary,
    fontFamily: 'Inter_600SemiBold',
  },

  descriptionContainer: {
    marginBottom: 24,
  },
  descriptionTitle: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    color: colors.text.primary,
    marginBottom: 12,
  },
  description: {
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    color: colors.text.secondary,
    lineHeight: 24,
  },
  expandText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
    color: colors.gold.DEFAULT,
    marginTop: 8,
  },
  actionsContainer: {
    marginBottom: 32,
  },
  inquireButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    gap: 8,
  },
  inquireText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 15,
    color: colors.gold.DEFAULT,
  },
  relatedContainer: {
    marginBottom: 40,
  },
  errorText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 16,
    color: colors.text.secondary,
    textAlign: 'center',
    marginTop: 100,
  },
  buttonSpacer: {
    height: 12,
  },
});
