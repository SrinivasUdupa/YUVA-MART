import { useCallback, useEffect, useMemo, useState } from 'react';
import { Edit2, FolderTree, Plus, Trash2 } from 'lucide-react';
import { deleteCategory, listAllCategories, saveCategory } from '../services/catalogService';
import { ENTITY_STATUSES } from '../lib/constants';
import { slugify } from '../lib/formatters';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';
import { FormField, SelectInput, TextareaInput, TextInput } from '../components/ui/FormField';

const EMPTY_FORM = {
  id: null,
  parent_id: '',
  name: '',
  slug: '',
  description: '',
  display_order: 0,
  status: 'active',
};

export function CategoriesPage() {
  const { adminProfile } = useAuth();
  const toast = useToast();
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await listAllCategories();
      setCategories(list);
    } catch (err) {
      setError(err?.message || 'Failed to load categories.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const byId = useMemo(() => {
    const map = new Map();
    categories.forEach((c) => map.set(c.id, c));
    return map;
  }, [categories]);

  const orderedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const parents = categories.filter((c) => !c.parent_id);
    const result = [];
    for (const parent of parents) {
      const children = categories.filter((c) => c.parent_id === parent.id);
      const parentMatches = !q || parent.name.toLowerCase().includes(q) || parent.slug.includes(q);
      const matchingChildren = children.filter(
        (c) => !q || c.name.toLowerCase().includes(q) || c.slug.includes(q)
      );
      if (parentMatches || matchingChildren.length > 0) {
        result.push({ ...parent, depth: 0 });
        for (const ch of q && !parentMatches ? matchingChildren : children) {
          result.push({ ...ch, depth: 1 });
        }
      }
    }
    // Any deeper or orphaned nodes
    const seen = new Set(result.map((r) => r.id));
    for (const c of categories) {
      if (!seen.has(c.id)) {
        if (!q || c.name.toLowerCase().includes(q) || c.slug.includes(q)) {
          result.push({ ...c, depth: c.parent_id ? 2 : 0 });
        }
      }
    }
    return result;
  }, [categories, search]);

  const openCreate = (parentId = '') => {
    setForm({ ...EMPTY_FORM, parent_id: parentId });
    setFormOpen(true);
  };

  const openEdit = (cat) => {
    setForm({
      id: cat.id,
      parent_id: cat.parent_id || '',
      name: cat.name,
      slug: cat.slug,
      description: cat.description || '',
      display_order: cat.display_order ?? 0,
      status: cat.status,
    });
    setFormOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.slug.trim()) {
      toast.error('Validation error', 'Category name and slug are required.');
      return;
    }
    if (form.id && form.parent_id === form.id) {
      toast.error('Invalid parent', 'A category cannot be its own parent.');
      return;
    }
    setSaving(true);
    try {
      await saveCategory(form, adminProfile);
      toast.success(form.id ? 'Category updated' : 'Category created');
      setFormOpen(false);
      load();
    } catch (err) {
      toast.error('Save failed', err?.message || 'Unable to save category.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteCategory(deleteTarget, adminProfile);
      toast.success('Category deleted');
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(
        'Cannot delete category',
        err?.message?.includes('foreign key')
          ? 'Category has linked subcategories or products. Reassign or deactivate it instead.'
          : err?.message || 'Delete failed.'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Categories & Subcategories"
        description="Manage Yuva Mart's 10 seeded main categories, subcategories, ordering, and active status."
        breadcrumbs={[{ label: 'Catalogue' }, { label: 'Categories' }]}
        actions={
          <button
            type="button"
            onClick={() => openCreate('')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6500] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E05600]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Category
          </button>
        }
      />

      {formOpen && (
        <form onSubmit={handleSave} className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="mb-4 text-base font-semibold text-[#222222]">
            {form.id ? 'Edit Category' : 'New Category / Subcategory'}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="cat-name" label="Name" required>
              <TextInput
                id="cat-name"
                value={form.name}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    name: e.target.value,
                    slug: f.id ? f.slug : slugify(e.target.value),
                  }))
                }
              />
            </FormField>
            <FormField id="cat-slug" label="Slug" required>
              <TextInput
                id="cat-slug"
                value={form.slug}
                onChange={(e) => setForm((f) => ({ ...f, slug: slugify(e.target.value) }))}
              />
            </FormField>
            <FormField id="cat-parent" label="Parent Category (Leave blank for Main Category)">
              <SelectInput
                id="cat-parent"
                value={form.parent_id}
                onChange={(e) => setForm((f) => ({ ...f, parent_id: e.target.value }))}
              >
                <option value="">None (Main Category)</option>
                {categories
                  .filter((c) => c.id !== form.id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.parent_id ? `${byId.get(c.parent_id)?.name || ''} → ` : ''}
                      {c.name}
                    </option>
                  ))}
              </SelectInput>
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField id="cat-order" label="Display Order">
                <TextInput
                  id="cat-order"
                  type="number"
                  value={form.display_order}
                  onChange={(e) => setForm((f) => ({ ...f, display_order: e.target.value }))}
                />
              </FormField>
              <FormField id="cat-status" label="Status">
                <SelectInput
                  id="cat-status"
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
            </div>
            <div className="sm:col-span-2">
              <FormField id="cat-desc" label="Description (Optional)">
                <TextareaInput
                  id="cat-desc"
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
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
              {saving ? 'Saving...' : 'Save Category'}
            </button>
          </div>
        </form>
      )}

      <div className="mb-4 rounded-xl border border-slate-200 bg-white p-3.5">
        <input
          type="search"
          aria-label="Filter categories"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter categories or subcategories by name or slug..."
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-[#FF6500] focus:outline-none"
        />
      </div>

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : orderedRows.length === 0 ? (
        <EmptyState
          icon={FolderTree}
          title="No categories found"
          description="Ensure database_setup.sql seeds have been executed, or add a category manually."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-[#F7F7F7] text-xs font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Category / Subcategory</th>
                  <th className="px-4 py-3">Slug</th>
                  <th className="px-4 py-3">Order</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orderedRows.map((cat) => (
                  <tr key={cat.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className={cat.depth > 0 ? 'pl-6 border-l-2 border-[#FF6500]/40' : ''}>
                        <span className={cat.depth === 0 ? 'font-semibold text-[#222222]' : 'text-slate-700'}>
                          {cat.name}
                        </span>
                        {cat.depth === 0 && (
                          <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600">
                            Main
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">{cat.slug}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{cat.display_order}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={cat.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {cat.depth === 0 && (
                          <button
                            type="button"
                            onClick={() => openCreate(cat.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:border-[#FF6500] hover:text-[#FF6500]"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                            Subcategory
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(cat)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:border-[#FF6500] hover:text-[#FF6500]"
                        >
                          <Edit2 className="h-3 w-3" aria-hidden="true" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(cat)}
                          className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        destructive
        loading={deleting}
        title="Delete Category"
        message={`Delete "${deleteTarget?.name}"? Deletion will fail safely if subcategories or products depend on it; consider setting status to Inactive instead.`}
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
