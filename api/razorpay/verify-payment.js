import {
  applyCors,
  getServerConfig,
  razorpayApiFetch,
  readRawBody,
  sendTransactionalEmail,
  supabaseAdminFetch,
  validateTestModeRazorpayConfig,
  verifyRazorpayCheckoutSignature,
} from './_lib.js';

async function recordFailedAttempt(cfg, order, { razorpayOrderId, razorpayPaymentId, reason, mode = 'test' }) {
  if (!order || order.payment_status === 'paid' || order.payment_status === 'paid_test') return;

  await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(order.id)}`, {
    method: 'PATCH',
    body: {
      payment_status: 'failed',
      payment_mode: mode,
      razorpay_payment_id: razorpayPaymentId || order.razorpay_payment_id || null,
    },
  });

  await supabaseAdminFetch(cfg, 'order_payment_records', {
    method: 'POST',
    body: {
      order_id: order.id,
      payment_method_label: `Razorpay (${mode}) - Failed`,
      payment_status: 'failed',
      reference_number: razorpayPaymentId || razorpayOrderId || order.order_number,
      amount: Number(order.grand_total_amount || 0),
      currency: 'INR',
      is_refund: false,
      reason,
      notes: 'Server payment verification failed',
      payment_mode: mode,
      payment_method: 'razorpay',
      gateway_provider: mode === 'live' ? 'razorpay_live' : 'razorpay_test',
      razorpay_order_id: razorpayOrderId || null,
      razorpay_payment_id: razorpayPaymentId || null,
      razorpay_signature_verified: false,
      metadata: { test_mode: mode === 'test', verified: false },
    },
  });

  if (order.customer_email_snapshot) {
    await sendTransactionalEmail(cfg, {
      to: order.customer_email_snapshot,
      subject: `Yuva Mart — Payment Failed for Order ${order.order_number}`,
      text: `Your payment attempt for order ${order.order_number} could not be verified (${reason}). You can retry payment from your account or checkout.`,
      eventType: 'payment.failed',
      orderId: order.id,
    });
  }
}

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
    const razorpayOrderId = String(body.razorpay_order_id || '').trim();
    const razorpayPaymentId = String(body.razorpay_payment_id || '').trim();
    const razorpaySignature = String(body.razorpay_signature || '').trim();

    if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({
        verified: false,
        error: 'Missing required Razorpay verification fields.',
      });
    }

    const orders = await supabaseAdminFetch(
      cfg,
      `orders?id=eq.${encodeURIComponent(orderId)}&select=id,customer_id,order_number,order_status,payment_status,payment_mode,payment_method,razorpay_order_id,razorpay_payment_id,grand_total_amount,coupon_code_snapshot,customer_email_snapshot`
    );
    const order = Array.isArray(orders) ? orders[0] : null;

    if (!order) {
      return res.status(404).json({ verified: false, error: 'Order not found.' });
    }

    const targetPaidStatus = cfgCheck.mode === 'live' ? 'paid' : 'paid_test';

    if (order.payment_status === targetPaidStatus && order.razorpay_payment_id === razorpayPaymentId) {
      return res.status(200).json({
        verified: true,
        idempotent: true,
        orderId: order.id,
        orderNumber: order.order_number,
        orderStatus: order.order_status,
        paymentStatus: order.payment_status,
        paymentMode: order.payment_mode,
        paymentMethod: order.payment_method,
        razorpayOrderId: order.razorpay_order_id,
        razorpayPaymentId: order.razorpay_payment_id,
        amount: order.grand_total_amount,
      });
    }

    if (order.razorpay_order_id && order.razorpay_order_id !== razorpayOrderId) {
      await recordFailedAttempt(cfg, order, {
        razorpayOrderId,
        razorpayPaymentId,
        reason: 'Razorpay order_id mismatch',
        mode: cfgCheck.mode,
      });
      return res.status(400).json({ verified: false, error: 'Razorpay order ID mismatch.' });
    }

    const sigValid = verifyRazorpayCheckoutSignature({
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      keySecret: cfg.razorpayKeySecret,
    });

    if (!sigValid) {
      await recordFailedAttempt(cfg, order, {
        razorpayOrderId,
        razorpayPaymentId,
        reason: 'Invalid Razorpay HMAC-SHA256 payment signature',
        mode: cfgCheck.mode,
      });
      return res.status(400).json({ verified: false, error: 'Invalid payment signature.' });
    }

    const rzpPayment = await razorpayApiFetch(cfg, `payments/${encodeURIComponent(razorpayPaymentId)}`);
    const expectedPaise = Math.round(Number(order.grand_total_amount || 0) * 100);

    if (
      rzpPayment.order_id !== razorpayOrderId ||
      rzpPayment.currency !== 'INR' ||
      Number(rzpPayment.amount) !== expectedPaise ||
      !['captured', 'authorized'].includes(rzpPayment.status)
    ) {
      await recordFailedAttempt(cfg, order, {
        razorpayOrderId,
        razorpayPaymentId,
        reason: `Razorpay payment validation failed (status=${rzpPayment.status}, amount=${rzpPayment.amount})`,
        mode: cfgCheck.mode,
      });
      return res.status(400).json({
        verified: false,
        error: 'Payment amount, currency, or status did not match the server order.',
      });
    }

    const rzpMethod = rzpPayment.method ? `razorpay_${rzpPayment.method}` : 'razorpay';
    const nextOrderStatus = order.order_status === 'pending_review' ? 'confirmed' : order.order_status;

    await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(order.id)}`, {
      method: 'PATCH',
      body: {
        payment_status: targetPaidStatus,
        order_status: nextOrderStatus,
        payment_mode: cfgCheck.mode,
        payment_method: rzpMethod,
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        transaction_reference: razorpayPaymentId,
      },
    });

    await supabaseAdminFetch(cfg, 'order_payment_records', {
      method: 'POST',
      body: {
        order_id: order.id,
        payment_method_label: `Razorpay ${cfgCheck.mode === 'live' ? 'Live' : 'Test'} (${rzpPayment.method || 'online'})`,
        payment_status: targetPaidStatus,
        reference_number: razorpayPaymentId,
        amount: Number(order.grand_total_amount || 0),
        currency: 'INR',
        is_refund: false,
        reason: `Razorpay ${cfgCheck.mode.toUpperCase()} payment verified via HMAC-SHA256 & Payments API`,
        notes: `Razorpay order ${razorpayOrderId}`,
        payment_mode: cfgCheck.mode,
        payment_method: rzpMethod,
        gateway_provider: cfgCheck.mode === 'live' ? 'razorpay_live' : 'razorpay_test',
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        razorpay_signature_verified: true,
        metadata: {
          test_mode: cfgCheck.mode === 'test',
          razorpay_status: rzpPayment.status,
          razorpay_method: rzpPayment.method || null,
        },
      },
    });

    if (order.order_status === 'pending_review') {
      await supabaseAdminFetch(cfg, 'order_status_history', {
        method: 'POST',
        body: {
          order_id: order.id,
          previous_status: 'pending_review',
          new_status: 'confirmed',
          reason: `Razorpay ${cfgCheck.mode.toUpperCase()} payment verified (${razorpayPaymentId})`,
        },
      });
    }

    // Increment coupon used_count once on first successful verification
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

    // Clear authenticated customer's DB cart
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

    // Generate immutable invoice if invoice_settings is configured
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

    if (order.customer_email_snapshot) {
      await sendTransactionalEmail(cfg, {
        to: order.customer_email_snapshot,
        subject: `Yuva Mart — Order ${order.order_number} Confirmed`,
        text: `Thank you for shopping with Yuva Mart! Your payment (${razorpayPaymentId}) for order ${order.order_number} of ₹${order.grand_total_amount} has been verified.`,
        eventType: 'order.payment_confirmed',
        orderId: order.id,
      });
    }

    return res.status(200).json({
      verified: true,
      orderId: order.id,
      orderNumber: order.order_number,
      orderStatus: nextOrderStatus,
      paymentStatus: targetPaidStatus,
      paymentMode: cfgCheck.mode,
      paymentMethod: rzpMethod,
      razorpayOrderId,
      razorpayPaymentId,
      amount: order.grand_total_amount,
    });
  } catch (err) {
    return res.status(err.status || 500).json({
      verified: false,
      error: err?.message || 'Payment verification failed.',
    });
  }
}
