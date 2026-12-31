import {
  applyCors,
  getServerConfig,
  razorpayApiFetch,
  readRawBody,
  supabaseAdminFetch,
  validateTestModeRazorpayConfig,
  verifyBearerUser,
} from './_lib.js';

export default async function handler(req, res) {
  const cfg = getServerConfig();
  if (applyCors(req, res, cfg)) return;

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const storeRows = cfg.supabaseUrl && cfg.supabaseServiceKey
      ? await supabaseAdminFetch(cfg, 'store_settings?singleton_key=eq.true&select=razorpay_mode').catch(() => [])
      : [];
    const storeMode = storeRows?.[0]?.razorpay_mode || 'test';

    const cfgCheck = validateTestModeRazorpayConfig(cfg, storeMode);
    if (!cfgCheck.ok) {
      return res.status(cfgCheck.status).json({ error: cfgCheck.message });
    }

    const raw = await readRawBody(req);
    const body = raw ? JSON.parse(raw) : {};
    const orderId = String(body.orderId || '').trim();
    const orderNumber = String(body.orderNumber || '').trim();

    if (!orderId) {
      return res.status(400).json({ error: 'orderId is required.' });
    }

    const orders = await supabaseAdminFetch(
      cfg,
      `orders?id=eq.${encodeURIComponent(orderId)}&select=id,order_number,customer_id,grand_total_amount,currency,payment_status,payment_method,razorpay_order_id,customer:customers(auth_user_id)`
    );
    const order = Array.isArray(orders) ? orders[0] : null;

    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    if (orderNumber && order.order_number !== orderNumber) {
      return res.status(403).json({ error: 'Order reference mismatch.' });
    }

    // Enforce ownership when order belongs to a registered customer
    const ownerAuthId = order.customer?.auth_user_id || null;
    if (ownerAuthId) {
      const caller = await verifyBearerUser(req, cfg);
      if (!caller || caller.id !== ownerAuthId) {
        return res.status(403).json({ error: 'Unauthorized: you do not own this order.' });
      }
    }

    if (order.payment_status === 'paid' || order.payment_status === 'paid_test') {
      return res.status(409).json({
        error: 'This order has already been paid.',
        orderId: order.id,
        orderNumber: order.order_number,
        paymentStatus: order.payment_status,
      });
    }

    const amountPaise = Math.round(Number(order.grand_total_amount || 0) * 100);
    if (!Number.isFinite(amountPaise) || amountPaise < 100) {
      return res.status(400).json({ error: 'Order amount must be at least ₹1.00 for Razorpay checkout.' });
    }

    const rzpOrder = await razorpayApiFetch(cfg, 'orders', {
      method: 'POST',
      body: {
        amount: amountPaise,
        currency: 'INR',
        receipt: order.order_number,
        notes: {
          yuva_mart_order_id: order.id,
          order_number: order.order_number,
          payment_mode: cfgCheck.mode,
        },
      },
    });

    await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(order.id)}`, {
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

    return res.status(200).json({
      keyId: cfg.razorpayKeyId,
      razorpayOrderId: rzpOrder.id,
      amountPaise: rzpOrder.amount,
      currency: rzpOrder.currency,
      orderId: order.id,
      orderNumber: order.order_number,
      merchantName: 'YUVA MART',
      mode: cfgCheck.mode,
    });
  } catch (err) {
    return res.status(err.status || 500).json({
      error: err?.message || 'Failed to create Razorpay order.',
    });
  }
}
