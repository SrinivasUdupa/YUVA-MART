import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Boxes, Edit2, History, Plus } from 'lucide-react';
import {
  listAvailabilityHistory,
  listSupplierLookupOptions,
  listSupplierProducts,
  saveSupplierProductMapping,
} from '../services/supplierService';
import { SUPPLIER_AVAILABILITY_STATUSES } from '../lib/constants';
import { formatDateTime, formatINR, isAvailabilityStale } from '../lib/formatters';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';
import { FormField, SelectInput, TextInput } from '../components/ui/FormField';

const EMPTY_MAPPING = {
  id: null,
  supplier_id: '',
  product_id: '',
  variant_id: '',
  supplier_sku: '',
  wholesale_cost: '',
  availability_status: 'unverified',
  reported_quantity: '',
  availability_source: 'manual_admin_entry',
  notes: '',
};

export function SupplierAvailabilityPage() {
  const { adminProfile } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [lookups, setLookups] = useState({ suppliers: [], products: [] });
  const [search, setSearch] = useState('');
  const [availFilter, setAvailFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_MAPPING);
  const [saving, setSaving] = useState(false);
  const [historyRows, setHistoryRows] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [res, opts] = await Promise.all([
        listSupplierProducts({ search, availabilityStatus: availFilter, page, pageSize: 20 }),
        listSupplierLookupOptions(),
      ]);
      setRows(res.rows);
      setTotalCount(res.count);
      setLookups(opts);
    } catch (err) {
      setError(err?.message || 'Failed to load supplier availability.');
    } finally {
      setLoading(false);
    }
  }, [search, availFilter, page]);

  useEffect(() => {
    load();
  }, [load]);

  const selectedProduct = lookups.products.find((p) => p.id === form.product_id);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.supplier_id || !form.product_id || form.wholesale_cost === '') {
      toast.error('Missing fields', 'Supplier, product, and wholesale cost (INR) are required.');
      return;
    }
    setSaving(true);
    try {
      await saveSupplierProductMapping(form, adminProfile);
      toast.success(form.id ? 'Supplier availability updated' : 'Supplier mapping added');
      setFormOpen(false);
      load();
    } catch (err) {
      toast.error('Save failed', err?.message);
    } finally {
      setSaving(false);
    }
  };

  const openHistory = async (row) => {
    try {
      const hist = await listAvailabilityHistory(row.id);
      setHistoryRows({ row, items: hist });
    } catch (err) {
      toast.error('Failed to load history', err?.message);
    }
  };

  return (
    <div>
      <PageHeader
        title="Supplier Availability & Product Mappings"
        description="Track supplier-reported availability, optional supplier-reported quantity, wholesale cost, and check timestamps. Yuva Mart does NOT hold owned warehouse stock at launch."
        breadcrumbs={[{ label: 'Supply & Pricing' }, { label: 'Supplier Availability' }]}
        actions={
          <button
            type="button"
            onClick={() => {
              setForm(EMPTY_MAPPING);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6500] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E05600]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Map Supplier & Availability
          </button>
        }
      />

      <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
        <strong>Supplier-Direct Model:</strong> Quantities shown here are{' '}
        <em>supplier-reported estimates</em> only—never Yuva Mart warehouse inventory. Records older
        than 7 days are flagged as stale for manual re-verification.
      </div>

      {formOpen && (
        <form onSubmit={handleSave} className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="mb-4 text-base font-semibold text-[#222222]">
            {form.id ? 'Update Supplier Availability & Cost' : 'New Supplier-Product Mapping'}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <FormField id="sp-supplier" label="Supplier" required>
              <SelectInput
                id="sp-supplier"
                disabled={Boolean(form.id)}
                value={form.supplier_id}
                onChange={(e) => setForm((f) => ({ ...f, supplier_id: e.target.value }))}
              >
                <option value="">Select supplier...</option>
                {lookups.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.display_name} ({s.supplier_code})
                  </option>
                ))}
              </SelectInput>
            </FormField>
            <FormField id="sp-product" label="Product" required>
              <SelectInput
                id="sp-product"
                disabled={Boolean(form.id)}
                value={form.product_id}
                onChange={(e) => setForm((f) => ({ ...f, product_id: e.target.value, variant_id: '' }))}
              >
                <option value="">Select product...</option>
                {lookups.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.sku})
                  </option>
                ))}
              </SelectInput>
            </FormField>
            <FormField id="sp-variant" label="Variant (Optional)">
              <SelectInput
                id="sp-variant"
                disabled={Boolean(form.id) || !selectedProduct?.variants?.length}
                value={form.variant_id}
                onChange={(e) => setForm((f) => ({ ...f, variant_id: e.target.value }))}
              >
                <option value="">Product-level / No specific variant</option>
                {(selectedProduct?.variants || []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title} ({v.sku})
                  </option>
                ))}
              </SelectInput>
            </FormField>
            <FormField id="sp-sku" label="Supplier SKU / Reference">
              <TextInput
                id="sp-sku"
                value={form.supplier_sku}
                onChange={(e) => setForm((f) => ({ ...f, supplier_sku: e.target.value }))}
              />
            </FormField>
            <FormField id="sp-cost" label="Wholesale Cost (INR)" required>
              <TextInput
                id="sp-cost"
                type="number"
                step="0.01"
                min="0"
                value={form.wholesale_cost}
                onChange={(e) => setForm((f) => ({ ...f, wholesale_cost: e.target.value }))}
              />
            </FormField>
            <FormField id="sp-avail" label="Supplier-Reported Availability">
              <SelectInput
                id="sp-avail"
                value={form.availability_status}
                onChange={(e) => setForm((f) => ({ ...f, availability_status: e.target.value }))}
              >
                {SUPPLIER_AVAILABILITY_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </SelectInput>
            </FormField>
            <FormField id="sp-qty" label="Supplier-Reported Qty (Optional)">
              <TextInput
                id="sp-qty"
                type="number"
                min="0"
                value={form.reported_quantity}
                onChange={(e) => setForm((f) => ({ ...f, reported_quantity: e.target.value }))}
                placeholder="Leave blank if unknown"
              />
            </FormField>
            <FormField id="sp-source" label="Check Source">
              <TextInput
                id="sp-source"
                value={form.availability_source}
                onChange={(e) => setForm((f) => ({ ...f, availability_source: e.target.value }))}
                placeholder="e.g., phone_call, whatsapp_sheet, manual_admin_entry"
              />
            </FormField>
            <FormField id="sp-notes" label="Notes">
              <TextInput
                id="sp-notes"
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </FormField>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#FF6500] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E05600] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Availability'}
            </button>
          </div>
        </form>
      )}

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search by supplier SKU or notes..."
        onReset={() => {
          setSearch('');
          setAvailFilter('');
          setPage(1);
        }}
      >
        <select
          aria-label="Filter by supplier availability"
          value={availFilter}
          onChange={(e) => {
            setAvailFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All availability statuses</option>
          {SUPPLIER_AVAILABILITY_STATUSES.map((s) => (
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
              icon={Boxes}
              title="No supplier-product mappings yet"
              description="Link products or variants to suppliers to track wholesale costs and supplier-reported availability."
            />
          }
          columns={[
            {
              key: 'product',
              header: 'Product / Variant',
              render: (row) => (
                <div className="text-xs">
                  <p className="font-semibold text-[#222222]">{row.product?.name || '—'}</p>
                  {row.variant && <p className="text-slate-600">{row.variant.title}</p>}
                  <p className="text-slate-400">SKU: {row.variant?.sku || row.product?.sku}</p>
                </div>
              ),
            },
            {
              key: 'supplier',
              header: 'Supplier',
              render: (row) => (
                <div className="text-xs">
                  <p className="font-medium text-[#222222]">{row.supplier?.display_name}</p>
                  <p className="text-slate-500">Ref: {row.supplier_sku || '—'}</p>
                </div>
              ),
            },
            {
              key: 'wholesale_cost',
              header: 'Wholesale Cost',
              render: (row) => <span className="font-semibold text-[#222222]">{formatINR(row.wholesale_cost)}</span>,
            },
            {
              key: 'availability_status',
              header: 'Supplier Availability',
              render: (row) => (
                <div className="space-y-1">
                  <StatusBadge status={row.availability_status} />
                  <p className="text-xs text-slate-500">
                    Reported qty: {row.reported_quantity ?? 'Not reported'}
                  </p>
                </div>
              ),
            },
            {
              key: 'last_checked_at',
              header: 'Last Checked',
              render: (row) => {
                const stale = isAvailabilityStale(row.last_checked_at);
                return (
                  <div className="text-xs">
                    <p>{formatDateTime(row.last_checked_at)}</p>
                    {stale && (
                      <span className="mt-1 inline-flex items-center gap-1 font-medium text-amber-700">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        Stale (&gt;7d)
                      </span>
                    )}
                  </div>
                );
              },
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (row) => (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setForm({
                        id: row.id,
                        supplier_id: row.supplier_id,
                        product_id: row.product_id,
                        variant_id: row.variant_id || '',
                        supplier_sku: row.supplier_sku || '',
                        wholesale_cost: row.wholesale_cost,
                        availability_status: row.availability_status,
                        reported_quantity: row.reported_quantity ?? '',
                        availability_source: row.availability_source || 'manual_admin_entry',
                        notes: row.notes || '',
                      });
                      setFormOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#FF6500] hover:text-[#FF6500]"
                  >
                    <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Update
                  </button>
                  <button
                    type="button"
                    onClick={() => openHistory(row)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <History className="h-3.5 w-3.5" aria-hidden="true" />
                    History
                  </button>
                </div>
              ),
            },
          ]}
        />
      )}

      {historyRows && (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#222222]">
              Availability History: {historyRows.row.product?.name} ({historyRows.row.supplier?.display_name})
            </h3>
            <button
              type="button"
              onClick={() => setHistoryRows(null)}
              className="text-xs font-medium text-slate-500 hover:text-[#222222]"
            >
              Close
            </button>
          </div>
          {historyRows.items.length === 0 ? (
            <p className="text-xs text-slate-500">No history entries recorded yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {historyRows.items.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <StatusBadge status={h.new_status} /> · Qty: {h.new_quantity ?? 'N/A'} · Source:{' '}
                    <code>{h.source}</code>
                  </span>
                  <span className="text-slate-500">
                    {formatDateTime(h.checked_at)} ({h.recorder?.email || 'Admin'})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
