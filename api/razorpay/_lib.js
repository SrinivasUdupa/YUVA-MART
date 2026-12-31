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

export async function verifyBearerUser(req, cfg) {
  const authHeader = String(req.headers?.authorization || '').trim();
  if (!authHeader.toLowerCase().startsWith('bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token || !cfg.supabaseUrl || !cfg.supabaseServiceKey) return null;

  const res = await fetch(`${cfg.supabaseUrl}/auth/v1/user`, {
    headers: {
      apikey: cfg.supabaseServiceKey,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) return null;
  return res.json().catch(() => null);
}

export async function verifyAdminJwt(req, cfg) {
  const user = await verifyBearerUser(req, cfg);
  if (!user?.id) {
    return { ok: false, status: 401, error: 'Authentication required (valid Bearer token).' };
  }
  const admins = await supabaseAdminFetch(
    cfg,
    `admin_profiles?auth_user_id=eq.${encodeURIComponent(user.id)}&is_active=eq.true&select=id,email,full_name,user_roles!user_roles_user_id_fkey(is_active,role:roles(code,is_active))`
  ).catch(() => []);

  const admin = Array.isArray(admins) ? admins[0] : null;
  const hasActiveRole = Boolean(
    admin?.user_roles?.some((ur) => ur.is_active && ur.role?.is_active)
  );
  if (!admin || !hasActiveRole) {
    return { ok: false, status: 403, error: 'Forbidden: active administrator role required.' };
  }
  return { ok: true, admin, user };
}

export async function syncVerifiedRazorpayPayment(
  cfg,
  { order, rzpPayment, mode = 'test', sourceLabel = 'Verification', webhookEventId = null }
) {
  const targetPaidStatus = mode === 'live' ? 'paid' : 'paid_test';
  const rzpMethod = rzpPayment.method ? `razorpay_${rzpPayment.method}` : 'razorpay';
  const nextOrderStatus = order.order_status === 'pending_review' ? 'confirmed' : order.order_status;

  if (order.payment_status !== targetPaidStatus || order.razorpay_payment_id !== rzpPayment.id) {
    await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(order.id)}`, {
      method: 'PATCH',
      body: {
        payment_status: targetPaidStatus,
        order_status: nextOrderStatus,
        payment_mode: mode,
        payment_method: rzpMethod,
        razorpay_order_id: rzpPayment.order_id || order.razorpay_order_id,
        razorpay_payment_id: rzpPayment.id,
        transaction_reference: rzpPayment.id,
      },
    });
  }

  // Prevent duplicate payment records for the same razorpay_payment_id + targetPaidStatus
  const existingPaidRecs = await supabaseAdminFetch(
    cfg,
    `order_payment_records?order_id=eq.${encodeURIComponent(order.id)}&razorpay_payment_id=eq.${encodeURIComponent(rzpPayment.id)}&payment_status=eq.${encodeURIComponent(targetPaidStatus)}&select=id`
  ).catch(() => []);

  if (!Array.isArray(existingPaidRecs) || existingPaidRecs.length === 0) {
    await supabaseAdminFetch(cfg, 'order_payment_records', {
      method: 'POST',
      body: {
        order_id: order.id,
        payment_method_label: `Razorpay ${mode === 'live' ? 'Live' : 'Test'} (${rzpPayment.method || 'online'})`,
        payment_status: targetPaidStatus,
        reference_number: rzpPayment.id,
        amount: Number(order.grand_total_amount || 0),
        currency: 'INR',
        is_refund: false,
        reason: `${sourceLabel}: Razorpay ${mode.toUpperCase()} payment verified`,
        notes: `Razorpay order ${rzpPayment.order_id || order.razorpay_order_id}`,
        payment_mode: mode,
        payment_method: rzpMethod,
        gateway_provider: mode === 'live' ? 'razorpay_live' : 'razorpay_test',
        razorpay_order_id: rzpPayment.order_id || order.razorpay_order_id,
        razorpay_payment_id: rzpPayment.id,
        razorpay_signature_verified: true,
        webhook_event_id: webhookEventId || null,
        metadata: {
          test_mode: mode === 'test',
          razorpay_status: rzpPayment.status,
          razorpay_method: rzpPayment.method || null,
        },
      },
    });
  }

  if (order.order_status === 'pending_review') {
    await supabaseAdminFetch(cfg, 'order_status_history', {
      method: 'POST',
      body: {
        order_id: order.id,
        previous_status: 'pending_review',
        new_status: 'confirmed',
        reason: `Razorpay ${mode.toUpperCase()} payment verified (${rzpPayment.id})`,
      },
    }).catch(() => {});
  }

  if (order.coupon_code_snapshot && order.payment_status !== targetPaidStatus) {
    const coupons = await supabaseAdminFetch(
      cfg,
      `coupons?code=eq.${encodeURIComponent(order.coupon_code_snapshot)}&select=id,used_count`
    ).catch(() => []);
    if (Array.isArray(coupons) && coupons[0]) {
      await supabaseAdminFetch(cfg, `coupons?id=eq.${encodeURIComponent(coupons[0].id)}`, {
        method: 'PATCH',
        body: { used_count: Number(coupons[0].used_count || 0) + 1 },
      }).catch(() => {});
    }
  }

  if (order.customer_id) {
    const carts = await supabaseAdminFetch(
      cfg,
      `carts?customer_id=eq.${encodeURIComponent(order.customer_id)}&select=id`
    ).catch(() => []);
    for (const c of carts || []) {
      await supabaseAdminFetch(cfg, `cart_items?cart_id=eq.${encodeURIComponent(c.id)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
  }

  const invSettings = await supabaseAdminFetch(
    cfg,
    'invoice_settings?singleton_key=eq.true&select=is_configured'
  ).catch(() => []);
  if (invSettings?.[0]?.is_configured) {
    await supabaseAdminFetch(cfg, 'rpc/generate_order_invoice', {
      method: 'POST',
      body: { p_order_id: order.id },
    }).catch(() => {});
  }

  if (order.customer_email_snapshot && order.payment_status !== targetPaidStatus) {
    await sendTransactionalEmail(cfg, {
      to: order.customer_email_snapshot,
      subject: `Yuva Mart — Order ${order.order_number} Confirmed`,
      text: `Thank you for shopping with Yuva Mart! Your payment (${rzpPayment.id}) for order ${order.order_number} of ₹${order.grand_total_amount} has been verified.`,
      eventType: 'order.payment_confirmed',
      orderId: order.id,
    });
  }

  return { targetPaidStatus, nextOrderStatus, rzpMethod };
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
