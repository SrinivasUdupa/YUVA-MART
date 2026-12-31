import { requireSupabase } from '../lib/supabase';
import { logAuditEvent } from '../lib/audit';

export async function listOrders({
  search = '',
  orderStatus = '',
  paymentStatus = '',
  page = 1,
  pageSize = 20,
} = {}) {
  const sb = requireSupabase();
  let query = sb
    .from('orders')
    .select('*', { count: 'exact' })
    .order('placed_at', { ascending: false });

  if (search) {
    query = query.or(
      `order_number.ilike.%${search}%,customer_name_snapshot.ilike.%${search}%,customer_email_snapshot.ilike.%${search}%,customer_phone_snapshot.ilike.%${search}%`
    );
  }
  if (orderStatus) query = query.eq('order_status', orderStatus);
  if (paymentStatus) query = query.eq('payment_status', paymentStatus);

  const from = (page - 1) * pageSize;
  const { data, count, error } = await query.range(from, from + pageSize - 1);
  if (error) throw error;
  return { rows: data || [], count: count || 0 };
}

export async function getOrderDetail(orderId) {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('orders')
    .select(
      `
      *,
      items:order_items(*),
      fulfilments:order_fulfilments(
        *,
        supplier:suppliers(id, display_name, supplier_code)
      ),
      status_history:order_status_history(
        *,
        actor:admin_profiles(email, full_name)
      ),
      requests:order_requests(
        *,
        handler:admin_profiles(email, full_name)
      ),
      payment_records:order_payment_records(
        *,
        recorder:admin_profiles(email, full_name)
      ),
      shipments:shipments(
        *,
        events:shipment_tracking_events(*)
      )
    `
    )
    .eq('id', orderId)
    .single();
  if (error) throw error;
  return data;
}

export async function updateOrderStatus({ order, newStatus, reason, actor }) {
  const sb = requireSupabase();
  if (!reason?.trim()) throw new Error('A reason is required for order status transitions.');

  const { data, error } = await sb
    .from('orders')
    .update({ order_status: newStatus })
    .eq('id', order.id)
    .select()
    .single();
  if (error) throw error;

  await sb.from('order_status_history').insert({
    order_id: order.id,
    previous_status: order.order_status,
    new_status: newStatus,
    reason: reason.trim(),
    changed_by: actor?.id || null,
  });

  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'order.status_change',
    entityTable: 'orders',
    entityId: order.id,
    summary: `Changed order ${order.order_number} status ${order.order_status} -> ${newStatus}`,
    metadata: { reason: reason.trim() },
  });
  return data;
}

export async function recordOrderPaymentStatus({ order, payload, actor }) {
  const sb = requireSupabase();
  if (!payload.reason?.trim()) {
    throw new Error('Actor reason is required when recording a payment status update.');
  }

  const { error: recErr } = await sb.from('order_payment_records').insert({
    order_id: order.id,
    payment_method_label: payload.payment_method_label?.trim() || null,
    payment_status: payload.payment_status,
    reference_number: payload.reference_number?.trim() || null,
    amount: Number(payload.amount),
    currency: 'INR',
    is_refund: Boolean(payload.is_refund),
    reason: payload.reason.trim(),
    recorded_by: actor?.id || null,
    notes: payload.notes?.trim() || null,
  });
  if (recErr) throw recErr;

  const { error: ordErr } = await sb
    .from('orders')
    .update({ payment_status: payload.payment_status })
    .eq('id', order.id);
  if (ordErr) throw ordErr;

  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'order.payment_record',
    entityTable: 'order_payment_records',
    entityId: order.id,
    summary: `Recorded payment status "${payload.payment_status}" for order ${order.order_number}`,
    metadata: { reason: payload.reason.trim(), is_refund: Boolean(payload.is_refund) },
  });
}

export async function createOrUpdateFulfilment({ orderId, payload, actor }) {
  const sb = requireSupabase();
  const isUpdate = Boolean(payload.id);
  const body = {
    order_id: orderId,
    supplier_id: payload.supplier_id || null,
    supplier_name_snapshot: payload.supplier_name_snapshot.trim(),
    fulfilment_status: payload.fulfilment_status || 'pending',
    supplier_reference: payload.supplier_reference?.trim() || null,
    forwarded_at: payload.fulfilment_status === 'forwarded' ? new Date().toISOString() : payload.forwarded_at || null,
    forwarded_by: payload.fulfilment_status === 'forwarded' ? actor?.id || null : payload.forwarded_by || null,
    notes: payload.notes?.trim() || null,
  };

  const res = isUpdate
    ? await sb.from('order_fulfilments').update(body).eq('id', payload.id).select().single()
    : await sb.from('order_fulfilments').insert(body).select().single();
  if (res.error) throw res.error;

  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: isUpdate ? 'fulfilment.update' : 'fulfilment.create',
    entityTable: 'order_fulfilments',
    entityId: res.data.id,
    summary: `${isUpdate ? 'Updated' : 'Created'} supplier fulfilment (${res.data.fulfilment_status})`,
  });
  return res.data;
}

