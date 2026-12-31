import {
  applyCors,
  getServerConfig,
  razorpayApiFetch,
  readRawBody,
  supabaseAdminFetch,
  syncVerifiedRazorpayPayment,
  validateTestModeRazorpayConfig,
  verifyAdminJwt,
} from './_lib.js';

export default async function handler(req, res) {
  const cfg = getServerConfig();
  if (applyCors(req, res, cfg)) return;

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const authCheck = await verifyAdminJwt(req, cfg);
    if (!authCheck.ok) {
      return res.status(authCheck.status).json({ error: authCheck.error });
    }

    const storeRows = await supabaseAdminFetch(
      cfg,
      'store_settings?singleton_key=eq.true&select=razorpay_mode'
    ).catch(() => []);
    const storeMode = storeRows?.[0]?.razorpay_mode || 'test';
    const cfgCheck = validateTestModeRazorpayConfig(cfg, storeMode);
    if (!cfgCheck.ok) {
      return res.status(cfgCheck.status).json({ error: cfgCheck.message });
    }

    const raw = await readRawBody(req);
    const body = raw ? JSON.parse(raw) : {};
    const orderId = String(body.orderId || '').trim();
    if (!orderId) {
      return res.status(400).json({ error: 'orderId is required.' });
    }

    const orders = await supabaseAdminFetch(
      cfg,
      `orders?id=eq.${encodeURIComponent(orderId)}&select=id,customer_id,order_number,order_status,payment_status,razorpay_order_id,razorpay_payment_id,grand_total_amount,coupon_code_snapshot,customer_email_snapshot`
    );
    const order = Array.isArray(orders) ? orders[0] : null;
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    if (!order.razorpay_order_id) {
      return res.status(400).json({ error: 'Order has no Razorpay Order ID to reconcile.' });
    }

    const rzpPayments = await razorpayApiFetch(
      cfg,
      `orders/${encodeURIComponent(order.razorpay_order_id)}/payments`
    );
    const items = Array.isArray(rzpPayments?.items) ? rzpPayments.items : [];
    const captured = items.find((p) => p.status === 'captured');
    const authorized = items.find((p) => p.status === 'authorized');
    const failed = items.find((p) => p.status === 'failed');

    if (captured) {
      const synced = await syncVerifiedRazorpayPayment(cfg, {
        order,
        rzpPayment: captured,
        mode: cfgCheck.mode,
        sourceLabel: 'Admin Reconciliation',
      });
      return res.status(200).json({
        reconciled: true,
        paymentStatus: synced.targetPaidStatus,
        razorpayPaymentId: captured.id,
        message: `Synced captured payment ${captured.id}.`,
      });
    }

    if (authorized) {
      await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(order.id)}`, {
        method: 'PATCH',
        body: { payment_status: 'authorized', razorpay_payment_id: authorized.id },
      });
      return res.status(200).json({
        reconciled: true,
        paymentStatus: 'authorized',
        razorpayPaymentId: authorized.id,
        message: `Payment ${authorized.id} is authorized (awaiting capture).`,
      });
    }

    if (failed && !['paid', 'paid_test'].includes(order.payment_status)) {
      await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(order.id)}`, {
        method: 'PATCH',
        body: { payment_status: 'failed', razorpay_payment_id: failed.id },
      });
      return res.status(200).json({
        reconciled: true,
        paymentStatus: 'failed',
        razorpayPaymentId: failed.id,
        message: `Latest Razorpay attempt ${failed.id} failed.`,
      });
    }

    return res.status(200).json({
      reconciled: false,
      paymentStatus: order.payment_status,
      message: 'No completed or failed Razorpay payments found for this order yet.',
    });
  } catch (err) {
    return res.status(err.status || 500).json({ error: err?.message || 'Reconciliation failed.' });
  }
}
