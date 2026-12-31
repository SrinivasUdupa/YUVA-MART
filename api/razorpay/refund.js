import {
  applyCors,
  getServerConfig,
  razorpayApiFetch,
  readRawBody,
  sendTransactionalEmail,
  supabaseAdminFetch,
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
    const amountInr = Number(body.amountInr);
    const reason = String(body.reason || '').trim();

    if (!orderId || !reason) {
      return res.status(400).json({ error: 'orderId and refund reason are required.' });
    }

    const orders = await supabaseAdminFetch(
      cfg,
      `orders?id=eq.${encodeURIComponent(orderId)}&select=id,order_number,payment_status,payment_mode,razorpay_order_id,razorpay_payment_id,grand_total_amount,customer_email_snapshot`
    );
    const order = Array.isArray(orders) ? orders[0] : null;
    if (!order) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    if (!order.razorpay_payment_id) {
      return res.status(400).json({ error: 'Order does not have a verified Razorpay Payment ID.' });
    }
    if (!['paid', 'paid_test', 'partially_refunded'].includes(order.payment_status)) {
      return res.status(400).json({ error: `Cannot refund an order in "${order.payment_status}" status.` });
    }

    const targetInr = Number.isFinite(amountInr) && amountInr > 0 ? amountInr : Number(order.grand_total_amount);
    const amountPaise = Math.round(targetInr * 100);
    if (amountPaise < 100 || targetInr > Number(order.grand_total_amount)) {
      return res.status(400).json({ error: 'Invalid refund amount.' });
    }

    const rzpRefund = await razorpayApiFetch(
      cfg,
      `payments/${encodeURIComponent(order.razorpay_payment_id)}/refund`,
      {
        method: 'POST',
        body: {
          amount: amountPaise,
          notes: { order_number: order.order_number, reason },
        },
      }
    );

    const prevRefunds = await supabaseAdminFetch(
      cfg,
      `order_payment_records?order_id=eq.${encodeURIComponent(order.id)}&is_refund=eq.true&select=amount`
    ).catch(() => []);
    const totalRefunded =
      (prevRefunds || []).reduce((s, r) => s + Number(r.amount || 0), 0) + targetInr;
    const nextStatus = totalRefunded >= Number(order.grand_total_amount || 0) ? 'refunded' : 'partially_refunded';

    await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(order.id)}`, {
      method: 'PATCH',
      body: { payment_status: nextStatus },
    });

    await supabaseAdminFetch(cfg, 'order_payment_records', {
      method: 'POST',
      body: {
        order_id: order.id,
        payment_method_label: `Razorpay Refund (${cfgCheck.mode})`,
        payment_status: nextStatus,
        reference_number: rzpRefund.id,
        amount: targetInr,
        currency: 'INR',
        is_refund: true,
        reason,
        recorded_by: authCheck.admin.id,
        payment_mode: cfgCheck.mode,
        payment_method: 'razorpay',
        gateway_provider: cfgCheck.mode === 'live' ? 'razorpay_live' : 'razorpay_test',
        razorpay_order_id: order.razorpay_order_id,
        razorpay_payment_id: order.razorpay_payment_id,
        razorpay_signature_verified: true,
        metadata: { refund_id: rzpRefund.id, razorpay_refund_status: rzpRefund.status },
      },
    });

    await supabaseAdminFetch(cfg, 'rpc/generate_credit_note', {
      method: 'POST',
      body: { p_order_id: order.id, p_refund_amount: targetInr, p_reason: reason },
    }).catch(() => {});

    await supabaseAdminFetch(cfg, 'audit_logs', {
      method: 'POST',
      body: {
        actor_id: authCheck.admin.id,
        actor_email: authCheck.admin.email,
        action: 'order.razorpay_refund',
        entity_table: 'orders',
        entity_id: order.id,
        summary: `Initiated Razorpay refund ₹${targetInr.toFixed(2)} (${rzpRefund.id}) for ${order.order_number}`,
        metadata: { reason, refund_id: rzpRefund.id, status: rzpRefund.status },
      },
    }).catch(() => {});

    if (order.customer_email_snapshot) {
      await sendTransactionalEmail(cfg, {
        to: order.customer_email_snapshot,
        subject: `Yuva Mart — Refund Initiated for Order ${order.order_number}`,
        text: `A refund of ₹${targetInr.toFixed(2)} (${rzpRefund.id}) has been initiated for order ${order.order_number}.`,
        eventType: 'refund.initiated',
        orderId: order.id,
      });
    }

    return res.status(200).json({
      refundId: rzpRefund.id,
      status: rzpRefund.status,
      paymentStatus: nextStatus,
      amountInr: targetInr,
    });
  } catch (err) {
    return res.status(err.status || 500).json({ error: err?.message || 'Refund failed.' });
  }
}
