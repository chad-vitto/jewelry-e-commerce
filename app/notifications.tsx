import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, FlatList, Pressable, RefreshControl, StyleSheet, Text, View, } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  Bell,
  Check,
  ChevronLeft,
  CreditCard,
  Gift,
  Heart,
  Package,
  PackageCheck,
  Star,
  Trash2,
  Truck,
} from 'lucide-react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { formatDistanceToNow } from 'date-fns';
import { useTheme } from '@/hooks/useTheme';
import { useNotificationInbox } from '@/hooks/useNotificationInbox';
import { useAuth } from '@/hooks/useAuth';
import type { AppColors } from '@/constants/themes';
import type { Notification } from '@/types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type Filter = 'all' | 'unread';

function getNotificationIcon(eventType: string) {
  switch (eventType) {
    case 'payment_verified':
      return CreditCard;
    case 'fulfillment_started':
      return Package;
    case 'order_shipped':
      return Truck;
    case 'order_delivered':
      return PackageCheck;
    case 'promotion_published':
      return Gift;
    case 'wishlist_back_in_stock':
    case 'wishlist_price_drop':
      return Heart;
    case 'new_arrival':
      return Star;
    default:
      return Bell;
  }
}

export default function NotificationCenterScreen() {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();
  const [filter, setFilter] = useState<Filter>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const clearConfirmationOpenRef = useRef(false);
  const deleteSelectionConfirmationOpenRef = useRef(false);
  const [selectionAnimation] = useState(() => new Animated.Value(0));
  const {
    notifications,
    unreadCount,
    isLoading,
    error,
    reload,
    markRead,
    markAllRead,
    deleteNotification,
    deleteSelectedNotifications,
    clearAllNotifications,
    deletingNotificationIds,
    isClearingAll,
    isDeletingSelected,
  } = useNotificationInbox(Boolean(user?.id), user?.id);
  const selectionMode = selectedIds.size > 0;
  const selectedCount = selectedIds.size;
  const everyVisibleSelected = notifications.length > 0 && notifications.every((item) => selectedIds.has(item.id));

  useEffect(() => {
    Animated.timing(selectionAnimation, {
      toValue: selectionMode ? 1 : 0,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [selectionAnimation, selectionMode]);

  useFocusEffect(useCallback(() => {
    reload(filter);
  }, [filter, reload]));

  const changeFilter = useCallback((next: Filter) => {
    setSelectedIds(new Set());
    setFilter(next);
    reload(next);
  }, [reload]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await reload(filter);
    setRefreshing(false);
  }, [filter, reload]);

  const handleNotificationPress = useCallback(async (notification: Notification) => {
    try {
      if (!notification.is_read) await markRead(notification.id);
    } catch (markError) {
      console.warn('Unable to mark notification as read:', markError);
    }

    if (notification.order_id) {
      router.push(`/profile/orders/${notification.order_id}`);
    }
  }, [markRead, router]);

  const handleDeleteNotification = useCallback(async (id: string) => {
    try {
      await deleteNotification(id);
    } catch {
      Alert.alert('Unable to delete notification', 'Please try again.');
    }
  }, [deleteNotification]);

  const exitSelectionMode = useCallback(() => setSelectedIds(new Set()), []);

  const toggleNotificationSelection = useCallback((id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const startSelection = useCallback((id: string) => {
    setSelectedIds((current) => current.has(id) ? current : new Set([...current, id]));
  }, []);

  const toggleSelectAll = useCallback(() => {
    setSelectedIds(everyVisibleSelected ? new Set() : new Set(notifications.map((item) => item.id)));
  }, [everyVisibleSelected, notifications]);

  const handleDeleteSelectedConfirmed = useCallback(async () => {
    const ids = [...selectedIds];
    try {
      const result = await deleteSelectedNotifications(ids);
      setSelectedIds((current) => {
        const next = new Set(current);
        result.deletedIds.forEach((id) => next.delete(id));
        return next;
      });
      if (result.deletedIds.length === ids.length) {
        Alert.alert('Notifications deleted', `${result.deletedIds.length} notification${result.deletedIds.length === 1 ? '' : 's'} deleted.`);
      } else if (result.deletedIds.length > 0) {
        Alert.alert('Some notifications could not be deleted', 'The remaining notifications are still selected so you can try again.');
      }
    } catch {
      Alert.alert('Unable to delete selected notifications', 'Please try again.');
    }
  }, [deleteSelectedNotifications, selectedIds]);

  const handleDeleteSelectedPress = useCallback(() => {
    if (!selectedCount || isDeletingSelected || deleteSelectionConfirmationOpenRef.current) return;
    deleteSelectionConfirmationOpenRef.current = true;
    Alert.alert(
      'Delete Selected Notifications?',
      `Are you sure you want to delete ${selectedCount} selected notification${selectedCount === 1 ? '' : 's'}?`,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => { deleteSelectionConfirmationOpenRef.current = false; } },
        { text: 'Delete', style: 'destructive', onPress: () => { deleteSelectionConfirmationOpenRef.current = false; void handleDeleteSelectedConfirmed(); } },
      ],
      { cancelable: true, onDismiss: () => { deleteSelectionConfirmationOpenRef.current = false; } },
    );
  }, [handleDeleteSelectedConfirmed, isDeletingSelected, selectedCount]);

  const handleClearAllConfirmed = useCallback(async () => {
    try {
      await clearAllNotifications();
      setSelectedIds(new Set());
    } catch {
      Alert.alert('Unable to clear notifications', 'Please try again.');
    }
  }, [clearAllNotifications]);

  const handleClearAllPress = useCallback(() => {
    if (!user?.id || isClearingAll || deletingNotificationIds.size > 0 || clearConfirmationOpenRef.current) return;
    clearConfirmationOpenRef.current = true;
    Alert.alert(
      'Clear all notifications?',
      'This will hide all your notifications while preserving delivery history.',
      [
        { text: 'Cancel', style: 'cancel', onPress: () => { clearConfirmationOpenRef.current = false; } },
        { text: 'Clear all', style: 'destructive', onPress: () => { clearConfirmationOpenRef.current = false; void handleClearAllConfirmed(); } },
      ],
      { cancelable: true, onDismiss: () => { clearConfirmationOpenRef.current = false; } },
    );
  }, [deletingNotificationIds.size, handleClearAllConfirmed, isClearingAll, user?.id]);

  const renderNotification = useCallback(({ item }: { item: Notification }) => {
    const NotificationIcon = getNotificationIcon(item.event_type);
    const isSelected = selectedIds.has(item.id);
    const card = (
      <Pressable
        style={[styles.card, !item.is_read && styles.unreadCard, isSelected && styles.selectedCard]}
        onLongPress={() => startSelection(item.id)}
        delayLongPress={350}
        onPress={() => selectionMode ? toggleNotificationSelection(item.id) : void handleNotificationPress(item)}
        disabled={isDeletingSelected}
        accessibilityRole="button"
        accessibilityState={{ selected: isSelected }}
        accessibilityLabel={`${item.is_read ? 'Read' : 'Unread'} notification: ${item.title}`}
        accessibilityHint={selectionMode ? 'Toggles notification selection' : item.order_id ? 'Opens the related order' : 'Marks this notification as read'}
      >
        {selectionMode && (
          <Animated.View style={[styles.checkbox, isSelected && styles.selectedCheckbox, { opacity: selectionAnimation, transform: [{ scale: selectionAnimation }] }]}>
            {isSelected && <Check size={15} color={colors.primary} strokeWidth={3} />}
          </Animated.View>
        )}
        <View style={[styles.iconCircle, !item.is_read && styles.unreadIconCircle]}>
          <NotificationIcon size={19} color={colors.gold.DEFAULT} strokeWidth={1.8} />
        </View>
        <View style={styles.cardContent}>
          <View style={styles.cardTitleRow}>
            <Text style={[styles.cardTitle, !item.is_read && styles.unreadTitle]} numberOfLines={1}>
              {item.title}
            </Text>
            {!item.is_read && <View style={styles.unreadIndicator} />}
          </View>
          <Text style={styles.cardBody}>{item.body}</Text>
          <Text style={styles.timestamp}>
            {formatDistanceToNow(new Date(item.created_at), { addSuffix: true })}
          </Text>
        </View>
      </Pressable>
    );
    if (selectionMode) return card;
    return (
      <ReanimatedSwipeable
        friction={2}
        rightThreshold={40}
        overshootRight={false}
        renderRightActions={() => (
          <Pressable
            style={styles.deleteAction}
            onPress={() => void handleDeleteNotification(item.id)}
            disabled={deletingNotificationIds.has(item.id) || isClearingAll}
            accessibilityRole="button"
            accessibilityLabel={`Delete notification: ${item.title}`}
          >
            {deletingNotificationIds.has(item.id) ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Trash2 size={19} color="#FFFFFF" />
                <Text style={styles.deleteActionText}>Delete</Text>
              </>
            )}
          </Pressable>
        )}
      >
        {card}
      </ReanimatedSwipeable>
    );
  }, [
    colors.gold.DEFAULT,
    colors.primary,
    deletingNotificationIds,
    handleDeleteNotification,
    handleNotificationPress,
    isClearingAll,
    isDeletingSelected,
    selectedIds,
    selectionAnimation,
    selectionMode,
    startSelection,
    styles,
    toggleNotificationSelection,
  ]);

  const emptyCopy = filter === 'unread'
    ? 'You are all caught up.'
    : 'Order updates will appear here.';

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          style={styles.backButton}
          onPress={() => selectionMode ? exitSelectionMode() : router.back()}
          accessibilityRole="button"
          accessibilityLabel={selectionMode ? 'Exit notification selection' : 'Go back'}
          hitSlop={6}
        >
          <ChevronLeft size={24} color={colors.text.primary} />
        </Pressable>
        <Text style={styles.title}>{selectionMode ? `${selectedCount} Selected` : 'Notifications'}</Text>
        {selectionMode ? (
          <Pressable
            style={styles.selectAllButton}
            onPress={toggleSelectAll}
            accessibilityRole="button"
            accessibilityLabel={everyVisibleSelected ? 'Deselect all visible notifications' : 'Select all visible notifications'}
          >
            <Text style={styles.markAllText}>{everyVisibleSelected ? 'Deselect all' : 'Select all'}</Text>
          </Pressable>
        ) : (
          <>
            <Pressable
              style={[styles.clearAllButton, (!user?.id || isClearingAll || deletingNotificationIds.size > 0) && styles.disabled]}
              onPress={handleClearAllPress}
              disabled={!user?.id || isClearingAll || deletingNotificationIds.size > 0}
              accessibilityRole="button"
              accessibilityLabel="Clear all notifications"
            >
              {isClearingAll ? (
                <ActivityIndicator size="small" color={colors.status.error} />
              ) : (
                <Trash2 size={17} color={colors.status.error} />
              )}
            </Pressable>
            <Pressable
              style={[styles.markAllButton, unreadCount === 0 && styles.disabled]}
              onPress={markAllRead}
              disabled={unreadCount === 0}
              accessibilityRole="button"
              accessibilityLabel="Mark all notifications as read"
            >
              <Check size={15} color={colors.gold.DEFAULT} />
              <Text style={styles.markAllText}>Read all</Text>
            </Pressable>
          </>
        )}
      </View>

      <View style={styles.filters}>
        {(['all', 'unread'] as const).map((item) => (
          <Pressable
            key={item}
            style={[styles.filter, filter === item && styles.activeFilter]}
            onPress={() => changeFilter(item)}
            accessibilityRole="tab"
            accessibilityState={{ selected: filter === item }}
          >
            <Text style={[styles.filterText, filter === item && styles.activeFilterText]}>
              {item === 'all' ? 'All' : `Unread${unreadCount ? ` (${unreadCount})` : ''}`}
            </Text>
          </Pressable>
        ))}
      </View>

      {isLoading && notifications.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.gold.DEFAULT} />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={styles.errorText}>Couldn’t load notifications.</Text>
          <Pressable style={styles.retryButton} onPress={() => reload(filter)}>
            <Text style={styles.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item.id}
          renderItem={renderNotification}
          contentContainerStyle={[notifications.length ? styles.listContent : styles.emptyContent, selectionMode && styles.selectionListContent]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={colors.gold.DEFAULT}
              colors={[colors.gold.DEFAULT]}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <View style={styles.emptyIcon}><Bell size={28} color={colors.gold.DEFAULT} /></View>
              <Text style={styles.emptyTitle}>No notifications</Text>
              <Text style={styles.emptyText}>{emptyCopy}</Text>
            </View>
          }
        />
      )}
      {selectionMode && (
        <View style={[styles.deleteSelectedBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Pressable
            style={[styles.deleteSelectedButton, isDeletingSelected && styles.disabled]}
            onPress={handleDeleteSelectedPress}
            disabled={isDeletingSelected}
            accessibilityRole="button"
            accessibilityLabel={`Delete selected notifications (${selectedCount})`}
          >
            {isDeletingSelected ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Trash2 size={18} color="#FFFFFF" />
            )}
            <Text style={styles.deleteSelectedText}>
              {isDeletingSelected ? 'Deleting…' : `Delete Selected (${selectedCount})`}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const createStyles = (colors: AppColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.primary },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 14 },
  backButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, marginLeft: 12, fontFamily: 'CormorantGaramond_700Bold', fontSize: 28, color: colors.text.primary },
  markAllButton: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 18, backgroundColor: colors.surfaceLight },
  markAllText: { fontFamily: 'Inter_600SemiBold', fontSize: 12, color: colors.gold.DEFAULT },
  clearAllButton: { width: 34, height: 36, marginRight: 4, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceLight },
  selectAllButton: { paddingVertical: 8, paddingHorizontal: 10, borderRadius: 18, backgroundColor: colors.surfaceLight },
  disabled: { opacity: 0.45 },
  filters: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 14 },
  filter: { paddingVertical: 9, paddingHorizontal: 16, borderRadius: 20, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border.DEFAULT },
  activeFilter: { backgroundColor: colors.gold.DEFAULT, borderColor: colors.gold.DEFAULT },
  filterText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: colors.text.secondary },
  activeFilterText: { color: colors.primary },
  listContent: { padding: 16, paddingTop: 2, gap: 10 },
  selectionListContent: { paddingBottom: 94 },
  emptyContent: { flexGrow: 1 },
  card: { flexDirection: 'row', gap: 12, padding: 15, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border.DEFAULT },
  unreadCard: { borderColor: colors.border.gold, backgroundColor: colors.surfaceLight },
  selectedCard: { borderColor: colors.gold.DEFAULT, backgroundColor: colors.gold.muted + '18' },
  checkbox: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.border.DEFAULT, alignItems: 'center', justifyContent: 'center', marginTop: 9 },
  selectedCheckbox: { borderColor: colors.gold.DEFAULT, backgroundColor: colors.gold.DEFAULT },
  deleteAction: { width: 88, marginLeft: 8, borderRadius: 16, backgroundColor: colors.status.error, alignItems: 'center', justifyContent: 'center', gap: 4 },
  deleteActionText: { color: '#FFFFFF', fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  deleteSelectedBar: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 10, backgroundColor: colors.primary, borderTopWidth: 1, borderTopColor: colors.border.DEFAULT },
  deleteSelectedButton: { height: 48, borderRadius: 24, backgroundColor: colors.status.error, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  deleteSelectedText: { color: '#FFFFFF', fontFamily: 'Inter_700Bold', fontSize: 14 },
  iconCircle: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  unreadIconCircle: { backgroundColor: colors.gold.muted + '22' },
  cardContent: { flex: 1 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 14, color: colors.text.primary },
  unreadTitle: { fontFamily: 'Inter_700Bold' },
  unreadIndicator: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.gold.DEFAULT },
  cardBody: { marginTop: 4, fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, color: colors.text.secondary },
  timestamp: { marginTop: 8, fontFamily: 'Inter_500Medium', fontSize: 11, color: colors.text.muted },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28 },
  emptyState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  emptyTitle: { marginTop: 16, fontFamily: 'CormorantGaramond_700Bold', fontSize: 26, color: colors.text.primary },
  emptyText: { marginTop: 6, textAlign: 'center', fontFamily: 'Inter_400Regular', fontSize: 14, color: colors.text.secondary },
  errorText: { fontFamily: 'Inter_500Medium', fontSize: 14, color: colors.text.secondary },
  retryButton: { marginTop: 12, paddingVertical: 9, paddingHorizontal: 16, borderRadius: 18, backgroundColor: colors.gold.DEFAULT },
  retryText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, color: colors.primary },
});
