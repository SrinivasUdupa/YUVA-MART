import {
  getCorsHeaders,
  getServerConfig,
  jsonResponse,
  razorpayApiFetch,
  supabaseAdminFetch,
  validateRazorpayConfig,
  verifyBearerUser,
} from '../_shared/razorpay.ts';

Deno.serve(async (req) => {
  const cfg = getServerConfig();
  const cors = getCorsHeaders(req, cfg);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, cors);

  try {
    const storeRows = (await supabaseAdminFetch(
      cfg,
      'store_settings?singleton_key=eq.true&select=razorpay_mode'
    ).catch(() => [])) as Array<{ razorpay_mode?: string }>;
    const cfgCheck = validateRazorpayConfig(cfg, storeRows?.[0]?.razorpay_mode || 'test');
    if (!cfgCheck.ok) return jsonResponse({ error: cfgCheck.message }, cfgCheck.status, cors);

    const body = await req.json().catch(() => ({}));
    const orderId = String(body.orderId || '').trim();
    const orderNumber = String(body.orderNumber || '').trim();
    if (!orderId) return jsonResponse({ error: 'orderId is required.' }, 400, cors);

    const orders = (await supabaseAdminFetch(
      cfg,
      `orders?id=eq.${encodeURIComponent(orderId)}&select=id,order_number,customer_id,grand_total_amount,currency,payment_status,customer:customers(auth_user_id)`
    )) as Array<Record<string, unknown> & { customer?: { auth_user_id?: string } }>;
    const order = orders?.[0];
    if (!order) return jsonResponse({ error: 'Order not found.' }, 404, cors);
    if (orderNumber && order.order_number !== orderNumber) {
      return jsonResponse({ error: 'Order reference mismatch.' }, 403, cors);
    }

    const ownerAuthId = order.customer?.auth_user_id || null;
    if (ownerAuthId) {
      const caller = await verifyBearerUser(req, cfg);
      if (!caller || caller.id !== ownerAuthId) {
        return jsonResponse({ error: 'Unauthorized: you do not own this order.' }, 403, cors);
      }
    }

    if (order.payment_status === 'paid' || order.payment_status === 'paid_test') {
      return jsonResponse({ error: 'This order has already been paid.' }, 409, cors);
    }

    const amountPaise = Math.round(Number(order.grand_total_amount || 0) * 100);
    if (!Number.isFinite(amountPaise) || amountPaise < 100) {
      return jsonResponse({ error: 'Order amount must be at least ₹1.00.' }, 400, cors);
    }

    const rzpOrder = await razorpayApiFetch(cfg, 'orders', {
      method: 'POST',
      body: {
        amount: amountPaise,
        currency: 'INR',
        receipt: order.order_number,
        notes: { yuva_mart_order_id: order.id, order_number: order.order_number, payment_mode: cfgCheck.mode },
      },
    });

    await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(String(order.id))}`, {
      method: 'PATCH',
      body: {
        razorpay_order_id: rzpOrder.id,
        payment_mode: cfgCheck.mode,
        payment_method: 'razorpay',
        payment_status: 'pending',
      },
    });

    await supabaseAdminFetch(cfg, 'order_payment_records', {
      method: 'POST',
      body: {
        order_id: order.id,
        payment_method_label: `Razorpay ${cfgCheck.mode === 'live' ? 'Live' : 'Test'} (Attempt)`,
        payment_status: 'pending',
        reference_number: rzpOrder.id,
        amount: Number(order.grand_total_amount || 0),
        currency: 'INR',
        is_refund: false,
        reason: 'Razorpay order created; awaiting customer checkout completion',
        payment_mode: cfgCheck.mode,
        payment_method: 'razorpay',
        gateway_provider: cfgCheck.mode === 'live' ? 'razorpay_live' : 'razorpay_test',
        razorpay_order_id: rzpOrder.id,
        razorpay_signature_verified: false,
        metadata: { test_mode: cfgCheck.mode === 'test', attempt: true },
      },
    }).catch(() => {});

    return jsonResponse(
      {
        keyId: cfg.razorpayKeyId,
        razorpayOrderId: rzpOrder.id,
        amountPaise: rzpOrder.amount,
        currency: rzpOrder.currency,
        orderId: order.id,
        orderNumber: order.order_number,
        merchantName: 'YUVA MART',
        mode: cfgCheck.mode,
      },
      200,
      cors
    );
  } catch (err) {
    const e = err as Error & { status?: number };
    return jsonResponse({ error: e?.message || 'Failed to create Razorpay order.' }, e?.status || 500, cors);
  }
});
