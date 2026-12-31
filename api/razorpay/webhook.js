import {
  getServerConfig,
  readRawBody,
  sendTransactionalEmail,
  supabaseAdminFetch,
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

    const razorpayOrderId = paymentEntity.order_id || orderEntity.id || null;
    const razorpayPaymentId = paymentEntity.id || null;

    if (!razorpayOrderId) {
      return res.status(200).json({ received: true, ignored: 'No razorpay order_id in payload' });
    }

    const orders = await supabaseAdminFetch(
      cfg,
      `orders?razorpay_order_id=eq.${encodeURIComponent(razorpayOrderId)}&select=id,order_number,order_status,payment_status,grand_total_amount,customer_email_snapshot`
    );
    const order = Array.isArray(orders) ? orders[0] : null;
    if (!order) {
      return res.status(200).json({ received: true, ignored: 'Order not found' });
    }

    const targetPaidStatus = cfgCheck.mode === 'live' ? 'paid' : 'paid_test';

    if (event === 'payment.captured' || event === 'order.paid') {
      if (order.payment_status !== 'paid_test' && order.payment_status !== 'paid') {
        const nextStatus = order.order_status === 'pending_review' ? 'confirmed' : order.order_status;
        await supabaseAdminFetch(cfg, `orders?id=eq.${encodeURIComponent(order.id)}`, {
          method: 'PATCH',
          body: {
            payment_status: targetPaidStatus,
            order_status: nextStatus,
            payment_mode: cfgCheck.mode,
            payment_method: paymentEntity.method ? `razorpay_${paymentEntity.method}` : 'razorpay',
            razorpay_payment_id: razorpayPaymentId,
            transaction_reference: razorpayPaymentId,
          },
        });
      }

      await supabaseAdminFetch(cfg, 'order_payment_records', {
        method: 'POST',
        body: {
          order_id: order.id,
          payment_method_label: `Razorpay Webhook (${event})`,
          payment_status: targetPaidStatus,
          reference_number: razorpayPaymentId || razorpayOrderId,
          amount: Number(order.grand_total_amount || 0),
          currency: 'INR',
          is_refund: false,
          reason: `Verified Razorpay webhook event: ${event}`,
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
          subject: `Yuva Mart — Payment Confirmed for Order ${order.order_number}`,
          text: `Your payment (${razorpayPaymentId}) for order ${order.order_number} is confirmed.`,
          eventType: `webhook.${event}`,
          orderId: order.id,
        });
      }
    } else if (event === 'payment.failed') {
      if (order.payment_status !== 'paid_test' && order.payment_status !== 'paid') {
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
    }

    return res.status(200).json({ received: true, event });
  } catch (err) {
    return res.status(err.status || 500).json({
      error: err?.message || 'Webhook processing error.',
    });
  }
}
