import { useCallback, useEffect, useState } from 'react';
import { BadgePercent, Edit2, Plus, Trash2 } from 'lucide-react';
import {
  deleteCoupon,
  deletePromotion,
  listCoupons,
  listPromotions,
  saveCoupon,
  savePromotion,
} from '../services/promotionService';
import { ENTITY_STATUSES } from '../lib/constants';
import { formatDate, formatINR, slugify } from '../lib/formatters';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';
import { FormField, SelectInput, TextInput } from '../components/ui/FormField';

const EMPTY_COUPON = {
  id: null,
  code: '',
  description: '',
  discount_type: 'percentage',
  discount_value: '',
  min_order_amount: '',
  max_discount_amount: '',
  usage_limit: '',
  per_customer_limit: '',
  starts_at: '',
  ends_at: '',
  status: 'draft',
};

const EMPTY_PROMO = {
  id: null,
  name: '',
  slug: '',
  promotion_type: 'campaign',
  description: '',
  discount_type: 'percentage',
  discount_value: '',
  starts_at: '',
  ends_at: '',
  status: 'draft',
};

export function PromotionsPage() {
  const { adminProfile } = useAuth();
  const toast = useToast();
  const [coupons, setCoupons] = useState([]);
  const [promotions, setPromotions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [couponFormOpen, setCouponFormOpen] = useState(false);
  const [couponForm, setCouponForm] = useState(EMPTY_COUPON);
  const [promoFormOpen, setPromoFormOpen] = useState(false);
  const [promoForm, setPromoForm] = useState(EMPTY_PROMO);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [c, p] = await Promise.all([listCoupons(), listPromotions()]);
      setCoupons(c);
      setPromotions(p);
    } catch (err) {
      setError(err?.message || 'Failed to load promotions and coupons.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveCoupon = async (e) => {
    e.preventDefault();
    if (!couponForm.code.trim() || !couponForm.discount_value) {
      toast.error('Validation error', 'Coupon code and discount value are required.');
      return;
    }
    setSaving(true);
    try {
      await saveCoupon(couponForm, null, adminProfile);
      toast.success(couponForm.id ? 'Coupon updated' : 'Coupon created');
      setCouponFormOpen(false);
      load();
    } catch (err) {
      toast.error('Failed to save coupon', err?.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSavePromo = async (e) => {
    e.preventDefault();
    if (!promoForm.name.trim() || !promoForm.slug.trim()) {
      toast.error('Validation error', 'Campaign name and slug are required.');
      return;
    }
    setSaving(true);
    try {
      await savePromotion(promoForm, adminProfile);
      toast.success(promoForm.id ? 'Promotion updated' : 'Promotion created');
      setPromoFormOpen(false);
      load();
    } catch (err) {
      toast.error('Failed to save promotion', err?.message);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      if (deleteTarget.type === 'coupon') {
        await deleteCoupon(deleteTarget.item, adminProfile);
      } else {
        await deletePromotion(deleteTarget.item, adminProfile);
      }
      toast.success('Deleted');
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
        title="Promotions & Coupons"
        description="Manage coupon codes and promotional campaigns. Checkout coupon validation will run server-side in a future phase."
        breadcrumbs={[{ label: 'Supply & Pricing' }, { label: 'Promotions & Coupons' }]}
        actions={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setPromoForm(EMPTY_PROMO);
                setPromoFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#222222] hover:border-[#FF6500]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Campaign
            </button>
            <button
              type="button"
              onClick={() => {
                setCouponForm(EMPTY_COUPON);
                setCouponFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6500] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#E05600]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              New Coupon
            </button>
          </div>
        }
      />

      {couponFormOpen && (
        <form onSubmit={handleSaveCoupon} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="mb-4 text-base font-semibold text-[#222222]">
            {couponForm.id ? 'Edit Coupon' : 'Create Coupon'}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <FormField id="cp-code" label="Coupon Code" required>
              <TextInput
                id="cp-code"
                value={couponForm.code}
                onChange={(e) => setCouponForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                placeholder="WELCOME10"
              />
            </FormField>
            <FormField id="cp-type" label="Discount Type">
              <SelectInput
                id="cp-type"
                value={couponForm.discount_type}
                onChange={(e) => setCouponForm((f) => ({ ...f, discount_type: e.target.value }))}
              >
                <option value="percentage">Percentage (%)</option>
                <option value="fixed">Fixed Amount (INR)</option>
              </SelectInput>
            </FormField>
            <FormField id="cp-val" label="Discount Value" required>
              <TextInput
                id="cp-val"
                type="number"
                step="0.01"
                min="0.01"
                value={couponForm.discount_value}
                onChange={(e) => setCouponForm((f) => ({ ...f, discount_value: e.target.value }))}
              />
            </FormField>
            <FormField id="cp-status" label="Status">
              <SelectInput
                id="cp-status"
                value={couponForm.status}
                onChange={(e) => setCouponForm((f) => ({ ...f, status: e.target.value }))}
              >
                {ENTITY_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </SelectInput>
            </FormField>
            <FormField id="cp-min" label="Min Order Amount (INR)">
              <TextInput
                id="cp-min"
                type="number"
                min="0"
                step="0.01"
                value={couponForm.min_order_amount}
                onChange={(e) => setCouponForm((f) => ({ ...f, min_order_amount: e.target.value }))}
              />
            </FormField>
            <FormField id="cp-max" label="Max Discount Cap (INR)">
              <TextInput
                id="cp-max"
                type="number"
                min="0"
                step="0.01"
                value={couponForm.max_discount_amount}
                onChange={(e) => setCouponForm((f) => ({ ...f, max_discount_amount: e.target.value }))}
              />
            </FormField>
            <FormField id="cp-limit" label="Total Usage Limit">
              <TextInput
                id="cp-limit"
                type="number"
                min="1"
                value={couponForm.usage_limit}
                onChange={(e) => setCouponForm((f) => ({ ...f, usage_limit: e.target.value }))}
              />
            </FormField>
            <FormField id="cp-desc" label="Description">
              <TextInput
                id="cp-desc"
                value={couponForm.description}
                onChange={(e) => setCouponForm((f) => ({ ...f, description: e.target.value }))}
              />
            </FormField>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCouponFormOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#FF6500] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E05600]"
            >
              Save Coupon
            </button>
          </div>
        </form>
      )}

      {promoFormOpen && (
        <form onSubmit={handleSavePromo} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="mb-4 text-base font-semibold text-[#222222]">
            {promoForm.id ? 'Edit Campaign' : 'Create Promotional Campaign'}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <FormField id="pm-name" label="Campaign Name" required>
              <TextInput
                id="pm-name"
                value={promoForm.name}
                onChange={(e) =>
                  setPromoForm((f) => ({
                    ...f,
                    name: e.target.value,
                    slug: f.id ? f.slug : slugify(e.target.value),
                  }))
                }
              />
            </FormField>
            <FormField id="pm-slug" label="Slug" required>
              <TextInput
                id="pm-slug"
                value={promoForm.slug}
                onChange={(e) => setPromoForm((f) => ({ ...f, slug: slugify(e.target.value) }))}
              />
            </FormField>
            <FormField id="pm-status" label="Status">
              <SelectInput
                id="pm-status"
                value={promoForm.status}
                onChange={(e) => setPromoForm((f) => ({ ...f, status: e.target.value }))}
              >
                {ENTITY_STATUSES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </SelectInput>
            </FormField>
            <FormField id="pm-desc" label="Description">
              <TextInput
                id="pm-desc"
                value={promoForm.description}
                onChange={(e) => setPromoForm((f) => ({ ...f, description: e.target.value }))}
              />
            </FormField>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPromoFormOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#222222] px-4 py-2 text-sm font-semibold text-white"
            >
              Save Campaign
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 text-base font-semibold text-[#222222]">Coupons</h2>
            {coupons.length === 0 ? (
              <EmptyState
                icon={BadgePercent}
                title="No coupons configured"
                description="Create coupons when promotional rules are ready."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-[#F7F7F7] font-semibold uppercase text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5">Code</th>
                      <th className="px-3 py-2.5">Discount</th>
                      <th className="px-3 py-2.5">Min Order / Cap</th>
                      <th className="px-3 py-2.5">Usage</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {coupons.map((c) => (
                      <tr key={c.id}>
                        <td className="px-3 py-2.5 font-bold text-[#222222]">{c.code}</td>
                        <td className="px-3 py-2.5">
                          {c.discount_type === 'percentage'
                            ? `${c.discount_value}%`
                            : formatINR(c.discount_value)}
                        </td>
                        <td className="px-3 py-2.5">
                          Min: {formatINR(c.min_order_amount)} · Cap: {formatINR(c.max_discount_amount)}
                        </td>
                        <td className="px-3 py-2.5">
                          {c.used_count} / {c.usage_limit ?? '∞'}
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge status={c.status} />
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setCouponForm({
                                  id: c.id,
                                  code: c.code,
                                  description: c.description || '',
                                  discount_type: c.discount_type,
                                  discount_value: c.discount_value,
                                  min_order_amount: c.min_order_amount ?? '',
                                  max_discount_amount: c.max_discount_amount ?? '',
                                  usage_limit: c.usage_limit ?? '',
                                  per_customer_limit: c.per_customer_limit ?? '',
                                  starts_at: c.starts_at || '',
                                  ends_at: c.ends_at || '',
                                  status: c.status,
                                });
                                setCouponFormOpen(true);
                              }}
                              className="inline-flex items-center gap-1 text-slate-700 hover:text-[#FF6500]"
                            >
                              <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget({ type: 'coupon', item: c })}
                              className="inline-flex items-center gap-1 text-red-600 hover:underline"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-3 text-base font-semibold text-[#222222]">Promotional Campaigns</h2>
            {promotions.length === 0 ? (
              <p className="text-xs text-slate-500">No promotional campaigns created yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-[#F7F7F7] font-semibold uppercase text-slate-600">
                    <tr>
                      <th className="px-3 py-2.5">Campaign</th>
                      <th className="px-3 py-2.5">Window</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {promotions.map((p) => (
                      <tr key={p.id}>
                        <td className="px-3 py-2.5 font-semibold text-[#222222]">{p.name}</td>
                        <td className="px-3 py-2.5">
                          {formatDate(p.starts_at)} – {formatDate(p.ends_at)}
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge status={p.status} />
                        </td>
                        <td className="px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => setDeleteTarget({ type: 'promotion', item: p })}
                            className="inline-flex items-center gap-1 text-red-600 hover:underline"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        destructive
        loading={saving}
        title="Confirm Delete"
        message="Are you sure you want to delete this record?"
        confirmLabel="Delete"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
