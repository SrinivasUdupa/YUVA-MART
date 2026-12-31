import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Banknote, FileText, RefreshCw } from 'lucide-react';
import {
  createOrUpdateFulfilment,
  generateOrderInvoiceAdmin,
  getOrderDetail,
  getOrderInvoiceAdmin,
  recordOrderPaymentStatus,
  saveShipmentAndEvent,
  updateOrderRequestStatus,
  updateOrderStatus,
} from '../services/orderService';
import { adminReconcileRazorpayOrder } from '../lib/razorpaySdk';
import { supabase } from '../lib/supabase';
import { FULFILMENT_STATUSES, ORDER_REQUEST_STATUSES, ORDER_STATUSES, PAYMENT_STATUSES, SHIPMENT_STATUSES } from '../lib/constants';
import { formatDateTime, formatINR } from '../lib/formatters';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusBadge } from '../components/ui/StatusBadge';
import { InvoicePrintModal } from '../components/ui/InvoicePrintModal';
import { ErrorState, LoadingState } from '../components/ui/States';
import { FormField, SelectInput, TextInput } from '../components/ui/FormField';

export function OrderDetailPage() {
  const { id } = useParams();
  const { adminProfile } = useAuth();
  const toast = useToast();
  const [order, setOrder] = useState(null);
  const [invoice, setInvoice] = useState(null);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [newStatus, setNewStatus] = useState('');
  const [statusReason, setStatusReason] = useState('');

  const [payForm, setPayForm] = useState({
    payment_status: 'paid',
    payment_method_label: '',
    reference_number: '',
    amount: '',
    is_refund: false,
    reason: '',
  });

  const [shipForm, setShipForm] = useState({
    courier_name: '',
    tracking_number: '',
    tracking_url: '',
    shipment_status: 'label_created',
    event_label: 'Shipment recorded',
    location: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [data, inv] = await Promise.all([
        getOrderDetail(id),
        getOrderInvoiceAdmin(id).catch(() => null),
      ]);
      setOrder(data);
      setInvoice(inv);
      setNewStatus(data.order_status);
      setPayForm((p) => ({ ...p, amount: data.grand_total_amount }));
    } catch (err) {
      setError(err?.message || 'Failed to load order.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleStatusSubmit = async (e) => {
    e.preventDefault();
    try {
      await updateOrderStatus({ order, newStatus, reason: statusReason, actor: adminProfile });
      toast.success('Order status updated');
      setStatusReason('');
      load();
    } catch (err) {
      toast.error('Status update failed', err?.message);
    }
  };

  const handlePaymentSubmit = async (e) => {
    e.preventDefault();
    const isUnverifiedRazorpay =
      String(order?.payment_method || '').toLowerCase().startsWith('razorpay') &&
      !order?.razorpay_payment_id;
    if (isUnverifiedRazorpay && ['paid', 'paid_test'].includes(payForm.payment_status)) {
      toast.error(
        'Gateway verification required',
        'Cannot manually mark an unverified Razorpay order as paid. Use Reconcile with Razorpay instead.'
      );
      return;
    }
    try {
      await recordOrderPaymentStatus({ order, payload: payForm, actor: adminProfile });
      toast.success('Payment record saved');
      setPayForm((p) => ({ ...p, reason: '', reference_number: '' }));
      load();
    } catch (err) {
      toast.error('Payment record failed', err?.message);
    }
  };

  const handleShipmentSubmit = async (e) => {
    e.preventDefault();
    if (!shipForm.courier_name.trim() && !shipForm.tracking_number.trim()) {
      toast.error('Missing tracking info', 'Enter courier name or tracking number.');
      return;
    }
    try {
      await saveShipmentAndEvent({
        orderId: order.id,
        shipmentPayload: {
          courier_name: shipForm.courier_name,
          tracking_number: shipForm.tracking_number,
          tracking_url: shipForm.tracking_url,
          shipment_status: shipForm.shipment_status,
        },
        trackingEvent: {
          status_label: shipForm.event_label || shipForm.shipment_status,
          location: shipForm.location,
        },
        actor: adminProfile,
      });
      toast.success('Shipment & tracking event recorded');
      setShipForm({
        courier_name: '',
        tracking_number: '',
        tracking_url: '',
        shipment_status: 'label_created',
        event_label: 'Shipment recorded',
        location: '',
      });
      load();
    } catch (err) {
      toast.error('Failed to save shipment', err?.message);
    }
  };

  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!order) return null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Order ${order.order_number}`}
        description={`Placed ${formatDateTime(order.placed_at)} · Historical snapshots preserved independently of live catalogue edits.`}
        breadcrumbs={[
          { label: 'Operations' },
          { label: 'Orders', to: '/admin/orders' },
          { label: order.order_number },
        ]}
        actions={
          <Link
            to="/admin/orders"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Orders
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-[#222222]">Customer & Address Snapshot</h2>
          <div className="mt-2 space-y-1 text-xs text-slate-600">
            <p className="font-semibold text-[#222222]">{order.customer_name_snapshot}</p>
            <p>{order.customer_email_snapshot || 'No email'}</p>
            <p>{order.customer_phone_snapshot || 'No phone'}</p>
            <pre className="mt-2 whitespace-pre-wrap rounded bg-[#F7F7F7] p-2 text-[11px]">
              {JSON.stringify(order.shipping_address_snapshot, null, 2)}
            </pre>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-[#222222]">Order Totals Snapshot (INR)</h2>
          <dl className="mt-3 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500">Subtotal</dt>
              <dd>{formatINR(order.subtotal_amount)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Discount</dt>
              <dd>-{formatINR(order.discount_amount)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Shipping</dt>
              <dd>{formatINR(order.shipping_amount)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Tax Snapshot</dt>
              <dd>{formatINR(order.tax_amount)}</dd>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-[#222222]">
              <dt>Grand Total</dt>
              <dd>{formatINR(order.grand_total_amount)}</dd>
            </div>
          </dl>
        </div>

        <form onSubmit={handleStatusSubmit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#222222]">Order Status</h2>
            <StatusBadge status={order.order_status} />
          </div>
          <FormField id="ord-status" label="New Status">
            <SelectInput
              id="ord-status"
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value)}
            >
              {ORDER_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </SelectInput>
          </FormField>
          <FormField id="ord-reason" label="Audit Reason (Required)" required>
            <TextInput
              id="ord-reason"
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              placeholder="Explain status transition..."
            />
          </FormField>
          <button
            type="submit"
            className="w-full rounded-lg bg-[#FF6500] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E05600]"
          >
            Update Status
          </button>
        </form>
      </div>

      {/* Immutable Order Items */}
      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-sm font-semibold text-[#222222]">Order Items (Immutable Snapshots)</h2>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-[#F7F7F7] font-semibold uppercase text-slate-600">
              <tr>
                <th className="px-3 py-2">Product / Brand</th>
                <th className="px-3 py-2">Supplier Snapshot</th>
                <th className="px-3 py-2">Qty</th>
                <th className="px-3 py-2">Unit Price</th>
                <th className="px-3 py-2">Cost Snapshot</th>
                <th className="px-3 py-2">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(order.items || []).map((item) => (
                <tr key={item.id}>
                  <td className="px-3 py-2">
                    <p className="font-semibold text-[#222222]">{item.product_name_snapshot}</p>
                    <p className="text-slate-500">
                      {item.brand_name_snapshot || '—'} · {item.sku_snapshot}
                    </p>
                  </td>
                  <td className="px-3 py-2">{item.supplier_name_snapshot || 'Unassigned'}</td>
                  <td className="px-3 py-2">{item.quantity}</td>
                  <td className="px-3 py-2">{formatINR(item.unit_selling_price_snapshot)}</td>
                  <td className="px-3 py-2">{formatINR(item.supplier_cost_snapshot)}</td>
                  <td className="px-3 py-2 font-semibold">{formatINR(item.line_total_amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Fulfilments & Tracking */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-[#222222]">Supplier Fulfilments</h2>
          {(order.fulfilments || []).length === 0 ? (
            <p className="text-xs text-slate-500">No supplier fulfilment splits recorded.</p>
          ) : (
            <ul className="space-y-3 text-xs">
              {order.fulfilments.map((f) => (
                <li key={f.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#222222]">{f.supplier_name_snapshot}</span>
                    <StatusBadge status={f.fulfilment_status} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {FULFILMENT_STATUSES.map((fs) => (
                      <button
                        key={fs.value}
                        type="button"
                        onClick={async () => {
                          await createOrUpdateFulfilment({
                            orderId: order.id,
                            payload: { ...f, fulfilment_status: fs.value },
                            actor: adminProfile,
                          });
                          toast.success('Fulfilment updated');
                          load();
                        }}
                        className={`rounded border px-2 py-0.5 text-[11px] ${
                          f.fulfilment_status === fs.value
                            ? 'border-[#FF6500] bg-[#FFF3EB] font-semibold text-[#FF6500]'
                            : 'border-slate-200 text-slate-600'
                        }`}
                      >
                        {fs.label}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-sm font-semibold text-[#222222]">Manual Courier & Tracking</h2>
          <form onSubmit={handleShipmentSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField id="sh-courier" label="Courier Name">
              <TextInput
                id="sh-courier"
                value={shipForm.courier_name}
                onChange={(e) => setShipForm((s) => ({ ...s, courier_name: e.target.value }))}
              />
            </FormField>
            <FormField id="sh-track" label="Tracking Number">
              <TextInput
                id="sh-track"
                value={shipForm.tracking_number}
                onChange={(e) => setShipForm((s) => ({ ...s, tracking_number: e.target.value }))}
              />
            </FormField>
            <FormField id="sh-status" label="Shipment Status">
              <SelectInput
                id="sh-status"
                value={shipForm.shipment_status}
                onChange={(e) => setShipForm((s) => ({ ...s, shipment_status: e.target.value }))}
              >
                {SHIPMENT_STATUSES.map((ss) => (
                  <option key={ss.value} value={ss.value}>
                    {ss.label}
                  </option>
                ))}
              </SelectInput>
            </FormField>
            <FormField id="sh-loc" label="Location (Optional)">
              <TextInput
                id="sh-loc"
                value={shipForm.location}
                onChange={(e) => setShipForm((s) => ({ ...s, location: e.target.value }))}
                placeholder="e.g., Mangaluru Hub"
              />
            </FormField>
            <div className="sm:col-span-2">
              <button
                type="submit"
                className="rounded-lg bg-[#222222] px-4 py-2 text-xs font-semibold text-white hover:bg-black"
              >
                Record Shipment & Event
              </button>
            </div>
          </form>
          {(order.shipments || []).length > 0 && (
            <ul className="space-y-2 border-t border-slate-100 pt-3 text-xs">
              {order.shipments.map((sh) => (
                <li key={sh.id} className="rounded bg-[#F7F7F7] p-2.5">
                  <div className="flex justify-between">
                    <strong>{sh.courier_name || 'Manual Courier'}</strong>
                    <StatusBadge status={sh.shipment_status} />
                  </div>
                  <p className="text-slate-600">Tracking #: {sh.tracking_number || '—'}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Payment Status Records (No Gateway) & Requests */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form onSubmit={handlePaymentSubmit} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#222222]">Payment Status Record</h2>
              <p className="text-[11px] text-slate-500">
                Mode: <strong>{order.payment_mode || 'test'}</strong>
                {order.payment_method ? ` · Method: ${order.payment_method}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(order.payment_status === 'paid_test' || String(order.payment_mode || '').toLowerCase() === 'test') && (
                <span className="rounded bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-900 uppercase">
                  RAZORPAY TEST MODE
                </span>
              )}
              {String(order.payment_method || '').toLowerCase() === 'cod' && (
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 uppercase">
                  {order.payment_status === 'paid' ? 'COD COLLECTED' : 'COD PENDING COLLECTION'}
                </span>
              )}
              {(String(order.payment_mode || '').toLowerCase() === 'demo' || order.payment_status === 'demo_success') && (
                <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 uppercase">
                  DEMO ONLY
                </span>
              )}
              <StatusBadge status={order.payment_status} />
            </div>
          </div>

          {(order.razorpay_order_id || order.razorpay_payment_id || String(order.payment_method || '').toLowerCase() === 'cod') && (
            <dl className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-2">
              {order.razorpay_order_id && (
                <div>
                  <dt className="text-slate-500">Razorpay Order ID</dt>
                  <dd className="font-mono font-semibold text-[#222222]">{order.razorpay_order_id}</dd>
                </div>
              )}
              {order.razorpay_payment_id && (
                <div>
                  <dt className="text-slate-500">Razorpay Payment ID</dt>
                  <dd className="font-mono font-semibold text-[#222222]">{order.razorpay_payment_id}</dd>
                </div>
              )}
              {String(order.payment_method || '').toLowerCase() === 'cod' && (
                <div className="sm:col-span-2">
                  <dt className="text-slate-500">COD Collection Status</dt>
                  <dd className="font-semibold text-[#222222]">
                    {order.payment_status === 'paid'
                      ? 'Collected & Verified (Counted in Revenue)'
                      : 'Pending Collection on Delivery (Excluded from Collected Revenue)'}
                  </dd>
                </div>
              )}
            </dl>
          )}
          {(order.payment_records || []).length > 0 && (
            <ul className="space-y-1.5 rounded-lg border border-slate-200 bg-[#F7F7F7] p-3 text-xs">
              {order.payment_records.map((rec) => (
                <li key={rec.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-1.5 last:border-b-0 last:pb-0">
                  <div>
                    <p className="font-semibold text-[#222222]">
                      {rec.payment_method_label || rec.payment_method || 'Payment Entry'}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Ref: <span className="font-mono">{rec.reference_number || '—'}</span>
                      {rec.reason ? ` · ${rec.reason}` : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-[#222222]">{formatINR(rec.amount)}</p>
                    <StatusBadge status={rec.payment_status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField id="pay-st" label="Status">
              <SelectInput
                id="pay-st"
                value={payForm.payment_status}
                onChange={(e) => setPayForm((p) => ({ ...p, payment_status: e.target.value }))}
              >
                {PAYMENT_STATUSES.map((ps) => (
                  <option key={ps.value} value={ps.value}>
                    {ps.label}
                  </option>
                ))}
              </SelectInput>
            </FormField>
            <FormField id="pay-amt" label="Amount (INR)">
              <TextInput
                id="pay-amt"
                type="number"
                step="0.01"
                min="0"
                value={payForm.amount}
                onChange={(e) => setPayForm((p) => ({ ...p, amount: e.target.value }))}
              />
            </FormField>
            <FormField id="pay-ref" label="Reference / Note ID">
              <TextInput
                id="pay-ref"
                value={payForm.reference_number}
                onChange={(e) => setPayForm((p) => ({ ...p, reference_number: e.target.value }))}
              />
            </FormField>
            <FormField id="pay-reason" label="Actor Reason (Required)" required>
              <TextInput
                id="pay-reason"
                value={payForm.reason}
                onChange={(e) => setPayForm((p) => ({ ...p, reason: e.target.value }))}
                placeholder="Reason for payment record..."
              />
            </FormField>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className="rounded-lg bg-[#FF6500] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E05600]"
            >
              Record Payment Entry
            </button>
            {String(order.payment_method || '').toLowerCase() === 'cod' && order.payment_status !== 'paid' && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await recordOrderPaymentStatus({
                      order,
                      payload: {
                        payment_status: 'paid',
                        payment_method_label: 'Cash on Delivery (Collected)',
                        reference_number: `COD-COL-${order.order_number}`,
                        amount: order.grand_total_amount,
                        is_refund: false,
                        reason: 'COD cash/UPI payment collected upon delivery',
                      },
                      actor: adminProfile,
                    });
                    toast.success('COD marked as collected');
                    load();
                  } catch (err) {
                    toast.error('Failed to mark COD collected', err?.message);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
              >
                <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
                Mark COD Collected
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                try {
                  const inv = invoice || (await generateOrderInvoiceAdmin(order.id, adminProfile));
                  setInvoice(inv);
                  setShowInvoiceModal(true);
                } catch (err) {
                  toast.error('Invoice error', err?.message);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#222222] hover:border-[#FF6500]"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              {invoice ? `View Invoice (${invoice.invoice_number})` : 'Generate / View Invoice'}
            </button>
            {order.razorpay_order_id && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const { data: sess } = (await supabase?.auth.getSession()) || {};
                    const res = await adminReconcileRazorpayOrder({
                      orderId: order.id,
                      accessToken: sess?.session?.access_token || '',
                    });
                    toast.success('Reconciliation result', res.message);
                    load();
                  } catch (err) {
                    toast.error('Reconciliation failed', err?.message);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-50 px-4 py-2 text-xs font-semibold text-blue-900 hover:bg-blue-100"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Reconcile with Razorpay
              </button>
            )}
          </div>
        </form>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-3 text-sm font-semibold text-[#222222]">Cancellation, Return & Refund Requests</h2>
          {(order.requests || []).length === 0 ? (
            <p className="text-xs text-slate-500">No requests recorded on this order.</p>
          ) : (
            <ul className="space-y-3 text-xs">
              {order.requests.map((req) => (
                <li key={req.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold uppercase text-[#222222]">{req.request_type}</span>
                    <StatusBadge status={req.status} />
                  </div>
                  <p className="mt-1 text-slate-600">{req.reason}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {ORDER_REQUEST_STATUSES.map((rs) => (
                      <button
                        key={rs.value}
                        type="button"
                        onClick={async () => {
                          await updateOrderRequestStatus({
                            req,
                            status: rs.value,
                            resolutionNotes: `Updated to ${rs.value}`,
                            actor: adminProfile,
                          });
                          toast.success('Request updated');
                          load();
                        }}
                        className="rounded border border-slate-200 px-2 py-0.5 text-[11px] hover:border-[#FF6500]"
                      >
                        {rs.label}
                      </button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {showInvoiceModal && invoice && (
        <InvoicePrintModal
          invoice={invoice}
          order={order}
          onClose={() => setShowInvoiceModal(false)}
        />
      )}
    </div>
  );
}
