// Shared helpers for Yuva Mart Supabase Edge Functions (Deno runtime)

export interface ServerConfig {
  razorpayKeyId: string;
  razorpayKeySecret: string;
  razorpayWebhookSecret: string;
  razorpayLiveEnabled: boolean;
  supabaseUrl: string;
  supabaseServiceKey: string;
  appUrl: string;
  resendApiKey: string;
  emailFrom: string;
}

export function getServerConfig(): ServerConfig {
  return {
    razorpayKeyId: (Deno.env.get('RAZORPAY_KEY_ID') || '').trim(),
    razorpayKeySecret: (Deno.env.get('RAZORPAY_KEY_SECRET') || '').trim(),
    razorpayWebhookSecret: (Deno.env.get('RAZORPAY_WEBHOOK_SECRET') || '').trim(),
    razorpayLiveEnabled: (Deno.env.get('RAZORPAY_LIVE_ENABLED') || '').trim() === 'true',
    supabaseUrl: (Deno.env.get('SUPABASE_URL') || '').trim().replace(/\/+$/, ''),
    supabaseServiceKey: (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim(),
    appUrl: (Deno.env.get('APP_URL') || Deno.env.get('VITE_APP_URL') || 'https://yuva-mart.vercel.app')
      .trim()
      .replace(/\/+$/, ''),
    resendApiKey: (Deno.env.get('RESEND_API_KEY') || '').trim(),
    emailFrom: (Deno.env.get('EMAIL_FROM') || '').trim(),
  };
}

export function getCorsHeaders(req: Request, cfg: ServerConfig): Record<string, string> {
  const origin = (req.headers.get('origin') || '').trim();
  const allowed = new Set([
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    ...(cfg.appUrl ? [cfg.appUrl] : []),
  ]);

  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, apikey, x-client-info',
  };
  if (origin && allowed.has(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Vary'] = 'Origin';
  }
  return headers;
}

export function jsonResponse(
  body: unknown,
  status = 200,
  corsHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders },
  });
}

export function validateRazorpayConfig(cfg: ServerConfig, storeMode = 'test') {
  if (!cfg.razorpayKeyId || !cfg.razorpayKeySecret) {
    return {
      ok: false,
      status: 503,
      message: 'Razorpay credentials are not configured in Supabase Edge Function secrets.',
    };
  }

  const isLiveKey = cfg.razorpayKeyId.startsWith('rzp_live_');
  const allowLive = storeMode === 'live' && cfg.razorpayLiveEnabled;

  if (isLiveKey && !allowLive) {
    return {
      ok: false,
      status: 400,
      message: 'Live Razorpay keys are blocked. Only rzp_test_* keys are permitted.',
    };
  }
  if (!isLiveKey && !cfg.razorpayKeyId.startsWith('rzp_test_')) {
    return {
      ok: false,
      status: 400,
      message: 'Invalid RAZORPAY_KEY_ID format. Expected rzp_test_* for Test Mode.',
    };
  }
  if (!cfg.supabaseUrl || !cfg.supabaseServiceKey) {
    return {
      ok: false,
      status: 503,
      message: 'SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing.',
    };
  }
  return { ok: true, mode: isLiveKey && allowLive ? 'live' : 'test' };
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyCheckoutSignature(
  orderId: string,
  paymentId: string,
  signature: string,
  secret: string
): Promise<boolean> {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const expected = await hmacSha256Hex(secret, `${orderId}|${paymentId}`);
  return constantTimeEqual(expected, signature.trim());
}

export async function verifyWebhookSignature(
  rawBody: string,
  signature: string,
  secret: string
): Promise<boolean> {
  if (!rawBody || !signature || !secret) return false;
  const expected = await hmacSha256Hex(secret, rawBody);
  return constantTimeEqual(expected, signature.trim());
}

export async function supabaseAdminFetch(
  cfg: ServerConfig,
  path: string,
  opts: { method?: string; body?: unknown; prefer?: string } = {}
) {
  const headers: Record<string, string> = {
    apikey: cfg.supabaseServiceKey,
    Authorization: `Bearer ${cfg.supabaseServiceKey}`,
    'Content-Type': 'application/json',
  };
  if (opts.prefer) headers.Prefer = opts.prefer;

  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/${path}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

  const text = await res.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!res.ok) {
    const errObj = json as Record<string, unknown> | null;
    const msg = String(errObj?.message || errObj?.error || `Supabase error (${res.status})`);
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return json;
}

export async function razorpayApiFetch(
  cfg: ServerConfig,
  path: string,
  opts: { method?: string; body?: unknown } = {}
) {
  const auth = btoa(`${cfg.razorpayKeyId}:${cfg.razorpayKeySecret}`);
  const res = await fetch(`https://api.razorpay.com/v1/${path}`, {
    method: opts.method || 'GET',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.description || data?.error?.reason || `Razorpay API error (${res.status})`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function verifyBearerUser(req: Request, cfg: ServerConfig) {
  const authHeader = (req.headers.get('authorization') || '').trim();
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

export async function verifyAdminJwt(req: Request, cfg: ServerConfig) {
  const user = await verifyBearerUser(req, cfg);
  if (!user?.id) {
    return { ok: false, status: 401, error: 'Authentication required.' };
  }
  const admins = (await supabaseAdminFetch(
    cfg,
    `admin_profiles?auth_user_id=eq.${encodeURIComponent(user.id)}&is_active=eq.true&select=id,email,full_name,user_roles!user_roles_user_id_fkey(is_active,role:roles(code,is_active))`
  ).catch(() => [])) as Array<{
    id: string;
    email: string;
    user_roles?: Array<{ is_active: boolean; role?: { is_active: boolean } }>;
  }>;

  const admin = admins?.[0];
  const hasRole = Boolean(admin?.user_roles?.some((ur) => ur.is_active && ur.role?.is_active));
  if (!admin || !hasRole) {
    return { ok: false, status: 403, error: 'Forbidden: active administrator role required.' };
  }
  return { ok: true, admin, user };
}

export async function sendTransactionalEmail(
  cfg: ServerConfig,
  opts: { to: string; subject: string; text: string; eventType: string; orderId?: string }
) {
  let status = 'logged';
  let summary = opts.text || opts.subject;

  if (cfg.resendApiKey && cfg.emailFrom && opts.to) {
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: cfg.emailFrom,
          to: [opts.to],
          subject: opts.subject,
          html: `<p>${opts.text}</p>`,
        }),
      });
      status = res.ok ? 'sent' : 'failed';
      if (!res.ok) summary = `${opts.subject} (Resend ${res.status})`;
    } catch {
      status = 'failed';
    }
  }

  await supabaseAdminFetch(cfg, 'notification_logs', {
    method: 'POST',
    body: {
      channel: 'email',
      recipient_type: 'customer',
      recipient_ref: opts.to || null,
      event_type: opts.eventType,
      subject: opts.subject,
      payload_summary: summary,
      status,
      order_id: opts.orderId || null,
    },
  }).catch(() => {});
}

