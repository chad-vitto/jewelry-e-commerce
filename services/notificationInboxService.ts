import { supabase } from '@/lib/supabase';
import type { Notification } from '@/types';

export type NotificationFilter = 'all' | 'unread';

export async function getInboxNotifications(
  filter: NotificationFilter = 'all',
): Promise<Notification[]> {
  let query = supabase
    .from('notifications')
    .select('*')
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  if (filter === 'unread') {
    query = query.eq('is_read', false);
  }

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as Notification[];
}

export async function getUnreadNotificationCount(): Promise<number> {
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('is_read', false)
    .is('deleted_at', null);

  if (error) throw error;
  return count ?? 0;
}

export async function markNotificationRead(id: string): Promise<void> {
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('id', id)
    .eq('is_read', false)
    .is('deleted_at', null);

  if (error) throw error;
}

export async function markAllNotificationsRead(): Promise<void> {
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('is_read', false)
    .is('deleted_at', null);

  if (error) throw error;
}

export async function deleteInboxNotification(
  id: string,
  userId: string,
): Promise<boolean> {
  if (!id || !userId) throw new Error('Notification and authenticated user are required.');

  const { data, error } = await supabase.rpc('soft_delete_notification', {
    p_notification_id: id,
  });

  if (error) throw error;
  const result = data as {
    deleted?: boolean;
    deleted_unread?: boolean;
  } | null;
  if (!result?.deleted) throw new Error('The notification could not be deleted.');

  return result.deleted_unread === true;
}

export type BulkNotificationDeleteResult = {
  deletedIds: string[];
  deletedUnreadCount: number;
};

export async function deleteInboxNotifications(
  ids: string[],
  userId: string,
): Promise<BulkNotificationDeleteResult> {
  if (!userId) throw new Error('An authenticated user is required.');
  if (ids.length === 0) return { deletedIds: [], deletedUnreadCount: 0 };

  const { data, error } = await supabase.rpc('soft_delete_notifications', {
    p_notification_ids: ids,
  });

  if (error) throw error;

  const result = data as {
    deleted_ids?: string[];
    deleted_unread_count?: number;
  } | null;

  return {
    deletedIds: result?.deleted_ids ?? [],
    deletedUnreadCount: result?.deleted_unread_count ?? 0,
  };
}

export async function deleteAllInboxNotifications(
  userId: string,
): Promise<void> {
  if (!userId) throw new Error('An authenticated user is required.');

  const { error } = await supabase.rpc('soft_delete_all_notifications');
  if (error) throw error;
}
