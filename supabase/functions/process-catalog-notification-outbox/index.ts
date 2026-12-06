
// @ts-ignore Deno Edge Functions require an explicit TypeScript extension.
import { deliverCatalogOutboxEvent } from '../send-push-notification/index.ts';

declare const Deno: { env: { get: (key: string) => string | undefined } };

function getDefaultKey(jsonName: string, legacyName: string) {
  const json = Deno.env.get(jsonName);
  if (json) return JSON.parse(json).default;
  const value = Deno.env.get(legacyName);
  if (!value) throw new Error(`Missing ${jsonName}`);
  return value;
}

async function rpc(url: string, key: string, name: string, body: Record<string, unknown>) {
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(await response.text());
  return response.status === 204 ? null : response.json();
}

export default { async fetch(req: Request) {
  if (req.method !== 'POST') return Response.json({ success: false, error: 'Method not allowed' }, { status: 405 });
  const expectedSecret = Deno.env.get('CATALOG_NOTIFICATION_WORKER_SECRET');
  if (!expectedSecret || req.headers.get('x-catalog-worker-secret') !== expectedSecret) {
    return Response.json({ success: false, error: 'Unauthorized worker.' }, { status: 401 });
  }
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const key = getDefaultKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');
    const events = await rpc(supabaseUrl, key, 'claim_catalog_notification_outbox', { p_limit: 100 }) as Array<{ event_key: string; user_id: string; event_type: string; title: string; body: string; claim_token: string }>;
    let completed = 0; let retried = 0;
    for (const event of events) {
      try {
        const result = await deliverCatalogOutboxEvent(supabaseUrl, key, event);
        if (result.completed) { const completedClaim = await rpc(supabaseUrl, key, 'complete_catalog_notification_outbox', { p_event_key: event.event_key, p_claim_token: event.claim_token }); if (completedClaim) completed += 1; else retried += 1; }
        else { const retriedClaim = await rpc(supabaseUrl, key, 'retry_catalog_notification_outbox', { p_event_key: event.event_key, p_claim_token: event.claim_token, p_error: result.reason ?? 'Expo delivery was not accepted' }); if (retriedClaim) retried += 1; }
      } catch (error) {
        const retriedClaim = await rpc(supabaseUrl, key, 'retry_catalog_notification_outbox', { p_event_key: event.event_key, p_claim_token: event.claim_token, p_error: error instanceof Error ? error.message : 'Unknown delivery failure' });
        if (retriedClaim) retried += 1;
      }
    }
    return Response.json({ success: true, claimed: events.length, completed, retried });
  } catch (error) { return Response.json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 }); }
} };