export async function syncVerifiedRazorpayPayment(
  cfg: ServerConfig,
  opts: {
    order: Record<string, unknown>;
    rzpPayment: { id: string; order_id?: string; method?: string; status?: string };
    mode: string;
    sourceLabel: string;
    webhookEventId?: string | null;
  }
) {
  const { order, rzpPayment, mode, sourceLabel, webhookEventId = null } = opts;
  const orderId = String(order.id);
  const targetPaidStatus = mode === 'live' ? 'paid' : 'paid_test';
  const rzpMethod = rzpPayment.method ? `razorpay_${rzpPayment.method}` : 'razorpay';
  const nextOrderStatus = order.order_status === 'pending_review' ? 'confirmed' : String(order.order_status);

  if (order.payment_status !== targetPaidStatus || order.razorpay_payment_id !== rzpPayment.id) {
    await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(orderId)}`, {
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

  const existing = (await supabaseAdminFetch(
    cfg,
    `order_payment_records?order_id=eq.${encodeURIComponent(orderId)}&razorpay_payment_id=eq.${encodeURIComponent(rzpPayment.id)}&payment_status=eq.${encodeURIComponent(targetPaidStatus)}&select=id`
  ).catch(() => [])) as unknown[];

  if (!Array.isArray(existing) || existing.length === 0) {
    await supabaseAdminFetch(cfg, 'order_payment_records', {
      method: 'POST',
      body: {
        order_id: orderId,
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
        webhook_event_id: webhookEventId,
        metadata: { test_mode: mode === 'test', razorpay_status: rzpPayment.status },
      },
    });
  }

  if (order.order_status === 'pending_review') {
    await supabaseAdminFetch(cfg, 'order_status_history', {
      method: 'POST',
      body: {
        order_id: orderId,
        previous_status: 'pending_review',
        new_status: 'confirmed',
        reason: `Razorpay ${mode.toUpperCase()} payment verified (${rzpPayment.id})`,
      },
    }).catch(() => {});
  }

  if (order.coupon_code_snapshot && order.payment_status !== targetPaidStatus) {
    const coupons = (await supabaseAdminFetch(
      cfg,
      `coupons?code=eq.${encodeURIComponent(String(order.coupon_code_snapshot))}&select=id,used_count`
    ).catch(() => [])) as Array<{ id: string; used_count: number }>;
    if (coupons?.[0]) {
      await supabaseAdminFetch(cfg, `coupons?id=eq.${encodeURIComponent(coupons[0].id)}`, {
        method: 'PATCH',
        body: { used_count: Number(coupons[0].used_count || 0) + 1 },
      }).catch(() => {});
    }
  }

  if (order.customer_id) {
    const carts = (await supabaseAdminFetch(
      cfg,
      `carts?customer_id=eq.${encodeURIComponent(String(order.customer_id))}&select=id`
    ).catch(() => [])) as Array<{ id: string }>;
    for (const c of carts || []) {
      await supabaseAdminFetch(cfg, `cart_items?cart_id=eq.${encodeURIComponent(c.id)}`, {
        method: 'DELETE',
      }).catch(() => {});
    }
  }

  const invCfg = (await supabaseAdminFetch(
    cfg,
    'invoice_settings?singleton_key=eq.true&select=is_configured'
  ).catch(() => [])) as Array<{ is_configured: boolean }>;
  if (invCfg?.[0]?.is_configured) {
    await supabaseAdminFetch(cfg, 'rpc/generate_order_invoice', {
      method: 'POST',
      body: { p_order_id: orderId },
    }).catch(() => {});
  }

  if (order.customer_email_snapshot && order.payment_status !== targetPaidStatus) {
    await sendTransactionalEmail(cfg, {
      to: String(order.customer_email_snapshot),
      subject: `Yuva Mart — Order ${order.order_number} Confirmed`,
      text: `Your payment (${rzpPayment.id}) for order ${order.order_number} of ₹${order.grand_total_amount} has been verified.`,
      eventType: 'order.payment_confirmed',
      orderId,
    });
  }

  return { targetPaidStatus, nextOrderStatus, rzpMethod };
}
