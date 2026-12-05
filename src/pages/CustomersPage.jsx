import { useCallback, useEffect, useState } from 'react';
import { Eye, Users } from 'lucide-react';
import { getCustomerDetail, listCustomers } from '../services/customerService';
import { formatDateTime, formatINR } from '../lib/formatters';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';

export function CustomersPage() {
  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listCustomers({ search, page, pageSize: 20 });
      setRows(res.rows);
      setTotalCount(res.count);
    } catch (err) {
      setError(err?.message || 'Failed to load customers.');
    } finally {
      setLoading(false);
    }
  }, [search, page]);

  useEffect(() => {
    load();
  }, [load]);

  const inspectCustomer = async (id) => {
    try {
      const detail = await getCustomerDetail(id);
      setSelected(detail);
    } catch (err) {
      setError(err?.message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers"
        description="Admin-only view of existing customer records (minimized PII; customer storefront & auth are outside Phase 1)."
        breadcrumbs={[{ label: 'Operations' }, { label: 'Customers' }]}
      />

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search customers by name, email, or phone..."
      />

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
              icon={Users}
              title="No customer records yet"
              description="Customer registration and guest checkout belong to a future phase. Real customer records will appear here once created."
            />
          }
          columns={[
            {
              key: 'full_name',
              header: 'Customer',
              render: (row) => <span className="font-semibold text-[#222222]">{row.full_name}</span>,
            },
            {
              key: 'contact',
              header: 'Contact',
              render: (row) => (
                <div className="text-xs text-slate-600">
                  <p>{row.email || '—'}</p>
                  <p>{row.phone || '—'}</p>
                </div>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (row) => <StatusBadge status={row.status} />,
            },
            {
              key: 'created_at',
              header: 'Created',
              render: (row) => <span className="text-xs text-slate-500">{formatDateTime(row.created_at)}</span>,
            },
            {
              key: 'actions',
              header: 'Action',
              render: (row) => (
                <button
                  type="button"
                  onClick={() => inspectCustomer(row.id)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#FF6500]"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Details
                </button>
              ),
            },
          ]}
        />
      )}

      {selected && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#222222]">
              Customer: {selected.customer.full_name}
            </h2>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-xs font-medium text-slate-500 hover:text-[#222222]"
            >
              Close
            </button>
          </div>
          <p className="text-xs text-slate-600">
            Email: {selected.customer.email || '—'} · Phone: {selected.customer.phone || '—'}
          </p>
          <h3 className="mt-4 text-xs font-semibold uppercase text-slate-500">Associated Orders</h3>
          {selected.orders.length === 0 ? (
            <p className="mt-1 text-xs text-slate-500">No orders associated with this customer.</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 text-xs">
              {selected.orders.map((o) => (
                <li key={o.id} className="flex items-center justify-between py-2">
                  <span>
                    <strong>{o.order_number}</strong> · {formatDateTime(o.placed_at)}
                  </span>
                  <span className="flex items-center gap-2">
                    <StatusBadge status={o.order_status} />
                    <strong>{formatINR(o.grand_total_amount)}</strong>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
