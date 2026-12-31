import {
  getCorsHeaders,
  getServerConfig,
  jsonResponse,
  supabaseAdminFetch,
  verifyAdminJwt,
} from '../_shared/razorpay.ts';

function maskKey(key: string): string | null {
  if (!key) return null;
  if (key.length <= 12) return '****';
  return `${key.slice(0, 12)}****${key.slice(-4)}`;
}

Deno.serve(async (req) => {
  const cfg = getServerConfig();
  const cors = getCorsHeaders(req, cfg);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'GET' && req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, cors);

  try {
    const auth = await verifyAdminJwt(req, cfg);
    if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status || 403, cors);

    const storeRows = (await supabaseAdminFetch(
      cfg,
      'store_settings?singleton_key=eq.true&select=razorpay_mode,cod_enabled'
    ).catch(() => [])) as Array<{ razorpay_mode?: string }>;
    const isLiveKey = cfg.razorpayKeyId.startsWith('rzp_live_');

    return jsonResponse(
      {
        razorpayConfigured: Boolean(cfg.razorpayKeyId && cfg.razorpayKeySecret),
        maskedKeyId: maskKey(cfg.razorpayKeyId),
        keyMode: isLiveKey ? 'live' : cfg.razorpayKeyId ? 'test' : 'unconfigured',
        storeRazorpayMode: storeRows?.[0]?.razorpay_mode || 'test',
        liveEnabledFlag: cfg.razorpayLiveEnabled,
        webhookConfigured: Boolean(cfg.razorpayWebhookSecret),
        supabaseServiceConfigured: Boolean(cfg.supabaseUrl && cfg.supabaseServiceKey),
        emailConfigured: Boolean(cfg.resendApiKey && cfg.emailFrom),
      },
      200,
      cors
    );
  } catch (err) {
    const e = err as Error & { status?: number };
    return jsonResponse({ error: e?.message || 'Status check failed.' }, e?.status || 500, cors);
  }
});
