import { supabase } from '@/lib/supabase';

export type CatalogNotificationSource = 'promotion' | 'product';

/**
 * Dispatches a committed catalog source to the admin-authorized push function.
 * Recipient selection and push-token handling remain server-side.
 */
export async function dispatchCatalogNotificationSource(
  source: CatalogNotificationSource,
  sourceId: string,
): Promise<void> {
  try {
    const { data, error } = await supabase.functions.invoke(
      'send-push-notification',
      { body: { notification_source: source, source_id: sourceId } },
    );

    if (error || data?.success === false) {
      console.warn(
        'Catalog notification delivery was not accepted:',
        error ?? data?.error,
      );
    }
  } catch (error) {
    console.warn('Failed to dispatch catalog notifications:', error);
  }
}
