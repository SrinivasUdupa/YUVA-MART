import {
  getCorsHeaders,
  getServerConfig,
  jsonResponse,
  razorpayApiFetch,
  supabaseAdminFetch,
  syncVerifiedRazorpayPayment,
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
    if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status || 403, cors);

    const storeRows = (await supabaseAdminFetch(
      cfg,
      'store_settings?singleton_key=eq.true&select=razorpay_mode'
    ).catch(() => [])) as Array<{ razorpay_mode?: string }>;
    const cfgCheck = validateRazorpayConfig(cfg, storeRows?.[0]?.razorpay_mode || 'test');
    if (!cfgCheck.ok) return jsonResponse({ error: cfgCheck.message }, cfgCheck.status, cors);

    const body = await req.json().catch(() => ({}));
    const orderId = String(body.orderId || '').trim();
    if (!orderId) return jsonResponse({ error: 'orderId is required.' }, 400, cors);

    const orders = (await supabaseAdminFetch(
      cfg,
      `orders?id=eq.${encodeURIComponent(orderId)}&select=id,customer_id,order_number,order_status,payment_status,razorpay_order_id,razorpay_payment_id,grand_total_amount,coupon_code_snapshot,customer_email_snapshot`
    )) as Array<Record<string, unknown>>;
    const order = orders?.[0];
    if (!order) return jsonResponse({ error: 'Order not found.' }, 404, cors);
    if (!order.razorpay_order_id) return jsonResponse({ error: 'Order has no Razorpay Order ID.' }, 400, cors);

    const rzpPayments = await razorpayApiFetch(cfg, `orders/${encodeURIComponent(String(order.razorpay_order_id))}/payments`);
    const items = (Array.isArray(rzpPayments?.items) ? rzpPayments.items : []) as Array<{
      id: string;
      order_id?: string;
      method?: string;
      status: string;
    }>;
    const captured = items.find((p) => p.status === 'captured');
    const authorized = items.find((p) => p.status === 'authorized');
    const failed = items.find((p) => p.status === 'failed');

    if (captured) {
      const synced = await syncVerifiedRazorpayPayment(cfg, {
        order,
        rzpPayment: captured,
        mode: cfgCheck.mode || 'test',
        sourceLabel: 'Admin Reconciliation',
      });
      return jsonResponse({ reconciled: true, paymentStatus: synced.targetPaidStatus, razorpayPaymentId: captured.id, message: `Synced captured payment ${captured.id}.` }, 200, cors);
    }

    if (authorized) {
      await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        body: { payment_status: 'authorized', razorpay_payment_id: authorized.id },
      });
      return jsonResponse({ reconciled: true, paymentStatus: 'authorized', razorpayPaymentId: authorized.id, message: `Payment ${authorized.id} is authorized.` }, 200, cors);
    }

    if (failed && !['paid', 'paid_test'].includes(String(order.payment_status))) {
      await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        body: { payment_status: 'failed', razorpay_payment_id: failed.id },
      });
      return jsonResponse({ reconciled: true, paymentStatus: 'failed', razorpayPaymentId: failed.id, message: `Latest attempt ${failed.id} failed.` }, 200, cors);
    }

    return jsonResponse({ reconciled: false, paymentStatus: order.payment_status, message: 'No completed or failed payments found yet.' }, 200, cors);
  } catch (err) {
    const e = err as Error & { status?: number };
    return jsonResponse({ error: e?.message || 'Reconciliation failed.' }, e?.status || 500, cors);
  }
});
