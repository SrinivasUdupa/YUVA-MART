import { useCallback, useEffect, useState } from 'react';
import { Award, Edit2, Plus, Trash2 } from 'lucide-react';
import { deleteBrand, listBrands, saveBrand } from '../services/catalogService';
import { ENTITY_STATUSES } from '../lib/constants';
import { slugify } from '../lib/formatters';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { DataTable } from '../components/ui/DataTable';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';
import { FormField, SelectInput, TextareaInput, TextInput } from '../components/ui/FormField';

const EMPTY_FORM = {
  id: null,
  name: '',
  slug: '',
  website_url: '',
  logo_path: '',
  description: '',
  status: 'active',
};

export function BrandsPage() {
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
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await listBrands({ search, status: statusFilter, page, pageSize: 20 });
      setRows(res.rows);
      setTotalCount(res.count);
    } catch (err) {
      setError(err?.message || 'Failed to load brands.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, page]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (brand) => {
    setForm({
      id: brand.id,
      name: brand.name,
      slug: brand.slug,
      website_url: brand.website_url || '',
      logo_path: brand.logo_path || '',
      description: brand.description || '',
      status: brand.status,
    });
    setFormOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.slug.trim()) {
      toast.error('Validation error', 'Brand name and slug are required.');
      return;
    }
    setSaving(true);
    try {
      await saveBrand(form, adminProfile);
      toast.success(form.id ? 'Brand updated' : 'Brand created');
      setFormOpen(false);
      load();
    } catch (err) {
      toast.error('Failed to save brand', err?.message || 'Check unique slug constraints.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteBrand(deleteTarget, adminProfile);
      toast.success('Brand deleted');
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(
        'Cannot delete brand',
        err?.message?.includes('foreign key')
          ? 'This brand is linked to existing products. Reassign or deactivate it instead.'
          : err?.message || 'Delete failed.'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Brands"
        description="Manage product brands (brands are separate from suppliers/wholesalers)."
        breadcrumbs={[{ label: 'Catalogue' }, { label: 'Brands' }]}
        actions={
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6500] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E05600]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Brand
          </button>
        }
      />

      {formOpen && (
        <form
          onSubmit={handleSave}
          className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
        >
          <h2 className="mb-4 text-base font-semibold text-[#222222]">
            {form.id ? 'Edit Brand' : 'New Brand'}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="brand-name" label="Brand Name" required>
              <TextInput
                id="brand-name"
                value={form.name}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    name: e.target.value,
                    slug: f.id ? f.slug : slugify(e.target.value),
                  }))
                }
                placeholder="e.g., Boat, Milton, Allen Solly"
              />
            </FormField>
            <FormField id="brand-slug" label="Slug" required>
              <TextInput
                id="brand-slug"
                value={form.slug}
                onChange={(e) => setForm((f) => ({ ...f, slug: slugify(e.target.value) }))}
                placeholder="e.g., boat"
              />
            </FormField>
            <FormField id="brand-status" label="Status">
              <SelectInput
                id="brand-status"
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
            <FormField id="brand-website" label="Website URL (Optional)">
              <TextInput
                id="brand-website"
                type="url"
                value={form.website_url}
                onChange={(e) => setForm((f) => ({ ...f, website_url: e.target.value }))}
                placeholder="https://..."
              />
            </FormField>
            <div className="sm:col-span-2">
              <FormField id="brand-desc" label="Description (Optional)">
                <TextareaInput
                  id="brand-desc"
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  rows={2}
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
              {saving ? 'Saving...' : 'Save Brand'}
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
        searchPlaceholder="Search brands by name or slug..."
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
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#222222]"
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
              icon={Award}
              title="No brands found"
              description="Add brands before creating products. Brands represent manufacturers/labels, separate from suppliers."
              action={
                <button
                  type="button"
                  onClick={openCreate}
                  className="rounded-lg bg-[#FF6500] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E05600]"
                >
                  Add First Brand
                </button>
              }
            />
          }
          columns={[
            {
              key: 'name',
              header: 'Brand',
              render: (row) => (
                <div>
                  <p className="font-semibold text-[#222222]">{row.name}</p>
                  <p className="text-xs text-slate-500">{row.slug}</p>
                </div>
              ),
            },
            {
              key: 'website_url',
              header: 'Website',
              render: (row) =>
                row.website_url ? (
                  <a
                    href={row.website_url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-medium text-[#FF6500] hover:underline"
                  >
                    {row.website_url}
                  </a>
                ) : (
                  <span className="text-xs text-slate-400">—</span>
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
        title="Delete Brand"
        message={`Are you sure you want to delete "${deleteTarget?.name}"? Deletion is blocked if products are linked.`}
        confirmLabel="Delete Brand"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
