import {
  getCorsHeaders,
  getServerConfig,
  jsonResponse,
  razorpayApiFetch,
  supabaseAdminFetch,
  syncVerifiedRazorpayPayment,
  validateRazorpayConfig,
  verifyCheckoutSignature,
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
    const razorpayOrderId = String(body.razorpay_order_id || '').trim();
    const razorpayPaymentId = String(body.razorpay_payment_id || '').trim();
    const razorpaySignature = String(body.razorpay_signature || '').trim();

    if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return jsonResponse({ verified: false, error: 'Missing required Razorpay verification fields.' }, 400, cors);
    }

    const orders = (await supabaseAdminFetch(
      cfg,
      `orders?id=eq.${encodeURIComponent(orderId)}&select=id,customer_id,order_number,order_status,payment_status,payment_mode,payment_method,razorpay_order_id,razorpay_payment_id,grand_total_amount,coupon_code_snapshot,customer_email_snapshot`
    )) as Array<Record<string, unknown>>;
    const order = orders?.[0];
    if (!order) return jsonResponse({ verified: false, error: 'Order not found.' }, 404, cors);

    const targetPaid = cfgCheck.mode === 'live' ? 'paid' : 'paid_test';
    if (order.payment_status === targetPaid && order.razorpay_payment_id === razorpayPaymentId) {
      return jsonResponse(
        {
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
        },
        200,
        cors
      );
    }

    if (order.razorpay_order_id && order.razorpay_order_id !== razorpayOrderId) {
      return jsonResponse({ verified: false, error: 'Razorpay order ID mismatch.' }, 400, cors);
    }

    const sigOk = await verifyCheckoutSignature(
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      cfg.razorpayKeySecret
    );
    if (!sigOk) {
      return jsonResponse({ verified: false, error: 'Invalid payment signature.' }, 400, cors);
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
        await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(orderId)}`, {
          method: 'PATCH',
          body: { payment_status: 'authorized', razorpay_payment_id: razorpayPaymentId },
        }).catch(() => {});
        return jsonResponse({ verified: false, pendingCapture: true, error: 'Payment authorized, awaiting capture.' }, 202, cors);
      }
      return jsonResponse({ verified: false, error: 'Payment amount, currency, or status mismatch.' }, 400, cors);
    }

    const synced = await syncVerifiedRazorpayPayment(cfg, {
      order,
      rzpPayment,
      mode: cfgCheck.mode || 'test',
      sourceLabel: 'Edge Function Callback',
    });

    return jsonResponse(
      {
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
      },
      200,
      cors
    );
  } catch (err) {
    const e = err as Error & { status?: number };
    return jsonResponse({ verified: false, error: e?.message || 'Verification failed.' }, e?.status || 500, cors);
  }
});
