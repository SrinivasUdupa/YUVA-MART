import {
  getCorsHeaders,
  getServerConfig,
  jsonResponse,
  razorpayApiFetch,
  sendTransactionalEmail,
  supabaseAdminFetch,
  validateRazorpayConfig,
  verifyAdminJwt,
} from '../_shared/razorpay.ts';

Deno.serve(async (req) => {
  const cfg = getServerConfig();
  const cors = getCorsHeaders(req, cfg);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405, cors);

  try {
    const auth = await verifyAdminJwt(req, cfg);
    if (!auth.ok || !auth.admin) return jsonResponse({ error: auth.error }, auth.status || 403, cors);

    const storeRows = (await supabaseAdminFetch(
      cfg,
      'store_settings?singleton_key=eq.true&select=razorpay_mode'
    ).catch(() => [])) as Array<{ razorpay_mode?: string }>;
    const cfgCheck = validateRazorpayConfig(cfg, storeRows?.[0]?.razorpay_mode || 'test');
    if (!cfgCheck.ok) return jsonResponse({ error: cfgCheck.message }, cfgCheck.status, cors);

    const body = await req.json().catch(() => ({}));
    const orderId = String(body.orderId || '').trim();
    const amountInr = Number(body.amountInr);
    const reason = String(body.reason || '').trim();
    if (!orderId || !reason) return jsonResponse({ error: 'orderId and refund reason are required.' }, 400, cors);

    const orders = (await supabaseAdminFetch(
      cfg,
      `orders?id=eq.${encodeURIComponent(orderId)}&select=id,order_number,payment_status,razorpay_order_id,razorpay_payment_id,grand_total_amount,customer_email_snapshot`
    )) as Array<Record<string, unknown>>;
    const order = orders?.[0];
    if (!order) return jsonResponse({ error: 'Order not found.' }, 404, cors);
    if (!order.razorpay_payment_id) return jsonResponse({ error: 'Order has no verified Razorpay Payment ID.' }, 400, cors);
    if (!['paid', 'paid_test', 'partially_refunded'].includes(String(order.payment_status))) {
      return jsonResponse({ error: `Cannot refund order in "${order.payment_status}" status.` }, 400, cors);
    }

    const targetInr = Number.isFinite(amountInr) && amountInr > 0 ? amountInr : Number(order.grand_total_amount);
    const amountPaise = Math.round(targetInr * 100);
    if (amountPaise < 100 || targetInr > Number(order.grand_total_amount)) {
      return jsonResponse({ error: 'Invalid refund amount.' }, 400, cors);
    }

    const rzpRefund = await razorpayApiFetch(cfg, `payments/${encodeURIComponent(String(order.razorpay_payment_id))}/refund`, {
      method: 'POST',
      body: { amount: amountPaise, notes: { order_number: order.order_number, reason } },
    });

    const prev = (await supabaseAdminFetch(
      cfg,
      `order_payment_records?order_id=eq.${encodeURIComponent(orderId)}&is_refund=eq.true&select=amount`
    ).catch(() => [])) as Array<{ amount: number }>;
    const total = prev.reduce((s, r) => s + Number(r.amount || 0), 0) + targetInr;
    const nextStatus = total >= Number(order.grand_total_amount || 0) ? 'refunded' : 'partially_refunded';

    await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      body: { payment_status: nextStatus },
    });

    await supabaseAdminFetch(cfg, 'order_payment_records', {
      method: 'POST',
      body: {
        order_id: orderId,
        payment_method_label: `Razorpay Refund (${cfgCheck.mode})`,
        payment_status: nextStatus,
        reference_number: rzpRefund.id,
        amount: targetInr,
        currency: 'INR',
        is_refund: true,
        reason,
        recorded_by: auth.admin.id,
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
      body: { p_order_id: orderId, p_refund_amount: targetInr, p_reason: reason },
    }).catch(() => {});

    if (order.customer_email_snapshot) {
      await sendTransactionalEmail(cfg, {
        to: String(order.customer_email_snapshot),
        subject: `Yuva Mart — Refund Initiated for Order ${order.order_number}`,
        text: `A refund of ₹${targetInr.toFixed(2)} (${rzpRefund.id}) has been initiated for order ${order.order_number}.`,
        eventType: 'refund.initiated',
        orderId,
      });
    }

    return jsonResponse({ refundId: rzpRefund.id, status: rzpRefund.status, paymentStatus: nextStatus, amountInr: targetInr }, 200, cors);
  } catch (err) {
    const e = err as Error & { status?: number };
    return jsonResponse({ error: e?.message || 'Refund failed.' }, e?.status || 500, cors);
  }
});
