import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, ShoppingBag } from 'lucide-react';
import { listOrders } from '../services/orderService';
import { ORDER_STATUSES, PAYMENT_STATUSES } from '../lib/constants';
import { formatDateTime, formatINR } from '../lib/formatters';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';

export function OrdersPage() {
  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [search, setSearch] = useState('');
  const [orderStatus, setOrderStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listOrders({ search, orderStatus, paymentStatus, page, pageSize: 20 });
      setRows(res.rows);
      setTotalCount(res.count);
    } catch (err) {
      setError(err?.message || 'Failed to load orders.');
    } finally {
      setLoading(false);
    }
  }, [search, orderStatus, paymentStatus, page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <PageHeader
        title="Orders & Fulfilment"
        description="Review recorded orders, immutable snapshots, multi-supplier forwarding, manual tracking, and payment/refund records. No payment gateway or customer checkout is active in Phase 1."
        breadcrumbs={[{ label: 'Operations' }, { label: 'Orders' }]}
      />

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search by order number, customer name, email, or phone..."
        onReset={() => {
          setSearch('');
          setOrderStatus('');
          setPaymentStatus('');
          setPage(1);
        }}
      >
        <select
          aria-label="Filter by order status"
          value={orderStatus}
          onChange={(e) => {
            setOrderStatus(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All order statuses</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by payment status"
          value={paymentStatus}
          onChange={(e) => {
            setPaymentStatus(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All payment statuses</option>
          {PAYMENT_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </SearchFilterBar>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <DataTable
          rows={rows}
          page={page}
          pageSize={20}
          totalCount={totalCount}
          onPageChange={setPage}
          emptyState={
            <EmptyState
              icon={ShoppingBag}
              title="No orders recorded yet"
              description="Customer checkout and payment gateway integration are outside Phase 1 scope. Real orders will appear here when created."
            />
          }
          columns={[
            {
              key: 'order_number',
              header: 'Order',
              render: (row) => (
                <div>
                  <Link
                    to={`/admin/orders/${row.id}`}
                    className="font-semibold text-[#FF6500] hover:underline"
                  >
                    {row.order_number}
                  </Link>
                  <p className="text-xs text-slate-500">{formatDateTime(row.placed_at)}</p>
                </div>
              ),
            },
            {
              key: 'customer',
              header: 'Customer Snapshot',
              render: (row) => (
                <div className="text-xs">
                  <p className="font-medium text-[#222222]">{row.customer_name_snapshot}</p>
                  <p className="text-slate-500">
                    {row.customer_phone_snapshot || row.customer_email_snapshot || '—'}
                  </p>
                </div>
              ),
            },
            {
              key: 'grand_total_amount',
              header: 'Total (INR)',
              render: (row) => (
                <span className="font-semibold text-[#222222]">{formatINR(row.grand_total_amount)}</span>
              ),
            },
            {
              key: 'order_status',
              header: 'Order Status',
              render: (row) => <StatusBadge status={row.order_status} />,
            },
            {
              key: 'payment_status',
              header: 'Payment Record',
              render: (row) => (
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={row.payment_status} />
                    {(row.payment_status === 'paid_test' || String(row.payment_mode || '').toLowerCase() === 'test') && (
                      <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-900 uppercase">
                        TEST MODE
                      </span>
                    )}
                    {String(row.payment_method || '').toLowerCase() === 'cod' && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 uppercase">
                        COD
                      </span>
                    )}
                    {(String(row.payment_mode || '').toLowerCase() === 'demo' || row.payment_status === 'demo_success') && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 uppercase">
                        DEMO
                      </span>
                    )}
                  </div>
                  {row.payment_method && (
                    <p className="text-[11px] text-slate-500">{row.payment_method}</p>
                  )}
                </div>
              ),
            },
            {
              key: 'actions',
              header: 'Action',
              render: (row) => (
                <Link
                  to={`/admin/orders/${row.id}`}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#FF6500] hover:text-[#FF6500]"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Inspect
                </Link>
              ),
            },
          ]}
        />
      )}
    </div>
  );
}
