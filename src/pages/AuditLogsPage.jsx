import { useCallback, useEffect, useState } from 'react';
import { Activity } from 'lucide-react';
import { listAuditLogs } from '../services/contentSettingsService';
import { formatDateTime } from '../lib/formatters';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { DataTable } from '../components/ui/DataTable';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';

export function AuditLogsPage() {
  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [search, setSearch] = useState('');
  const [entityTable, setEntityTable] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listAuditLogs({ search, entityTable, page, pageSize: 25 });
      setRows(res.rows);
      setTotalCount(res.count);
    } catch (err) {
      setError(err?.message || 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  }, [search, entityTable, page]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <PageHeader
        title="Activity & Audit Logs"
        description="Append-only record of sensitive admin actions (protected against edits and deletes by RLS and database triggers)."
        breadcrumbs={[{ label: 'Configuration & Logs' }, { label: 'Audit Logs' }]}
      />

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search summary, action, or actor email..."
        onReset={() => {
          setSearch('');
          setEntityTable('');
          setPage(1);
        }}
      >
        <select
          aria-label="Filter by entity table"
          value={entityTable}
          onChange={(e) => {
            setEntityTable(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All tables</option>
          {[
            'products',
            'product_variants',
            'brands',
            'categories',
            'suppliers',
            'supplier_products',
            'orders',
            'order_fulfilments',
            'order_payment_records',
            'coupons',
            'promotions',
            'banners',
            'store_settings',
            'tax_settings',
            'serviceable_pincodes',
          ].map((t) => (
            <option key={t} value={t}>
              {t}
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
          pageSize={25}
          totalCount={totalCount}
          onPageChange={setPage}
          emptyState={
            <EmptyState
              icon={Activity}
              title="No audit activity logged yet"
              description="Sensitive admin actions (catalogue, supplier, pricing, order, and settings changes) will appear here."
            />
          }
          columns={[
            {
              key: 'created_at',
              header: 'Timestamp',
              render: (r) => <span className="whitespace-nowrap text-xs text-slate-500">{formatDateTime(r.created_at)}</span>,
            },
            {
              key: 'actor_email',
              header: 'Actor',
              render: (r) => <span className="text-xs font-medium text-[#222222]">{r.actor_email || 'System'}</span>,
            },
            {
              key: 'action',
              header: 'Action',
              render: (r) => <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{r.action}</code>,
            },
            {
              key: 'entity_table',
              header: 'Entity',
              render: (r) => <span className="text-xs text-slate-600">{r.entity_table}</span>,
            },
            {
              key: 'summary',
              header: 'Summary',
              render: (r) => <span className="text-xs text-slate-700">{r.summary}</span>,
            },
          ]}
        />
      )}
    </div>
  );
}
