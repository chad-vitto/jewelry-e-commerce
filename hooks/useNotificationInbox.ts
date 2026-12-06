import { useCallback, useEffect, useRef, useState } from 'react';
import {
  deleteAllInboxNotifications,
  deleteInboxNotifications,
  deleteInboxNotification,
  getInboxNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead as markAll,
  markNotificationRead as markOne,
  type NotificationFilter,
} from '@/services/notificationInboxService';
import type { Notification } from '@/types';

export function useNotificationInbox(enabled = true, userId?: string | null) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [deletingNotificationIds, setDeletingNotificationIds] = useState(
    () => new Set<string>(),
  );
  const [isClearingAll, setIsClearingAll] = useState(false);
  const [isDeletingSelected, setIsDeletingSelected] = useState(false);
  const deletingIdsRef = useRef(new Set<string>());
  const isClearingAllRef = useRef(false);
  const isDeletingSelectedRef = useRef(false);
  const reloadGenerationRef = useRef(0);

  const reload = useCallback(async (filter: NotificationFilter = 'all') => {
    const generation = ++reloadGenerationRef.current;
    if (!enabled) {
      setNotifications([]);
      setUnreadCount(0);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const [items, count] = await Promise.all([
        getInboxNotifications(filter),
        getUnreadNotificationCount(),
      ]);
      if (generation !== reloadGenerationRef.current) return;
      setNotifications(items);
      setUnreadCount(count);
    } catch (err) {
      if (generation === reloadGenerationRef.current) {
        setError(err instanceof Error ? err.message : 'Unable to load notifications.');
      }
    } finally {
      if (generation === reloadGenerationRef.current) setIsLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    reload();
  }, [reload]);

  const deleteNotification = useCallback(async (id: string) => {
    if (!userId) throw new Error('An authenticated user is required.');
    if (isClearingAllRef.current || deletingIdsRef.current.has(id)) return;
    deletingIdsRef.current.add(id);
    setDeletingNotificationIds(new Set(deletingIdsRef.current));
    try {
      const wasUnread = await deleteInboxNotification(id, userId);
      reloadGenerationRef.current += 1;
      setIsLoading(false);
      setNotifications((current) => current.filter((item) => item.id !== id));
      if (wasUnread) {
        setUnreadCount((count) => Math.max(0, count - 1));
      }
    } finally {
      deletingIdsRef.current.delete(id);
      setDeletingNotificationIds(new Set(deletingIdsRef.current));
    }
  }, [userId]);

  const clearAllNotifications = useCallback(async () => {
    if (!userId) throw new Error('An authenticated user is required.');
    if (isClearingAllRef.current || deletingIdsRef.current.size > 0) return;
    isClearingAllRef.current = true;
    setIsClearingAll(true);
    try {
      await deleteAllInboxNotifications(userId);
      reloadGenerationRef.current += 1;
      setIsLoading(false);
      setNotifications([]);
      setUnreadCount(0);
    } finally {
      isClearingAllRef.current = false;
      setIsClearingAll(false);
    }
  }, [userId]);

  const deleteSelectedNotifications = useCallback(async (ids: string[]) => {
    if (!userId) throw new Error('An authenticated user is required.');
    if (ids.length === 0 || isClearingAllRef.current || isDeletingSelectedRef.current || deletingIdsRef.current.size > 0) {
      return { deletedIds: [], deletedUnreadCount: 0 };
    }
    isDeletingSelectedRef.current = true;
    setIsDeletingSelected(true);
    try {
      const result = await deleteInboxNotifications(ids, userId);
      const deletedIds = new Set(result.deletedIds);
      reloadGenerationRef.current += 1;
      setIsLoading(false);
      setNotifications((current) => current.filter((item) => !deletedIds.has(item.id)));
      if (result.deletedUnreadCount > 0) {
        setUnreadCount((count) => Math.max(0, count - result.deletedUnreadCount));
      }
      return result;
    } finally {
      isDeletingSelectedRef.current = false;
      setIsDeletingSelected(false);
    }
  }, [userId]);

  const markRead = useCallback(async (id: string) => {
    await markOne(id);
    setNotifications((current) => current.map((item) =>
      item.id === id ? { ...item, is_read: true } : item,
    ));
    setUnreadCount((count) => Math.max(0, count - 1));
  }, []);

  const markAllRead = useCallback(async () => {
    await markAll();
    setNotifications((current) => current.map((item) => ({ ...item, is_read: true })));
    setUnreadCount(0);
  }, []);

  return {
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
  };
}
