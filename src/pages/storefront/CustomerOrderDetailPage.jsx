import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, FileText, Truck } from 'lucide-react';
import { getCustomerOrderDetail, getOrderInvoice, submitCustomerOrderRequest } from '../../services/storefrontService';
import { formatDateTime, formatINR } from '../../lib/formatters';
import { useToast } from '../../context/ToastContext';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { InvoicePrintModal } from '../../components/ui/InvoicePrintModal';
import { ErrorState, LoadingState } from '../../components/ui/States';

const TIMELINE_STEPS = [
  { key: 'pending_review', label: 'Order Placed' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'forwarded_to_supplier', label: 'Processing' },
  { key: 'dispatched', label: 'Dispatched' },
  { key: 'delivered', label: 'Delivered' },
];

export function CustomerOrderDetailPage() {
  const { id } = useParams();
  const toast = useToast();
  const [order, setOrder] = useState(null);
  const [invoice, setInvoice] = useState(null);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [reqType, setReqType] = useState('cancellation');
  const [reqReason, setReqReason] = useState('');
  const [submittingReq, setSubmittingReq] = useState(false);

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ord, inv] = await Promise.all([
        getCustomerOrderDetail(id),
        getOrderInvoice(id).catch(() => null),
      ]);
      setOrder(ord);
      setInvoice(inv);
    } catch (err) {
      setError(err?.message || 'Unable to load order.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadOrder();
  }, [loadOrder]);

  if (loading) return <div className="mx-auto max-w-5xl px-4 py-12"><LoadingState /></div>;
  if (error || !order) return <div className="mx-auto max-w-4xl px-4 py-12"><ErrorState message={error} onRetry={loadOrder} /></div>;

  const activeIdx = TIMELINE_STEPS.findIndex((s) => s.key === order.order_status);

  const handleRequestSubmit = async (e) => {
    e.preventDefault();
    if (!reqReason.trim()) {
      toast.error('Reason required', 'Explain your request.');
      return;
    }
    setSubmittingReq(true);
    try {
      await submitCustomerOrderRequest({
        orderId: order.id,
        requestType: reqType,
        reason: reqReason,
      });
      toast.success('Request submitted');
      setReqReason('');
      loadOrder();
    } catch (err) {
      toast.error('Request failed', err?.message);
    } finally {
      setSubmittingReq(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/account" className="inline-flex items-center gap-1 text-xs font-semibold text-[#FF6500] hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to My Account
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-[#222222]">Order {order.order_number}</h1>
          <p className="text-xs text-slate-500">Placed on {formatDateTime(order.placed_at)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={order.order_status} />
          <StatusBadge status={order.payment_status} />
          {(order.payment_status === 'demo_success' || String(order.payment_mode || '').toLowerCase() === 'demo') && (
            <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 uppercase">
              DEMO PAYMENT{order.payment_method ? ` · ${order.payment_method}` : ''}
            </span>
          )}
          {invoice && (
            <button
              type="button"
              onClick={() => setShowInvoiceModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#222222] hover:border-[#FF6500] hover:text-[#FF6500]"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              Download Invoice ({invoice.invoice_number})
            </button>
          )}
        </div>
      </div>

      {/* Progress Timeline */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="mb-4 text-sm font-bold text-[#222222]">Order Progress</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {TIMELINE_STEPS.map((step, idx) => {
            const reached = activeIdx >= idx;
            return (
              <div
                key={step.key}
                className={`rounded-xl border p-3 text-xs ${
                  reached ? 'border-[#FF6500] bg-[#FFF3EB] text-[#222222]' : 'border-slate-200 text-slate-400'
                }`}
              >
                <CheckCircle2
                  className={`h-4 w-4 ${reached ? 'text-[#FF6500]' : 'text-slate-300'}`}
                  aria-hidden="true"
                />
                <p className="mt-1 font-bold">{step.label}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Items */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="mb-3 text-sm font-bold text-[#222222]">Ordered Items</h2>
        <ul className="divide-y divide-slate-100 text-xs">
          {(order.items || []).map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div>
                <p className="font-bold text-[#222222]">{item.product_name_snapshot}</p>
                <p className="text-slate-500">
                  {item.brand_name_snapshot || ''} {item.variant_title_snapshot ? `· ${item.variant_title_snapshot}` : ''} · Qty: {item.quantity}
                </p>
              </div>
              <strong className="text-sm">{formatINR(item.line_total_amount)}</strong>
            </li>
          ))}
        </ul>
        <div className="mt-4 border-t border-slate-200 pt-3 text-right text-sm font-extrabold">
          Total: {formatINR(order.grand_total_amount)}
        </div>
      </section>

      {/* Shipments & Request Form */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-bold text-[#222222]">
            <Truck className="h-4 w-4 text-[#FF6500]" aria-hidden="true" />
            Tracking &amp; Updates
          </h2>
          {(order.shipments || []).length === 0 ? (
            <p className="text-xs text-slate-500">No tracking numbers recorded yet.</p>
          ) : (
            <ul className="space-y-3 text-xs">
              {order.shipments.map((sh) => (
                <li key={sh.id} className="rounded-xl bg-[#F7F7F7] p-3">
                  <div className="flex justify-between">
                    <strong>{sh.courier_name || 'Courier'}</strong>
                    <StatusBadge status={sh.shipment_status} />
                  </div>
                  <p className="mt-1">Tracking #: {sh.tracking_number || '—'}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <form onSubmit={handleRequestSubmit} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-sm font-bold text-[#222222]">Cancellation / Return / Refund Request</h2>
          <select
            aria-label="Request type"
            value={reqType}
            onChange={(e) => setReqType(e.target.value)}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="cancellation">Request Cancellation</option>
            <option value="return">Request Return</option>
            <option value="refund">Request Refund</option>
          </select>
          <textarea
            rows={2}
            aria-label="Request reason"
            value={reqReason}
            onChange={(e) => setReqReason(e.target.value)}
            placeholder="Describe your reason..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={submittingReq}
            className="rounded-xl bg-[#222222] px-4 py-2 text-xs font-semibold text-white"
          >
            {submittingReq ? 'Submitting...' : 'Submit Request'}
          </button>

          {(order.requests || []).length > 0 && (
            <ul className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-xs">
              {order.requests.map((r) => (
                <li key={r.id} className="flex items-center justify-between">
                  <span className="capitalize">{r.request_type}: {r.reason}</span>
                  <StatusBadge status={r.status} />
                </li>
              ))}
            </ul>
          )}
        </form>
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
