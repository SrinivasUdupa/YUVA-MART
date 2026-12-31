import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CreditCard, Download, RefreshCw, RotateCcw } from 'lucide-react';
import { listPaymentTransactions } from '../services/orderService';
import {
  adminInitiateRazorpayRefund,
  adminReconcileRazorpayOrder,
} from '../lib/razorpaySdk';
import { supabase } from '../lib/supabase';
import { PAYMENT_STATUSES } from '../lib/constants';
import { formatDateTime, formatINR } from '../lib/formatters';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';

export function PaymentsPage() {
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [search, setSearch] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [paymentMode, setPaymentMode] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const [refundTarget, setRefundTarget] = useState(null);
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listPaymentTransactions({
        search,
        paymentStatus,
        paymentMode,
        fromDate,
        toDate,
        page,
        pageSize: 25,
      });
      setRows(res.rows);
      setTotalCount(res.count);
    } catch (err) {
      setError(err?.message || 'Failed to load payment transactions.');
    } finally {
      setLoading(false);
    }
  }, [search, paymentStatus, paymentMode, fromDate, toDate, page]);

  useEffect(() => {
    load();
  }, [load]);

  const getAccessToken = async () => {
    const { data } = (await supabase?.auth.getSession()) || {};
    return data?.session?.access_token || '';
  };

  const handleReconcile = async (row) => {
    const orderId = row.order?.id || row.order_id;
    if (!orderId) return;
    setBusyId(row.id);
    try {
      const accessToken = await getAccessToken();
      const res = await adminReconcileRazorpayOrder({ orderId, accessToken });
      toast.success('Reconciliation complete', res.message);
      load();
    } catch (err) {
      toast.error('Reconciliation failed', err?.message);
    } finally {
      setBusyId('');
    }
  };

  const handleRefundSubmit = async (e) => {
    e.preventDefault();
    if (!refundTarget) return;
    const orderId = refundTarget.order?.id || refundTarget.order_id;
    setBusyId(refundTarget.id);
    try {
      const accessToken = await getAccessToken();
      const res = await adminInitiateRazorpayRefund({
        orderId,
        amountInr: Number(refundAmount),
        reason: refundReason,
        accessToken,
      });
      toast.success('Refund initiated', `${res.refundId} (${res.paymentStatus})`);
      setRefundTarget(null);
      setRefundReason('');
      load();
    } catch (err) {
      toast.error('Refund failed', err?.message);
    } finally {
      setBusyId('');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Order Number',
      'Customer',
      'Mode',
      'Method',
      'Status',
      'Amount (INR)',
      'Razorpay Order ID',
      'Razorpay Payment ID',
      'Reference',
      'Timestamp',
    ];
    const lines = rows.map((r) => [
      r.order?.order_number || '',
      r.order?.customer_name_snapshot || '',
      r.payment_mode || '',
      r.payment_method || r.payment_method_label || '',
      r.payment_status || '',
      r.amount ?? 0,
      r.razorpay_order_id || r.order?.razorpay_order_id || '',
      r.razorpay_payment_id || r.order?.razorpay_payment_id || '',
      r.reference_number || '',
      r.created_at || '',
    ]);
    const csv = [headers, ...lines]
      .map((line) => line.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yuva-mart-payments-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payments & Transactions"
        description="Inspect Razorpay Test/Live transactions, COD collections, webhook logs, reconciliation, and refunds."
        breadcrumbs={[{ label: 'Operations' }, { label: 'Payments' }]}
        actions={
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#222222] hover:border-[#FF6500] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </button>
        }
      />

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search by Razorpay Order ID, Payment ID, or Reference..."
        onReset={() => {
          setSearch('');
          setPaymentStatus('');
          setPaymentMode('');
          setFromDate('');
          setToDate('');
          setPage(1);
        }}
      >
        <select
          aria-label="Filter by payment status"
          value={paymentStatus}
          onChange={(e) => {
            setPaymentStatus(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          {PAYMENT_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by payment mode"
          value={paymentMode}
          onChange={(e) => {
            setPaymentMode(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All modes</option>
          <option value="test">Razorpay Test</option>
          <option value="live">Razorpay Live</option>
          <option value="cod">Cash on Delivery</option>
          <option value="demo">Legacy Demo</option>
        </select>

        <input
          type="date"
          aria-label="From date"
          value={fromDate}
          onChange={(e) => {
            setFromDate(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
        />
        <input
          type="date"
          aria-label="To date"
          value={toDate}
          onChange={(e) => {
            setToDate(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
        />
      </SearchFilterBar>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <DataTable
          rows={rows}
          page={page}
          pageSize={25}
          totalCount={totalCount}
          onPageChange={setPage}
          emptyState={
            <EmptyState
              icon={CreditCard}
              title="No payment transactions recorded"
              description="Payment attempts, Razorpay verifications, webhook logs, and COD entries will appear here."
            />
          }
          columns={[
            {
              key: 'order',
              header: 'Order / Customer',
              render: (row) => (
                <div className="text-xs">
                  <Link
                    to={`/admin/orders/${row.order?.id || row.order_id}`}
                    className="font-bold text-[#FF6500] hover:underline"
                  >
                    {row.order?.order_number || row.order_id}
                  </Link>
                  <p className="text-slate-600">{row.order?.customer_name_snapshot || '—'}</p>
                  <p className="text-[11px] text-slate-400">{formatDateTime(row.created_at)}</p>
                </div>
              ),
            },
            {
              key: 'gateway',
              header: 'Method / Mode',
              render: (row) => (
                <div className="text-xs">
                  <p className="font-semibold text-[#222222]">
                    {row.payment_method_label || row.payment_method || 'Payment'}
                  </p>
                  <p className="text-[11px] uppercase text-slate-500">Mode: {row.payment_mode || '—'}</p>
                </div>
              ),
            },
            {
              key: 'refs',
              header: 'Razorpay / Ref IDs',
              render: (row) => (
                <div className="font-mono text-[11px] text-slate-600 space-y-0.5">
                  {(row.razorpay_order_id || row.order?.razorpay_order_id) && (
                    <p>Ord: {row.razorpay_order_id || row.order?.razorpay_order_id}</p>
                  )}
                  {(row.razorpay_payment_id || row.order?.razorpay_payment_id) && (
                    <p>Pay: {row.razorpay_payment_id || row.order?.razorpay_payment_id}</p>
                  )}
                  {row.reference_number && <p>Ref: {row.reference_number}</p>}
                </div>
              ),
            },
            {
              key: 'amount',
              header: 'Amount',
              render: (row) => (
                <div className="text-xs">
                  <span className={`font-bold ${row.is_refund ? 'text-purple-700' : 'text-[#222222]'}`}>
                    {row.is_refund ? `-${formatINR(row.amount)}` : formatINR(row.amount)}
                  </span>
                  {row.is_refund && <p className="text-[10px] font-semibold text-purple-700 uppercase">Refund</p>}
                </div>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (row) => <StatusBadge status={row.payment_status} />,
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (row) => {
                const canReconcile = Boolean(row.order?.razorpay_order_id);
                const canRefund =
                  !row.is_refund &&
                  Boolean(row.order?.razorpay_payment_id) &&
                  ['paid', 'paid_test', 'partially_refunded'].includes(row.order?.payment_status);

                return (
                  <div className="flex flex-wrap gap-1.5">
                    {canReconcile && (
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => handleReconcile(row)}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium hover:border-[#FF6500]"
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        Reconcile
                      </button>
                    )}
                    {canRefund && (
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => {
                          setRefundTarget(row);
                          setRefundAmount(String(row.order?.grand_total_amount || row.amount || ''));
                          setRefundReason('');
                        }}
                        className="inline-flex items-center gap-1 rounded border border-purple-300 bg-purple-50 px-2 py-1 text-[11px] font-medium text-purple-800 hover:bg-purple-100"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        Refund
                      </button>
                    )}
                  </div>
                );
              },
            },
          ]}
        />
      )}

      {refundTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal="true">
          <form onSubmit={handleRefundSubmit} className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-base font-bold text-[#222222]">
              Initiate Razorpay Refund — {refundTarget.order?.order_number}
            </h2>
            <p className="text-xs text-slate-600">
              Payment ID: <span className="font-mono">{refundTarget.order?.razorpay_payment_id}</span>
            </p>
            <div>
              <label htmlFor="ref-amt" className="block text-xs font-medium text-slate-700">
                Refund Amount (INR)
              </label>
              <input
                id="ref-amt"
                type="number"
                step="0.01"
                min="1"
                max={refundTarget.order?.grand_total_amount}
                required
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label htmlFor="ref-reason" className="block text-xs font-medium text-slate-700">
                Refund Reason (Required)
              </label>
              <input
                id="ref-reason"
                type="text"
                required
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="e.g., Customer requested cancellation"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRefundTarget(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === refundTarget.id}
                className="rounded-lg bg-purple-700 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-50"
              >
                {busyId === refundTarget.id ? 'Processing...' : 'Confirm Refund'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
