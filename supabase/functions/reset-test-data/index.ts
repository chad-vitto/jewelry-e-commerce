declare const Deno: {
  env: { get: (key: string) => string | undefined };
};

type ResetOperation = 'preview' | 'reset';
type ResetScope = 'customer' | 'global';

function getDefaultKey(jsonName: string, legacyName: string): string {
  const json = Deno.env.get(jsonName);
  if (json) return JSON.parse(json).default;
  const value = Deno.env.get(legacyName);
  if (!value) throw new Error(`Missing ${jsonName}`);
  return value;
}

async function rpc(
  supabaseUrl: string,
  publishableKey: string,
  accessToken: string,
  name: string,
  body: Record<string, unknown>,
) {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(text);
  return text ? JSON.parse(text) : null;
}

async function recordAudit(
  supabaseUrl: string,
  serviceKey: string,
  requestId: string,
  status: 'completed' | 'partial' | 'failed',
  result: Record<string, unknown>,
) {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/record_reset_test_data_result`, {
    method: 'POST',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      p_request_id: requestId,
      p_status: status,
      p_result: result,
    }),
  });
  if (!response.ok) {
    throw new Error(`Unable to record reset audit (${response.status}): ${await response.text()}`);
  }
}

function encodeStoragePath(path: string): string {
  return path.split('/').map((segment) => encodeURIComponent(segment)).join('/');
}

export default {
  async fetch(req: Request) {
    if (req.method !== 'POST') {
      return Response.json({ success: false, error: 'Method not allowed' }, { status: 405 });
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return Response.json({ success: false, error: 'Missing authentication token' }, { status: 401 });
    }
    const accessToken = authHeader.slice('Bearer '.length);
    let requestIdForResponse: string | null = null;

    try {
      const supabaseUrl = Deno.env.get('SUPABASE_URL');
      if (!supabaseUrl) throw new Error('SUPABASE_URL is not configured');

      const publishableKey = getDefaultKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY');
      const serviceKey = getDefaultKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY');

      const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: {
          apikey: publishableKey,
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!userResponse.ok) {
        return Response.json({ success: false, error: 'Invalid authentication token' }, { status: 401 });
      }
      const user = await userResponse.json();

      const adminResult = await rpc(
        supabaseUrl,
        publishableKey,
        accessToken,
        'is_admin',
        {},
      );

      const isAdmin = adminResult === true;

      const payload = await req.json();
      const operation = payload.operation as ResetOperation;
      if (!['preview', 'reset'].includes(operation)) {
        return Response.json({ success: false, error: 'Invalid reset operation' }, { status: 400 });
      }

      const scope: ResetScope = isAdmin ? 'global' : 'customer';
      if (payload.scope === 'global' && !isAdmin) {
        return Response.json({ success: false, error: 'Only administrators can perform a global reset' }, { status: 403 });
      }

      if (operation === 'preview') {
        const preview = await rpc(
          supabaseUrl,
          publishableKey,
          accessToken,
          'preview_reset_test_data',
          { p_scope: scope },
        );
        return Response.json({ success: true, preview });
      }

      if (payload.confirmation !== 'RESET TEST DATA') {
        return Response.json({ success: false, error: 'Reset confirmation phrase is incorrect' }, { status: 400 });
      }

      const requestId = typeof payload.request_id === 'string'
        ? payload.request_id
        : crypto.randomUUID();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
        return Response.json({ success: false, error: 'request_id must be a valid UUID' }, { status: 400 });
      }
      requestIdForResponse = requestId;

      let dbResult: Record<string, unknown>;
      try {
        dbResult = await rpc(
          supabaseUrl,
          publishableKey,
          accessToken,
          'reset_test_data',
          {
            p_scope: scope,
            p_confirmation: payload.confirmation,
            p_request_id: requestId,
          },
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message.includes('RESET_BLOCKED_')) {
          const preview = await rpc(
            supabaseUrl,
            publishableKey,
            accessToken,
            'preview_reset_test_data',
            { p_scope: scope },
          );
          return Response.json({
            success: false,
            error: 'The reset was blocked because the preview found data that cannot be safely reconciled.',
            preview,
            request_id: requestId,
          }, { status: 409 });
        }
        throw error;
      }

      const receiptPaths = Array.isArray(dbResult.receipt_paths)
        ? [...new Set(dbResult.receipt_paths.filter((path): path is string => typeof path === 'string'))]
        : [];
      const failedFiles: Array<{ path: string; error: string }> = [];
      let deletedFiles = 0;

      for (const path of receiptPaths) {
        try {
          const response = await fetch(
            `${supabaseUrl}/storage/v1/object/payment-proofs/${encodeStoragePath(path)}`,
            {
              method: 'DELETE',
              headers: {
                apikey: serviceKey,
                Authorization: `Bearer ${serviceKey}`,
              },
            },
          );
          if (response.ok || response.status === 404) {
            deletedFiles += 1;
          } else {
            failedFiles.push({
              path,
              error: `${response.status}: ${await response.text()}`,
            });
          }
        } catch (error) {
          failedFiles.push({
            path,
            error: error instanceof Error ? error.message : 'Storage deletion failed',
          });
        }
      }

      const finalResult: Record<string, unknown> = {
        ...dbResult,
        deleted_storage_files: deletedFiles,
        failed_storage_files: failedFiles,
        storage_cleanup_complete: failedFiles.length === 0,
      };
      const status = failedFiles.length === 0 ? 'completed' : 'partial';
      await recordAudit(supabaseUrl, serviceKey, requestId, status, finalResult);

      return Response.json({
        success: failedFiles.length === 0,
        status,
        result: finalResult,
        request_id: requestId,
      }, { status: failedFiles.length === 0 ? 200 : 207 });
    } catch (error) {
      return Response.json({
        success: false,
        error: error instanceof Error ? error.message : 'Reset test data failed',
        ...(requestIdForResponse ? { request_id: requestIdForResponse } : {}),
      }, { status: 500 });
    }
  },
};
