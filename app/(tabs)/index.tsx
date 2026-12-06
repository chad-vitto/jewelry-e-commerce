import TrustBanner from '@/components/TrustBanner';
import { ArrowRight, Bell, Menu, UserRound } from 'lucide-react-native';
import { CATEGORIES, formatCurrency, Shadows } from '@/constants';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { ProductCarousel, ProductGrid, SectionSkeleton } from '@/components';
import { ProductCategory, Product } from '@/types';
import { useCallback, useState } from 'react';
import { useAuth, useFeaturedProducts, useNotificationInbox, useProducts } from '@/hooks';
import { useRouter } from 'expo-router';
import { useTheme } from '@/hooks/useTheme';
import { useWishlistStore, useCartStore } from '@/store';
import { View, Text, StyleSheet, ScrollView, Pressable, Dimensions, RefreshControl, Platform } from 'react-native';
import type { AppColors } from '@/constants/themes';
import { usePromotions } from '@/hooks/usePromotions';
import PromotionBanner from '@/components/PromotionBanner';
import { CartSnackbar } from '@/components/feedback/CartSnackbar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const { height } = Dimensions.get('window');
const HERO_HEIGHT = height * 0.5;

export default function HomeScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { unreadCount } = useNotificationInbox(Boolean(user?.id));
  const insets = useSafeAreaInsets();

  const currentHour = new Date().getHours();

  const greeting =
    currentHour < 12
      ? 'Good Morning,'
      : currentHour < 18
        ? 'Good Afternoon,'
        : 'Good Evening,';

  const { colors, isDark } = useTheme();
  const styles = createStyles(colors, isDark);

  const {
    products: featuredProducts,
    isLoading: featuredLoading,
    refetch: refetchFeatured,
  } = useFeaturedProducts();

  const {
    products: allProducts,
    isLoading: productsLoading,
    refetch: refetchProducts,
  } = useProducts();

  const {
    promotions,
    isLoading: promotionsLoading,
    fetchPromotions: refetchPromotions,
  } = usePromotions();

  const { productIds: wishlistIds, toggleItem: toggleWishlist } =
    useWishlistStore();

  const [refreshing, setRefreshing] = useState(false);
  const { items, addItem: addToCart } = useCartStore();

  const [snackbarProduct, setSnackbarProduct] = useState<Product | null>(null);

  const [showSnackbar, setShowSnackbar] = useState(false);

  const newArrivals = [...allProducts]
    .sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    )
    .slice(0, 6);

  const bestSellers = allProducts.filter((p) => p.is_best_seller).slice(0, 6);

  const onRefresh = useCallback(async () => {
    try {
      setRefreshing(true);

      await Promise.all([refetchProducts(), refetchFeatured(), refetchPromotions(),]);

    } finally {
      setRefreshing(false);
    }
  }, [refetchProducts, refetchFeatured, refetchPromotions]);

  const handleWishlistToggle = (productId: string) => {
    toggleWishlist(productId);
  };

  const handleAddToCart = useCallback(
    (product: Product, size?: string) => {
      if (product.stock_quantity <= 0) {
        return;
      }

      const existingQuantity = items
        .filter((item) => item.product.id === product.id)
        .reduce((total, item) => total + item.quantity, 0);

      if (existingQuantity >= product.stock_quantity) {
        return;
      }

      addToCart(product, 1, size);
      setSnackbarProduct(product);
      setShowSnackbar(true);
    },
    [items, addToCart],
  );

  const handleCategoryPress = (id: ProductCategory | 'all') => {
    if (id !== 'all') {
      router.navigate({
        pathname: '/shop',
        params: { category: id },
      });
    } else {
      router.push('/shop');
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.gold.DEFAULT}
            colors={[colors.gold.DEFAULT]}
          />
        }
      >
        {/* Hero Section */}
        <View style={styles.heroContainer}>
          <Image
            source="https://images.pexels.com/photos/2735970/pexels-photo-2735970.jpeg?auto=compress&cs=tinysrgb&w=1200"
            style={styles.heroImage}
            contentFit="cover"
          />
          <LinearGradient
            colors={[
              'rgba(10,10,10,0.12)',
              'rgba(10,10,10,0.72)',
              '#0A0A0A',
            ]}
            locations={[0, 0.58, 1]}
            style={styles.heroGradient}
          />
          {/* Profile Header */}
          <View style={[styles.profileHeader, { paddingTop: insets.top + 12 }]}>
            {/* Hamburger */}
            <View style={styles.headerMenu}>
              <Menu size={27} color="#FFF9EF" strokeWidth={1.8} />
            </View>

            {/* Avatar */}
            <View style={styles.headerAvatar}>
              {user?.avatar_url ? (
                <Image
                  source={{ uri: user.avatar_url }}
                  style={styles.headerAvatarImage}
                  contentFit="cover"
                />
              ) : (
                <UserRound
                  size={30}
                  color={colors.gold.DEFAULT}
                  strokeWidth={1.6}
                />
              )}
            </View>

            {/* Customer Information */}
            <View style={styles.headerUserInfo}>
              <Text style={styles.headerGreeting}>
                {greeting}
              </Text>

              <Text style={styles.headerName} numberOfLines={1}>
                {user?.full_name || 'Welcome'}
              </Text>

              <View style={styles.headerMemberBadge}>
                <Text style={styles.headerMemberText}>
                  ✦ Gold Member
                </Text>
              </View>
            </View>

            {/* Notifications */}
            <Pressable
              style={styles.headerNotification}
              onPress={() => router.push('/notifications')}
              accessibilityRole="button"
              accessibilityLabel={unreadCount > 0
                ? `Notifications, ${unreadCount} unread`
                : 'Notifications'}
              accessibilityHint="Opens Notification Center"
              hitSlop={8}
            >
              <Bell size={25} color="#FFF9EF" strokeWidth={1.8} />

              {unreadCount > 0 && <View style={styles.notificationDot} />}
            </Pressable>
          </View>
          <View style={styles.heroContent}>
            <Text style={styles.heroTagline}>Timeless Elegance in Gold</Text>
            <Text style={styles.heroTitle}>ReLoved Gold</Text>
            <Text style={styles.heroSubtitle}>
              Curated Pre-Loved Gold. Pure Quality. Affordable.
            </Text>

            <Pressable
              style={styles.heroCta}
              onPress={() => router.push('/shop')}
            >
              <Text style={styles.heroCtaText}>Shop Now</Text>
              <ArrowRight size={22} color="#0A0A0A" />
            </Pressable>
          </View>
        </View>

        {/* Trust Banner */}
        <TrustBanner />

        {/* Special Offers */}
        {!promotionsLoading && promotions.length > 0 && (
          <View style={styles.promotionsSection}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.promotionsCarousel}
              decelerationRate="fast"
            >
              {promotions.map((promotion) => (
                <PromotionBanner
                  key={promotion.id}
                  promotion={promotion}
                  style={styles.promotionCard}
                  onPress={() => router.push('/shop')}
                />
              ))}
            </ScrollView>
          </View>
        )}

        {/* Categories Strip */}
        <View style={styles.categoriesSection}>
          <Text style={styles.sectionTitle}>Collections</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoriesContainer}
          >
            {CATEGORIES.map((category) => (
              <View key={category.id} style={styles.categoryShadow}>
                <Pressable
                  style={styles.categoryCard}
                  onPress={() =>
                    handleCategoryPress(category.id as ProductCategory)
                  }
                >
                  <Image
                    source={{ uri: category.image }}
                    style={styles.categoryImage}
                    contentFit="cover"
                  />

                  <LinearGradient
                    colors={['transparent', 'rgba(0,0,0,0.7)']}
                    style={StyleSheet.absoluteFill}
                  />

                  <Text style={styles.categoryName}>{category.name}</Text>
                </Pressable>
              </View>
            ))}
          </ScrollView>
        </View>

        {/* Featured Products */}
        {featuredLoading ? (
          <SectionSkeleton />
        ) : (
          featuredProducts.length > 0 && (
            <ProductCarousel
              title="Featured Pieces"
              products={featuredProducts}
              showSeeAll
              onSeeAll={() => router.push({
                pathname: '/shop',
                params: { category: 'all', resetCategory: Date.now().toString() },
              })}
              wishlistIds={wishlistIds}
              onWishlistToggle={handleWishlistToggle}
              onAddToCart={handleAddToCart}
            />
          )
        )}

        {/* New Arrivals */}
        {productsLoading ? (
          <SectionSkeleton />
        ) : (
          newArrivals.length > 0 && (
            <ProductCarousel
              title="New Arrivals"
              products={newArrivals}
              showSeeAll
              onSeeAll={() => router.push({
                pathname: '/shop',
                params: { category: 'all', resetCategory: Date.now().toString() },
              })}
              wishlistIds={wishlistIds}
              onWishlistToggle={handleWishlistToggle}
              onAddToCart={handleAddToCart}
            />
          )
        )}

        {/* Promo Banner */}
        <View style={styles.promoBanner}>
          <LinearGradient
            colors={colors.gold.gradient}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.promoGradient}
          >
            <Text style={styles.promoTitle}>Free Shipping</Text>

            <Text style={styles.promoText}>
              On orders over {formatCurrency(10000)}
            </Text>

            <Pressable onPress={() => router.push('/shop')}>
              <Text style={styles.promoCta}>Shop now →</Text>
            </Pressable>
          </LinearGradient>
        </View>

        {/* Best Sellers */}
        {productsLoading ? (
          <SectionSkeleton />
        ) : (
          bestSellers.length > 0 && (
            <View style={styles.bestSellersSection}>
              <ProductGrid
                title="Best Sellers"
                products={bestSellers}
                wishlistIds={wishlistIds}
                onWishlistToggle={handleWishlistToggle}
                onAddToCart={handleAddToCart}
              />
            </View>
          )
        )}

        {/* Footer spacing */}
        <View style={{ height: 40 }} />
      </ScrollView>
      {snackbarProduct && (
        <CartSnackbar
          visible={showSnackbar}
          productName={snackbarProduct.name}
          imageUri={snackbarProduct.product_images?.[0]?.image_url}
          onDismiss={() => setShowSnackbar(false)}
          onViewCart={() => {
            setShowSnackbar(false);
            router.push('/cart');
          }}
        />
      )}
    </View>
  );
}

