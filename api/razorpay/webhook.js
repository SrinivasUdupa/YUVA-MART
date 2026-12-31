import {
  getServerConfig,
  readRawBody,
  sendTransactionalEmail,
  supabaseAdminFetch,
  syncVerifiedRazorpayPayment,
  validateTestModeRazorpayConfig,
  verifyRazorpayWebhookSignature,
} from './_lib.js';

export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const cfg = getServerConfig();
  const storeRows = cfg.supabaseUrl && cfg.supabaseServiceKey
    ? await supabaseAdminFetch(cfg, 'store_settings?singleton_key=eq.true&select=razorpay_mode').catch(() => [])
    : [];
  const storeMode = storeRows?.[0]?.razorpay_mode || 'test';

  const cfgCheck = validateTestModeRazorpayConfig(cfg, storeMode);
  if (!cfgCheck.ok) {
    return res.status(cfgCheck.status).json({ error: cfgCheck.message });
  }

  if (!cfg.razorpayWebhookSecret) {
    return res.status(503).json({
      error: 'RAZORPAY_WEBHOOK_SECRET is not configured in server environment variables.',
    });
  }

  try {
    const rawBody = await readRawBody(req);
    const signature = req.headers['x-razorpay-signature'];
    const eventId = String(req.headers['x-razorpay-event-id'] || '').trim();

    if (!verifyRazorpayWebhookSignature({ rawBody, signature, webhookSecret: cfg.razorpayWebhookSecret })) {
      return res.status(400).json({ error: 'Invalid Razorpay webhook signature.' });
    }

    if (eventId) {
      const existingEvents = await supabaseAdminFetch(
        cfg,
        `order_payment_records?webhook_event_id=eq.${encodeURIComponent(eventId)}&select=id`
      );
      if (Array.isArray(existingEvents) && existingEvents.length > 0) {
        return res.status(200).json({ received: true, duplicate: true });
      }
    }

    const payload = JSON.parse(rawBody);
    const event = payload?.event || '';
    const paymentEntity = payload?.payload?.payment?.entity || {};
    const orderEntity = payload?.payload?.order?.entity || {};
    const refundEntity = payload?.payload?.refund?.entity || {};

    const razorpayOrderId = paymentEntity.order_id || orderEntity.id || null;
    const razorpayPaymentId = paymentEntity.id || refundEntity.payment_id || null;

    let order = null;
    if (razorpayOrderId) {
      const orders = await supabaseAdminFetch(
        cfg,
        `orders?razorpay_order_id=eq.${encodeURIComponent(razorpayOrderId)}&select=id,customer_id,order_number,order_status,payment_status,razorpay_order_id,razorpay_payment_id,grand_total_amount,coupon_code_snapshot,customer_email_snapshot`
      );
      order = Array.isArray(orders) ? orders[0] : null;
    } else if (razorpayPaymentId) {
      const orders = await supabaseAdminFetch(
        cfg,
        `orders?razorpay_payment_id=eq.${encodeURIComponent(razorpayPaymentId)}&select=id,customer_id,order_number,order_status,payment_status,razorpay_order_id,razorpay_payment_id,grand_total_amount,coupon_code_snapshot,customer_email_snapshot`
      );
      order = Array.isArray(orders) ? orders[0] : null;
    }

    if (!order) {
      return res.status(200).json({ received: true, ignored: 'Order not found' });
    }

    if (event === 'payment.authorized') {
      if (!['paid', 'paid_test', 'refunded', 'partially_refunded'].includes(order.payment_status)) {
        await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(order.id)}`, {
          method: 'PATCH',
          body: {
            payment_status: 'authorized',
            razorpay_payment_id: razorpayPaymentId || order.razorpay_payment_id,
          },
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
          metadata: { webhook_event: event, test_mode: cfgCheck.mode === 'test' },
        },
      });
    } else if (event === 'payment.captured' || event === 'order.paid') {
      await syncVerifiedRazorpayPayment(cfg, {
        order,
        rzpPayment: {
          id: razorpayPaymentId || order.razorpay_payment_id,
          order_id: razorpayOrderId || order.razorpay_order_id,
          method: paymentEntity.method || 'online',
          status: paymentEntity.status || 'captured',
        },
        mode: cfgCheck.mode,
        sourceLabel: `Webhook (${event})`,
        webhookEventId: eventId || null,
      });
    } else if (event === 'payment.failed') {
      if (!['paid', 'paid_test', 'refunded', 'partially_refunded'].includes(order.payment_status)) {
        await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(order.id)}`, {
          method: 'PATCH',
          body: {
            payment_status: 'failed',
            razorpay_payment_id: razorpayPaymentId || null,
          },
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
          metadata: { webhook_event: event, test_mode: cfgCheck.mode === 'test' },
        },
      });
    } else if (event === 'refund.processed') {
      const refundInr = Math.round(Number(refundEntity.amount || 0)) / 100;
      const prevRefunds = await supabaseAdminFetch(
        cfg,
        `order_payment_records?order_id=eq.${encodeURIComponent(order.id)}&is_refund=eq.true&select=amount,reference_number`
      ).catch(() => []);
      const alreadyRecorded = (prevRefunds || []).some((r) => r.reference_number === refundEntity.id);
      const totalRefunded =
        (prevRefunds || []).reduce((s, r) => s + Number(r.amount || 0), 0) +
        (alreadyRecorded ? 0 : refundInr);
      const nextPayStatus =
        totalRefunded >= Number(order.grand_total_amount || 0) ? 'refunded' : 'partially_refunded';

      await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(order.id)}`, {
        method: 'PATCH',
        body: { payment_status: nextPayStatus },
      });

      if (!alreadyRecorded) {
        await supabaseAdminFetch(cfg, 'order_payment_records', {
          method: 'POST',
          body: {
            order_id: order.id,
            payment_method_label: 'Razorpay Webhook (refund.processed)',
            payment_status: nextPayStatus,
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
          to: order.customer_email_snapshot,
          subject: `Yuva Mart — Refund Processed for Order ${order.order_number}`,
          text: `Your refund of ₹${refundInr.toFixed(2)} (${refundEntity.id}) for order ${order.order_number} has been processed.`,
          eventType: 'refund.processed',
          orderId: order.id,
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

    return res.status(200).json({ received: true, event });
  } catch (err) {
    return res.status(err.status || 500).json({
      error: err?.message || 'Webhook processing error.',
    });
  }
}
