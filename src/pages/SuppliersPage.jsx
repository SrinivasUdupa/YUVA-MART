import { useCallback, useEffect, useState } from 'react';
import { Edit2, Plus, Trash2, Warehouse } from 'lucide-react';
import { deleteSupplier, listSuppliers, saveSupplier } from '../services/supplierService';
import { ENTITY_STATUSES } from '../lib/constants';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';
import { FormField, SelectInput, TextareaInput, TextInput } from '../components/ui/FormField';

const EMPTY_SUPPLIER = {
  id: null,
  supplier_code: '',
  business_name: '',
  display_name: '',
  contact_person: '',
  phone: '',
  email: '',
  address_line1: '',
  city: '',
  district: '',
  state: 'Karnataka',
  pincode: '',
  gstin: '',
  notes: '',
  status: 'active',
};

export function SuppliersPage() {
  const { adminProfile } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_SUPPLIER);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listSuppliers({ search, status: statusFilter, page, pageSize: 20 });
      setRows(res.rows);
      setTotalCount(res.count);
    } catch (err) {
      setError(err?.message || 'Failed to load suppliers.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, page]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setForm(EMPTY_SUPPLIER);
    setFormOpen(true);
  };

  const openEdit = (sup) => {
    setForm({
      id: sup.id,
      supplier_code: sup.supplier_code,
      business_name: sup.business_name,
      display_name: sup.display_name,
      contact_person: sup.contact_person || '',
      phone: sup.phone || '',
      email: sup.email || '',
      address_line1: sup.address_line1 || '',
      city: sup.city || '',
      district: sup.district || '',
      state: sup.state || '',
      pincode: sup.pincode || '',
      gstin: sup.gstin || '',
      notes: sup.notes || '',
      status: sup.status,
    });
    setFormOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.supplier_code.trim() || !form.business_name.trim() || !form.display_name.trim()) {
      toast.error('Validation error', 'Supplier code, business name, and display name are required.');
      return;
    }
    setSaving(true);
    try {
      await saveSupplier(form, adminProfile);
      toast.success(form.id ? 'Supplier updated' : 'Supplier created');
      setFormOpen(false);
      load();
    } catch (err) {
      toast.error('Save failed', err?.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteSupplier(deleteTarget, adminProfile);
      toast.success('Supplier deleted');
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(
        'Cannot delete supplier',
        err?.message?.includes('foreign key')
          ? 'Supplier is linked to products or historical orders. Set status to Inactive instead.'
          : err?.message
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Suppliers / Dealers"
        description="Manage sourcing and fulfilment partners (suppliers are NOT marketplace sellers or brands)."
        breadcrumbs={[{ label: 'Supply & Pricing' }, { label: 'Suppliers' }]}
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6500] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E05600]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Supplier
          </button>
        }
      />

      {formOpen && (
        <form onSubmit={handleSave} className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="mb-4 text-base font-semibold text-[#222222]">
            {form.id ? 'Edit Supplier' : 'New Supplier'}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <FormField id="sup-code" label="Supplier Code" required>
              <TextInput
                id="sup-code"
                value={form.supplier_code}
                onChange={(e) => setForm((f) => ({ ...f, supplier_code: e.target.value }))}
                placeholder="SUP-UDU-01"
              />
            </FormField>
            <FormField id="sup-display" label="Display Name" required>
              <TextInput
                id="sup-display"
                value={form.display_name}
                onChange={(e) => setForm((f) => ({ ...f, display_name: e.target.value }))}
              />
            </FormField>
            <FormField id="sup-biz" label="Legal / Business Name" required>
              <TextInput
                id="sup-biz"
                value={form.business_name}
                onChange={(e) => setForm((f) => ({ ...f, business_name: e.target.value }))}
              />
            </FormField>
            <FormField id="sup-contact" label="Contact Person">
              <TextInput
                id="sup-contact"
                value={form.contact_person}
                onChange={(e) => setForm((f) => ({ ...f, contact_person: e.target.value }))}
              />
            </FormField>
            <FormField id="sup-phone" label="Phone">
              <TextInput
                id="sup-phone"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
              />
            </FormField>
            <FormField id="sup-email" label="Email">
              <TextInput
                id="sup-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              />
            </FormField>
            <FormField id="sup-city" label="City">
              <TextInput
                id="sup-city"
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                placeholder="e.g., Udupi, Mangaluru, Bengaluru"
              />
            </FormField>
            <FormField id="sup-state" label="State">
              <TextInput
                id="sup-state"
                value={form.state}
                onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
              />
            </FormField>
            <FormField id="sup-pin" label="PIN Code">
              <TextInput
                id="sup-pin"
                value={form.pincode}
                onChange={(e) => setForm((f) => ({ ...f, pincode: e.target.value }))}
              />
            </FormField>
            <FormField id="sup-gstin" label="Supplier GSTIN (Optional, only if provided)">
              <TextInput
                id="sup-gstin"
                value={form.gstin}
                onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value }))}
              />
            </FormField>
            <FormField id="sup-status" label="Status">
              <SelectInput
                id="sup-status"
                value={form.status}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
              >
                {ENTITY_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </SelectInput>
            </FormField>
            <FormField id="sup-addr" label="Address Line 1">
              <TextInput
                id="sup-addr"
                value={form.address_line1}
                onChange={(e) => setForm((f) => ({ ...f, address_line1: e.target.value }))}
              />
            </FormField>
            <div className="sm:col-span-2 lg:col-span-3">
              <FormField id="sup-notes" label="Notes">
                <TextareaInput
                  id="sup-notes"
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                />
              </FormField>
            </div>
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
              {saving ? 'Saving...' : 'Save Supplier'}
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
        searchPlaceholder="Search suppliers by name, code, or city..."
        onReset={() => {
          setSearch('');
          setStatusFilter('');
          setPage(1);
        }}
      >
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          {ENTITY_STATUSES.map((s) => (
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
              icon={Warehouse}
              title="No suppliers recorded yet"
              description="Add real suppliers, wholesalers, or manufacturers as you onboard them. Do not add fabricated suppliers."
              action={
                <button
                  type="button"
                  onClick={openCreate}
                  className="rounded-lg bg-[#FF6500] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E05600]"
                >
                  Add Supplier
                </button>
              }
            />
          }
          columns={[
            {
              key: 'display_name',
              header: 'Supplier',
              render: (row) => (
                <div>
                  <p className="font-semibold text-[#222222]">{row.display_name}</p>
                  <p className="text-xs text-slate-500">
                    {row.supplier_code} · {row.business_name}
                  </p>
                </div>
              ),
            },
            {
              key: 'contact',
              header: 'Contact',
              render: (row) => (
                <div className="text-xs">
                  <p>{row.contact_person || '—'}</p>
                  <p className="text-slate-500">{row.phone || row.email || 'No contact info'}</p>
                </div>
              ),
            },
            {
              key: 'location',
              header: 'Location',
              render: (row) => (
                <span className="text-xs text-slate-600">
                  {[row.city, row.state, row.pincode].filter(Boolean).join(', ') || '—'}
                </span>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              render: (row) => <StatusBadge status={row.status} />,
            },
            {
              key: 'actions',
              header: 'Actions',
              render: (row) => (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(row)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-[#FF6500] hover:text-[#FF6500]"
                  >
                    <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(row)}
                    className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </button>
                </div>
              ),
            },
          ]}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        destructive
        loading={deleting}
        title="Delete Supplier"
        message={`Delete "${deleteTarget?.display_name}"? Deletion is blocked if products or orders reference this supplier.`}
        confirmLabel="Delete Supplier"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