export async function saveShipmentAndEvent({ orderId, shipmentPayload, trackingEvent, actor }) {
  const sb = requireSupabase();
  let shipmentId = shipmentPayload?.id;

  if (shipmentPayload) {
    const body = {
      order_id: orderId,
      fulfilment_id: shipmentPayload.fulfilment_id || null,
      courier_name: shipmentPayload.courier_name?.trim() || null,
      tracking_number: shipmentPayload.tracking_number?.trim() || null,
      tracking_url: shipmentPayload.tracking_url?.trim() || null,
      shipment_status: shipmentPayload.shipment_status || 'label_created',
      dispatched_at: shipmentPayload.dispatched_at || null,
      delivered_at: shipmentPayload.delivered_at || null,
      notes: shipmentPayload.notes?.trim() || null,
    };
    const res = shipmentId
      ? await sb.from('shipments').update(body).eq('id', shipmentId).select().single()
      : await sb.from('shipments').insert(body).select().single();
    if (res.error) throw res.error;
    shipmentId = res.data.id;
  }

  if (trackingEvent && shipmentId) {
    const { error: evErr } = await sb.from('shipment_tracking_events').insert({
      shipment_id: shipmentId,
      status_label: trackingEvent.status_label.trim(),
      location: trackingEvent.location?.trim() || null,
      description: trackingEvent.description?.trim() || null,
      recorded_by: actor?.id || null,
    });
    if (evErr) throw evErr;
  }
}

export async function updateOrderRequestStatus({ req, status, resolutionNotes, actor }) {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('order_requests')
    .update({
      status,
      resolution_notes: resolutionNotes?.trim() || null,
      handled_by: actor?.id || null,
    })
    .eq('id', req.id)
    .select()
    .single();
  if (error) throw error;

  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'order_request.update',
    entityTable: 'order_requests',
    entityId: req.id,
    summary: `Updated ${req.request_type} request status to "${status}"`,
  });
  return data;
}

export async function getOrderInvoiceAdmin(orderId) {
  const sb = requireSupabase();
  const { data, error } = await sb
    .from('invoices')
    .select('*, items:invoice_items(*)')
    .eq('order_id', orderId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function generateOrderInvoiceAdmin(orderId, actor) {
  const sb = requireSupabase();
  const { data, error } = await sb.rpc('generate_order_invoice', { p_order_id: orderId });
  if (error) throw error;
  await logAuditEvent({
    actorId: actor?.id,
    actorEmail: actor?.email,
    action: 'invoice.generate',
    entityTable: 'invoices',
    entityId: data?.id || orderId,
    summary: `Generated/retrieved invoice ${data?.invoice_number || ''} for order ${orderId}`,
  });
  return data;
}

export async function listPaymentTransactions({
  search = '',
  paymentStatus = '',
  paymentMode = '',
  fromDate = '',
  toDate = '',
  page = 1,
  pageSize = 25,
} = {}) {
  const sb = requireSupabase();
  let query = sb
    .from('order_payment_records')
    .select(
      `
      *,
      order:orders!inner(
        id, order_number, customer_id, customer_name_snapshot, customer_email_snapshot,
        customer_phone_snapshot, payment_status, payment_mode, payment_method,
        razorpay_order_id, razorpay_payment_id, grand_total_amount, placed_at
      )
    `,
      { count: 'exact' }
    )
    .order('created_at', { ascending: false });

  if (paymentStatus) query = query.eq('payment_status', paymentStatus);
  if (paymentMode) query = query.eq('payment_mode', paymentMode);
  if (fromDate) query = query.gte('created_at', `${fromDate}T00:00:00.000Z`);
  if (toDate) query = query.lte('created_at', `${toDate}T23:59:59.999Z`);
  if (search) {
    query = query.or(
      `reference_number.ilike.%${search}%,razorpay_order_id.ilike.%${search}%,razorpay_payment_id.ilike.%${search}%`
    );
  }

  const from = (page - 1) * pageSize;
  const { data, count, error } = await query.range(from, from + pageSize - 1);
  if (error) throw error;
  return { rows: data || [], count: count || 0 };
}