const createStyles = (colors: AppColors, isDark: boolean) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.primary,
    },
    scrollView: {
      flex: 1,
    },
    heroContainer: {
      height: HERO_HEIGHT,
      overflow: 'hidden',
    },

    // Profile Header
    profileHeader: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      zIndex: 10,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 18,
      paddingBottom: 12,
    },

    headerMenu: {
      width: 36,
      alignItems: 'flex-start',
      justifyContent: 'center',
    },

    headerAvatar: {
      width: 62,
      height: 62,
      borderRadius: 31,
      borderWidth: 2,
      borderColor: colors.gold.DEFAULT,
      backgroundColor: colors.surface,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: 12,
    },

    headerAvatarImage: {
      width: '100%',
      height: '100%',
    },

    headerUserInfo: {
      flex: 1,
      justifyContent: 'center',
      minWidth: 0,
    },

    headerGreeting: {
      fontFamily: 'CormorantGaramond_500Medium',
      fontSize: 17,
      color: '#D6C8AE',
    },

    headerName: {
      fontFamily: 'CormorantGaramond_700Bold',
      fontSize: 25,
      lineHeight: 29,
      color: '#FFF9EF',
    },

    headerMemberBadge: {
      alignSelf: 'flex-start',
      marginTop: 4,
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.gold.DEFAULT,
      backgroundColor: 'rgba(212,175,55,0.10)',
    },

    headerMemberText: {
      fontFamily: 'Inter_600SemiBold',
      fontSize: 10,
      color: colors.gold.DEFAULT,
    },

    headerNotification: {
      width: 38,
      height: 42,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: 8,
    },

    notificationDot: {
      position: 'absolute',
      top: 5,
      right: 5,
      width: 9,
      height: 9,
      borderRadius: 5,
      backgroundColor: '#E53935',
      borderWidth: 1,
      borderColor: colors.primary,
    },
    heroImage: {
      width: '100%',
      height: HERO_HEIGHT * 1.2,
      position: 'absolute',
    },
    heroGradient: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      height: '100%',
    },
    heroContent: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 40,
      paddingHorizontal: 24,
    },
    heroTagline: {
      fontFamily: 'Inter_500Medium',
      fontSize: 14,
      color: '#E8C66A',
      letterSpacing: 2,
      textTransform: 'uppercase',
      marginBottom: 8,
    },

    heroTitle: {
      fontFamily: 'CormorantGaramond_700Bold',
      fontSize: 48,
      color: '#FFF9EF',
      letterSpacing: 1,
      marginBottom: 8,
    },

    heroSubtitle: {
      fontFamily: 'Inter_400Regular',
      fontSize: 16,
      color: '#D6C8AE',
      marginBottom: 20,
    },
    heroCta: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.gold.DEFAULT,
      paddingVertical: 14,
      paddingHorizontal: 24,
      borderRadius: 30,
      alignSelf: 'flex-start',
      gap: 8,
    },
    heroCtaText: {
      fontFamily: 'Inter_600SemiBold',
      fontSize: 16,
      color: colors.primary,
    },
    categoriesSection: {
      marginTop: 8,
      marginBottom: 24,
    },
    sectionTitle: {
      fontFamily: 'CormorantGaramond_700Bold',
      fontSize: 24,
      color: colors.text.primary,
      paddingHorizontal: 16,
      marginBottom: 16,
    },
    categoriesContainer: {
      paddingHorizontal: 12,
      gap: 12,
    },
    categoryShadow: {
      width: 120,
      height: 160,
      borderRadius: 20,
      marginRight: 12,
      backgroundColor: colors.surface,
      ...(!isDark
        ? Platform.select({
          ios: {
            shadowColor: '#80651F',
            shadowOffset: { width: 0, height: 2 },
            shadowOpacity: 0.10,
            shadowRadius: 4,
          },
          android: {
            elevation: 2,
          },
          default: {},
        })
        : {}),
    },
    categoryCard: {
      flex: 1,
      borderRadius: 20,
      overflow: 'hidden',
      backgroundColor: colors.surface,
      borderWidth: !isDark ? StyleSheet.hairlineWidth : 0,
      borderColor: !isDark ? '#E5D3AC' : 'transparent',
    },
    categoryImage: {
      width: '100%',
      height: '100%',
    },
    categoryName: {
      position: 'absolute',
      bottom: 12,
      left: 12,
      right: 12,
      color: '#fff',
      fontFamily: 'Inter_600SemiBold',
      fontSize: 13,
      lineHeight: 18,
    },
    promotionsSection: {
      marginTop: 8,
    },
    promotionsCarousel: {
      paddingHorizontal: 16,
      paddingRight: 16,
    },
    promotionCard: {
      width: Dimensions.get('window').width - 32,
      marginRight: 12,
    },
    promoBanner: {
      marginHorizontal: 16,
      marginVertical: 24,
      borderRadius: 16,
      overflow: 'hidden',
      ...Shadows.lg,

      borderWidth: 1,
      borderColor: 'rgba(212, 175, 55, 0.35)', // soft gold tint
    },
    promoGradient: {
      paddingVertical: 24,
      paddingHorizontal: 24,
      alignItems: 'center',
    },
    promoTitle: {
      fontFamily: 'CormorantGaramond_700Bold',
      fontSize: 24,
      color: colors.primary,
      marginBottom: 4,
    },
    promoText: {
      fontFamily: 'Inter_500Medium',
      fontSize: 14,
      color: colors.primary,
    },
    promoCta: {
      fontFamily: 'Inter_600SemiBold',
      fontSize: 14,
      color: colors.primary,
      marginTop: 10,
      textDecorationLine: 'underline',
    },
    bestSellersSection: {
      marginBottom: 24,
    },
  });
