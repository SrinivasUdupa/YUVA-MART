import {
  applyCors,
  getServerConfig,
  supabaseAdminFetch,
  verifyAdminJwt,
} from './_lib.js';

export function maskKey(key) {
  if (!key) return null;
  if (key.length <= 12) return '****';
  return `${key.slice(0, 12)}****${key.slice(-4)}`;
}

export default async function handler(req, res) {
  const cfg = getServerConfig();
  if (applyCors(req, res, cfg)) return;

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const authCheck = await verifyAdminJwt(req, cfg);
    if (!authCheck.ok) {
      return res.status(authCheck.status).json({ error: authCheck.error });
    }

    const storeRows = cfg.supabaseUrl && cfg.supabaseServiceKey
      ? await supabaseAdminFetch(cfg, 'store_settings?singleton_key=eq.true&select=razorpay_mode,cod_enabled').catch(() => [])
      : [];

    const isLiveKey = cfg.razorpayKeyId.startsWith('rzp_live_');
    return res.status(200).json({
      razorpayConfigured: Boolean(cfg.razorpayKeyId && cfg.razorpayKeySecret),
      maskedKeyId: maskKey(cfg.razorpayKeyId),
      keyMode: isLiveKey ? 'live' : cfg.razorpayKeyId ? 'test' : 'unconfigured',
      storeRazorpayMode: storeRows?.[0]?.razorpay_mode || 'test',
      liveEnabledFlag: cfg.razorpayLiveEnabled,
      webhookConfigured: Boolean(cfg.razorpayWebhookSecret),
      supabaseServiceConfigured: Boolean(cfg.supabaseUrl && cfg.supabaseServiceKey),
      emailConfigured: Boolean(cfg.resendApiKey && cfg.emailFrom),
    });
  } catch (err) {
    return res.status(err.status || 500).json({ error: err?.message || 'Status check failed.' });
  }
}
