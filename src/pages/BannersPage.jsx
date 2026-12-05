import { useEffect, useState } from 'react';
import { Edit2, Image, Plus, Trash2 } from 'lucide-react';
import { deleteBanner, listBanners, saveBanner } from '../services/contentSettingsService';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';
import { FormField, SelectInput, TextInput } from '../components/ui/FormField';

const EMPTY_BANNER = {
  id: null,
  slot: 'homepage_hero',
  title: '',
  subtitle: '',
  image_path: '',
  cta_label: '',
  cta_url: '',
  display_order: 0,
  is_active: false,
};

export function BannersPage() {
  const { adminProfile } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_BANNER);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setRows(await listBanners());
    } catch (err) {
      setError(err?.message || 'Failed to load banners.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error('Title required', 'Enter a banner title.');
      return;
    }
    setSaving(true);
    try {
      await saveBanner(form, adminProfile);
      toast.success(form.id ? 'Banner updated' : 'Banner created');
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
    setSaving(true);
    try {
      await deleteBanner(deleteTarget, adminProfile);
      toast.success('Banner deleted');
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error('Delete failed', err?.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Banners & Homepage Content"
        description="Manage banner slots, copy, CTAs, ordering, and schedules for future storefront consumption."
        breadcrumbs={[{ label: 'Operations' }, { label: 'Banners & Content' }]}
        actions={
          <button
            type="button"
            onClick={() => {
              setForm(EMPTY_BANNER);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6500] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E05600]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Banner
          </button>
        }
      />

      {formOpen && (
        <form onSubmit={handleSave} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="mb-4 text-base font-semibold text-[#222222]">
            {form.id ? 'Edit Banner' : 'Create Banner'}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <FormField id="bn-slot" label="Placement Slot">
              <SelectInput
                id="bn-slot"
                value={form.slot}
                onChange={(e) => setForm((f) => ({ ...f, slot: e.target.value }))}
              >
                <option value="homepage_hero">Homepage Hero</option>
                <option value="campaign_banner">Campaign Banner</option>
                <option value="category_promo">Category Promo</option>
              </SelectInput>
            </FormField>
            <FormField id="bn-title" label="Title" required>
              <TextInput
                id="bn-title"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              />
            </FormField>
            <FormField id="bn-sub" label="Subtitle">
              <TextInput
                id="bn-sub"
                value={form.subtitle}
                onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))}
              />
            </FormField>
            <FormField id="bn-img" label="Image Path / URL">
              <TextInput
                id="bn-img"
                value={form.image_path}
                onChange={(e) => setForm((f) => ({ ...f, image_path: e.target.value }))}
              />
            </FormField>
            <FormField id="bn-cta" label="CTA Label">
              <TextInput
                id="bn-cta"
                value={form.cta_label}
                onChange={(e) => setForm((f) => ({ ...f, cta_label: e.target.value }))}
              />
            </FormField>
            <FormField id="bn-url" label="CTA Destination">
              <TextInput
                id="bn-url"
                value={form.cta_url}
                onChange={(e) => setForm((f) => ({ ...f, cta_url: e.target.value }))}
              />
            </FormField>
            <FormField id="bn-order" label="Display Order">
              <TextInput
                id="bn-order"
                type="number"
                value={form.display_order}
                onChange={(e) => setForm((f) => ({ ...f, display_order: e.target.value }))}
              />
            </FormField>
            <div className="flex items-end pb-2">
              <label className="flex items-center gap-2 text-sm font-medium text-[#222222]">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-[#FF6500]"
                />
                Active
              </label>
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#FF6500] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E05600]"
            >
              Save Banner
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Image}
          title="No banners configured yet"
          description="Add homepage hero or promotional campaign banners when creative assets and approved claims are ready."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {rows.map((b) => (
            <div key={b.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#FF6500]">
                    {b.slot} · Order {b.display_order}
                  </span>
                  <h3 className="mt-0.5 text-base font-bold text-[#222222]">{b.title}</h3>
                  {b.subtitle && <p className="text-xs text-slate-600">{b.subtitle}</p>}
                </div>
                <StatusBadge status={b.is_active ? 'active' : 'inactive'} />
              </div>
              <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setForm({
                      id: b.id,
                      slot: b.slot,
                      title: b.title,
                      subtitle: b.subtitle || '',
                      image_path: b.image_path || '',
                      cta_label: b.cta_label || '',
                      cta_url: b.cta_url || '',
                      display_order: b.display_order ?? 0,
                      is_active: b.is_active,
                    });
                    setFormOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700"
                >
                  <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(b)}
                  className="inline-flex items-center gap-1 rounded border border-red-200 px-2.5 py-1 text-xs font-medium text-red-700"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        destructive
        loading={saving}
        title="Delete Banner"
        message={`Delete banner "${deleteTarget?.title}"?`}
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
