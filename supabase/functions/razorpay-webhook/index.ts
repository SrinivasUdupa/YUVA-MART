import {
  getServerConfig,
  jsonResponse,
  sendTransactionalEmail,
  supabaseAdminFetch,
  syncVerifiedRazorpayPayment,
  validateRazorpayConfig,
  verifyWebhookSignature,
} from '../_shared/razorpay.ts';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const cfg = getServerConfig();
  const storeRows = (await supabaseAdminFetch(
    cfg,
    'store_settings?singleton_key=eq.true&select=razorpay_mode'
  ).catch(() => [])) as Array<{ razorpay_mode?: string }>;
  const cfgCheck = validateRazorpayConfig(cfg, storeRows?.[0]?.razorpay_mode || 'test');
  if (!cfgCheck.ok) return jsonResponse({ error: cfgCheck.message }, cfgCheck.status);

  if (!cfg.razorpayWebhookSecret) {
    return jsonResponse({ error: 'RAZORPAY_WEBHOOK_SECRET is not configured.' }, 503);
  }

  try {
    const rawBody = await req.text();
    const signature = req.headers.get('x-razorpay-signature') || '';
    const eventId = (req.headers.get('x-razorpay-event-id') || '').trim();

    const valid = await verifyWebhookSignature(rawBody, signature, cfg.razorpayWebhookSecret);
    if (!valid) return jsonResponse({ error: 'Invalid Razorpay webhook signature.' }, 400);

    if (eventId) {
      const dup = (await supabaseAdminFetch(
        cfg,
        `order_payment_records?webhook_event_id=eq.${encodeURIComponent(eventId)}&select=id`
      )) as unknown[];
      if (Array.isArray(dup) && dup.length > 0) {
        return jsonResponse({ received: true, duplicate: true }, 200);
      }
    }

    const payload = JSON.parse(rawBody);
    const event = payload?.event || '';
    const paymentEntity = payload?.payload?.payment?.entity || {};
    const orderEntity = payload?.payload?.order?.entity || {};
    const refundEntity = payload?.payload?.refund?.entity || {};

    const razorpayOrderId = paymentEntity.order_id || orderEntity.id || null;
    const razorpayPaymentId = paymentEntity.id || refundEntity.payment_id || null;

    let order: Record<string, unknown> | null = null;
    if (razorpayOrderId) {
      const list = (await supabaseAdminFetch(
        cfg,
        `orders?razorpay_order_id=eq.${encodeURIComponent(razorpayOrderId)}&select=id,customer_id,order_number,order_status,payment_status,razorpay_order_id,razorpay_payment_id,grand_total_amount,coupon_code_snapshot,customer_email_snapshot`
      )) as Array<Record<string, unknown>>;
      order = list?.[0] || null;
    } else if (razorpayPaymentId) {
      const list = (await supabaseAdminFetch(
        cfg,
        `orders?razorpay_payment_id=eq.${encodeURIComponent(razorpayPaymentId)}&select=id,customer_id,order_number,order_status,payment_status,razorpay_order_id,razorpay_payment_id,grand_total_amount,coupon_code_snapshot,customer_email_snapshot`
      )) as Array<Record<string, unknown>>;
      order = list?.[0] || null;
    }

    if (!order) return jsonResponse({ received: true, ignored: 'Order not found' }, 200);

    if (event === 'payment.authorized') {
      if (!['paid', 'paid_test', 'refunded', 'partially_refunded'].includes(String(order.payment_status))) {
        await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(String(order.id))}`, {
          method: 'PATCH',
          body: { payment_status: 'authorized', razorpay_payment_id: razorpayPaymentId || order.razorpay_payment_id },
        });
      }
      await supabaseAdminFetch(cfg, 'order_payment_records', {
        method: 'POST',
        body: {
          order_id: order.id,
          payment_method_label: 'Razorpay Webhook (payment.authorized)',
          payment_status: 'authorized',
          reference_number: razorpayPaymentId || razorpayOrderId,
          amount: Number(order.grand_total_amount || 0),
          currency: 'INR',
          is_refund: false,
          reason: 'Payment authorized; awaiting capture',
          payment_mode: cfgCheck.mode,
          payment_method: paymentEntity.method ? `razorpay_${paymentEntity.method}` : 'razorpay',
          gateway_provider: cfgCheck.mode === 'live' ? 'razorpay_live' : 'razorpay_test',
          razorpay_order_id: razorpayOrderId,
          razorpay_payment_id: razorpayPaymentId,
          razorpay_signature_verified: true,
          webhook_event_id: eventId || null,
          metadata: { webhook_event: event },
        },
      });
    } else if (event === 'payment.captured' || event === 'order.paid') {
      await syncVerifiedRazorpayPayment(cfg, {
        order,
        rzpPayment: {
          id: razorpayPaymentId || String(order.razorpay_payment_id),
          order_id: razorpayOrderId || String(order.razorpay_order_id),
          method: paymentEntity.method || 'online',
          status: paymentEntity.status || 'captured',
        },
        mode: cfgCheck.mode || 'test',
        sourceLabel: `Webhook (${event})`,
        webhookEventId: eventId || null,
      });
    } else if (event === 'payment.failed') {
      if (!['paid', 'paid_test', 'refunded', 'partially_refunded'].includes(String(order.payment_status))) {
        await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(String(order.id))}`, {
          method: 'PATCH',
          body: { payment_status: 'failed', razorpay_payment_id: razorpayPaymentId || null },
        });
      }
      await supabaseAdminFetch(cfg, 'order_payment_records', {
        method: 'POST',
        body: {
          order_id: order.id,
          payment_method_label: 'Razorpay Webhook (payment.failed)',
          payment_status: 'failed',
          reference_number: razorpayPaymentId || razorpayOrderId,
          amount: Number(order.grand_total_amount || 0),
          currency: 'INR',
          is_refund: false,
          reason: paymentEntity.error_description || 'Razorpay payment failed webhook',
          payment_mode: cfgCheck.mode,
          payment_method: 'razorpay',
          gateway_provider: cfgCheck.mode === 'live' ? 'razorpay_live' : 'razorpay_test',
          razorpay_order_id: razorpayOrderId,
          razorpay_payment_id: razorpayPaymentId,
          razorpay_signature_verified: true,
          webhook_event_id: eventId || null,
          metadata: { webhook_event: event },
        },
      });
    } else if (event === 'refund.processed') {
      const refundInr = Math.round(Number(refundEntity.amount || 0)) / 100;
      const prev = (await supabaseAdminFetch(
        cfg,
        `order_payment_records?order_id=eq.${encodeURIComponent(String(order.id))}&is_refund=eq.true&select=amount,reference_number`
      ).catch(() => [])) as Array<{ amount: number; reference_number: string }>;
      const already = prev.some((r) => r.reference_number === refundEntity.id);
      const total = prev.reduce((s, r) => s + Number(r.amount || 0), 0) + (already ? 0 : refundInr);
      const nextStatus = total >= Number(order.grand_total_amount || 0) ? 'refunded' : 'partially_refunded';

      await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(String(order.id))}`, {
        method: 'PATCH',
        body: { payment_status: nextStatus },
      });
      if (!already) {
        await supabaseAdminFetch(cfg, 'order_payment_records', {
          method: 'POST',
          body: {
            order_id: order.id,
            payment_method_label: 'Razorpay Webhook (refund.processed)',
            payment_status: nextStatus,
            reference_number: refundEntity.id || razorpayPaymentId,
            amount: refundInr,
            currency: 'INR',
            is_refund: true,
            reason: refundEntity.notes?.reason || 'Razorpay refund processed',
            payment_mode: cfgCheck.mode,
            payment_method: 'razorpay',
            gateway_provider: cfgCheck.mode === 'live' ? 'razorpay_live' : 'razorpay_test',
            razorpay_order_id: order.razorpay_order_id,
            razorpay_payment_id: razorpayPaymentId,
            razorpay_signature_verified: true,
            webhook_event_id: eventId || null,
            metadata: { webhook_event: event, refund_id: refundEntity.id },
          },
        });
      }
      if (order.customer_email_snapshot) {
        await sendTransactionalEmail(cfg, {
          to: String(order.customer_email_snapshot),
          subject: `Yuva Mart — Refund Processed for Order ${order.order_number}`,
          text: `Your refund of ₹${refundInr.toFixed(2)} (${refundEntity.id}) for order ${order.order_number} has been processed.`,
          eventType: 'refund.processed',
          orderId: String(order.id),
        });
      }
    } else if (event === 'refund.failed') {
      await supabaseAdminFetch(cfg, 'order_payment_records', {
        method: 'POST',
        body: {
          order_id: order.id,
          payment_method_label: 'Razorpay Webhook (refund.failed)',
          payment_status: 'failed',
          reference_number: refundEntity.id || razorpayPaymentId || order.order_number,
          amount: Math.round(Number(refundEntity.amount || 0)) / 100,
          currency: 'INR',
          is_refund: true,
          reason: 'Razorpay refund failed',
          payment_mode: cfgCheck.mode,
          payment_method: 'razorpay',
          gateway_provider: cfgCheck.mode === 'live' ? 'razorpay_live' : 'razorpay_test',
          razorpay_order_id: order.razorpay_order_id,
          razorpay_payment_id: razorpayPaymentId,
          razorpay_signature_verified: true,
          webhook_event_id: eventId || null,
          metadata: { webhook_event: event, refund_id: refundEntity.id },
        },
      });
    }

    return jsonResponse({ received: true, event }, 200);
  } catch (err) {
    const e = err as Error & { status?: number };
    return jsonResponse({ error: e?.message || 'Webhook error.' }, e?.status || 500);
  }
});
