import crypto from 'node:crypto';

export function getServerConfig() {
  const razorpayKeyId = String(process.env.RAZORPAY_KEY_ID || '').trim();
  const razorpayKeySecret = String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  const razorpayWebhookSecret = String(process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  const supabaseUrl = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const supabaseServiceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const appUrl = String(process.env.VITE_APP_URL || '').trim().replace(/\/+$/, '');
  const resendApiKey = String(process.env.RESEND_API_KEY || '').trim();
  const emailFrom = String(process.env.EMAIL_FROM || '').trim();
  const razorpayLiveEnabled = String(process.env.RAZORPAY_LIVE_ENABLED || '').trim() === 'true';

  return {
    razorpayKeyId,
    razorpayKeySecret,
    razorpayWebhookSecret,
    supabaseUrl,
    supabaseServiceKey,
    appUrl,
    resendApiKey,
    emailFrom,
    razorpayLiveEnabled,
  };
}

export function applyCors(req, res, cfg = getServerConfig()) {
  const origin = String(req.headers?.origin || '').trim();
  const allowed = new Set([
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    ...(cfg.appUrl ? [cfg.appUrl] : []),
  ]);

  if (origin && allowed.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function validateTestModeRazorpayConfig(cfg, storeRazorpayMode = 'test') {
  if (!cfg.razorpayKeyId || !cfg.razorpayKeySecret) {
    return {
      ok: false,
      status: 503,
      message:
        'Razorpay credentials are not configured. Set RAZORPAY_KEY_ID (rzp_test_...) and RAZORPAY_KEY_SECRET in Vercel Project Environment Variables or .env.local.',
    };
  }

  const isLiveKey = cfg.razorpayKeyId.startsWith('rzp_live_');
  const allowLive = storeRazorpayMode === 'live' && cfg.razorpayLiveEnabled;

  if (isLiveKey && !allowLive) {
    return {
      ok: false,
      status: 400,
      message:
        'Live Razorpay keys are blocked. Only Razorpay TEST MODE keys starting with "rzp_test_" are permitted unless Live Mode is explicitly enabled.',
    };
  }
  if (!isLiveKey && !cfg.razorpayKeyId.startsWith('rzp_test_')) {
    return {
      ok: false,
      status: 400,
      message: 'Invalid RAZORPAY_KEY_ID format. Expected "rzp_test_..." for Test Mode.',
    };
  }

  if (!cfg.supabaseUrl || !cfg.supabaseServiceKey) {
    return {
      ok: false,
      status: 503,
      message:
        'Server Supabase admin credentials are not configured. Set SUPABASE_URL (or VITE_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY in server environment variables.',
    };
  }
  return { ok: true, mode: isLiveKey && allowLive ? 'live' : 'test' };
}

export function verifyRazorpayCheckoutSignature({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
  keySecret,
}) {
  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature || !keySecret) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(String(razorpaySignature).trim(), 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function verifyRazorpayWebhookSignature({ rawBody, signature, webhookSecret }) {
  if (!rawBody || !signature || !webhookSecret) return false;
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(rawBody)
    .digest('hex');

  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(String(signature).trim(), 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export async function supabaseAdminFetch(cfg, path, { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: cfg.supabaseServiceKey,
    Authorization: `Bearer ${cfg.supabaseServiceKey}`,
    'Content-Type': 'application/json',
  };
  if (prefer) headers.Prefer = prefer;

  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }

  if (!res.ok) {
    const msg = json?.message || json?.error || `Supabase admin request failed (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    err.details = json;
    throw err;
  }

  return json;
}

export async function razorpayApiFetch(cfg, path, { method = 'GET', body } = {}) {
  const auth = Buffer.from(`${cfg.razorpayKeyId}:${cfg.razorpayKeySecret}`).toString('base64');
  const res = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method,
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.description || data?.error?.reason || `Razorpay API error (${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    err.details = data;
    throw err;
  }
  return data;
}

export async function sendTransactionalEmail(cfg, { to, subject, html, text, eventType, orderId }) {
  let status = 'logged';
  let summary = text || subject;

  if (cfg.resendApiKey && cfg.emailFrom && to) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: cfg.emailFrom,
          to: [to],
          subject,
          html: html || `<p>${text || subject}</p>`,
        }),
      });
      status = res.ok ? 'sent' : 'failed';
      if (!res.ok) {
        const errBody = await res.text();
        summary = `${subject} (Resend error ${res.status}: ${errBody.slice(0, 140)})`;
      }
    } catch (err) {
      status = 'failed';
      summary = `${subject} (${err?.message || 'Email dispatch error'})`;
    }
  }

  await supabaseAdminFetch(cfg, 'notification_logs', {
    method: 'POST',
    body: {
      channel: 'email',
      recipient_type: 'customer',
      recipient_ref: to || null,
      event_type: eventType,
      subject,
      payload_summary: summary,
      status,
      order_id: orderId || null,
    },
  }).catch(() => {});

  return status;
}

export async function readRawBody(req) {
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  if (req.body && typeof req.body === 'object') return JSON.stringify(req.body);

  const chunks = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString('utf8');
}
