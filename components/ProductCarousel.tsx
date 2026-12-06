import { useCallback } from 'react';
import { View, Text, StyleSheet, FlatList } from 'react-native';
import { Product } from '@/types';
import { ProductCard } from './ProductCard';
import { useRouter } from 'expo-router';
import { useTheme } from '@/hooks/useTheme';
import type { AppColors } from '@/constants/themes';

const EMPTY_WISHLIST_IDS: string[] = [];


interface ProductCarouselProps {
  title: string;
  products: Product[];
  showSeeAll?: boolean;
  onSeeAll?: () => void;
  wishlistIds?: string[];
  onWishlistToggle?: (productId: string) => void;
  onAddToCart?: (product: Product, size?: string) => void;
}

export function ProductCarousel({
  title,
  products,
  showSeeAll = false,
  onSeeAll,
  wishlistIds = EMPTY_WISHLIST_IDS,
  onWishlistToggle,
  onAddToCart,
}: ProductCarouselProps) {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = createStyles(colors);

  const handleProductPress = useCallback((product: Product) => {
    router.push({
      pathname: "/products/[id]" as any,
      params: { id: product.id },
    });
  }, [router]);

  const renderProduct = useCallback(({ item }: { item: Product }) => (
    <ProductCard
      product={item}
      onPress={handleProductPress}
      isWishlisted={wishlistIds.includes(item.id)}
      onWishlistToggle={onWishlistToggle}
      onAddToCart={onAddToCart}
    />
  ), [handleProductPress, onWishlistToggle, onAddToCart, wishlistIds]);

  if (products.length === 0) return null;

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        {showSeeAll && (
          <Text style={styles.seeAll} onPress={onSeeAll}>
            See All
          </Text>
        )}
      </View>

      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        horizontal
        removeClippedSubviews
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={5}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        renderItem={renderProduct}
      />
    </View>
  );
}

interface ProductGridProps {
  title?: string;
  products: Product[];
  wishlistIds?: string[];
  onWishlistToggle?: (productId: string) => void;
  onAddToCart?: (product: Product, size?: string) => void;
  numColumns?: number;
}

export function ProductGrid({
  title,
  products,
  wishlistIds = [],
  onWishlistToggle,
  onAddToCart,
  numColumns = 2,
}: ProductGridProps) {
  const router = useRouter();
  const { colors } = useTheme();
  const styles = createStyles(colors);

  const handleProductPress = (product: Product) => {
    router.push({
      pathname: "/products/[id]" as any,
      params: { id: product.id },
    });
  };

  return (
    <View style={styles.gridContainer}>
      {title && <Text style={styles.title}>{title}</Text>}
      <View style={styles.grid}>
        {products.map((product) => (
          <ProductCard
            key={product.id}
            product={product}
            onPress={() => handleProductPress(product)}
            isWishlisted={wishlistIds.includes(product.id)}
            onWishlistToggle={() => onWishlistToggle?.(product.id)}
            onAddToCart={onAddToCart}
          />
        ))}
      </View>
    </View>
  );
}

const createStyles = (colors: AppColors) => StyleSheet.create({
  container: {
    marginBottom: 20,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 20,
  },
  title: {
    fontFamily: 'CormorantGaramond_700Bold',
    fontSize: 24,
    color: colors.text.primary,
    letterSpacing: 0.5,
  },
  seeAll: {
    fontFamily: 'Inter_500Medium',
    fontSize: 14,
    color: colors.gold.DEFAULT,
  },
  listContent: {
    paddingHorizontal: 16,
    gap: 12,
  },
  gridContainer: {
    marginBottom: 24,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    gap: 16,
  },
});
