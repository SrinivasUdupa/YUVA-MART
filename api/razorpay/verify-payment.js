import {
  applyCors,
  getServerConfig,
  razorpayApiFetch,
  readRawBody,
  sendTransactionalEmail,
  supabaseAdminFetch,
  syncVerifiedRazorpayPayment,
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
      rzpPayment.status !== 'captured'
    ) {
      if (rzpPayment.status === 'authorized' && rzpPayment.order_id === razorpayOrderId) {
        await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(order.id)}`, {
          method: 'PATCH',
          body: {
            payment_status: 'authorized',
            razorpay_payment_id: razorpayPaymentId,
          },
        }).catch(() => {});
        return res.status(202).json({
          verified: false,
          pendingCapture: true,
          error: 'Payment is authorized and awaiting capture confirmation from Razorpay.',
        });
      }

      await recordFailedAttempt(cfg, order, {
        razorpayOrderId,
        razorpayPaymentId,
        reason: `Razorpay payment validation failed (status=${rzpPayment.status}, amount=${rzpPayment.amount})`,
        mode: cfgCheck.mode,
      });
      return res.status(400).json({
        verified: false,
        error: 'Payment amount, currency, or capture status did not match the server order.',
      });
    }

    const synced = await syncVerifiedRazorpayPayment(cfg, {
      order,
      rzpPayment,
      mode: cfgCheck.mode,
      sourceLabel: 'Checkout Callback',
    });

    return res.status(200).json({
      verified: true,
      orderId: order.id,
      orderNumber: order.order_number,
      orderStatus: synced.nextOrderStatus,
      paymentStatus: synced.targetPaidStatus,
      paymentMode: cfgCheck.mode,
      paymentMethod: synced.rzpMethod,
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
