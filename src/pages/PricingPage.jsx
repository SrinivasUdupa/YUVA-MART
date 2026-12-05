import { useCallback, useEffect, useState } from 'react';
import { Calculator, Edit2, IndianRupee } from 'lucide-react';
import { listPriceHistory, listPricingItems, updateProductOrVariantPricing } from '../services/pricingService';
import {
  calculateGrossMarginPercent,
  calculateMarkupPercent,
  computeSellingPriceFromMargin,
  computeSellingPriceFromMarkup,
  formatDateTime,
  formatINR,
  validatePricingFields,
} from '../lib/formatters';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { SearchFilterBar } from '../components/ui/SearchFilterBar';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/States';
import { FormField, TextInput } from '../components/ui/FormField';

export function PricingPage() {
  const { adminProfile } = useAuth();
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [history, setHistory] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [editing, setEditing] = useState(null);
  const [editForm, setEditForm] = useState({ mrp: '', selling_price: '', promo_price: '', reason: '' });
  const [helperPct, setHelperPct] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [res, hist] = await Promise.all([
        listPricingItems({ search, page: 1, pageSize: 30 }),
        listPriceHistory(20),
      ]);
      setProducts(res.rows);
      setHistory(hist);
    } catch (err) {
      setError(err?.message || 'Failed to load pricing.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    load();
  }, [load]);

  // Flatten simple products + variant rows for clear variant-level pricing
  const flatRows = [];
  for (const p of products) {
    if (p.has_variants && p.variants?.length > 0) {
      for (const v of p.variants) {
        const costs = (p.supplier_links || [])
          .filter((sl) => !sl.variant_id || sl.variant_id === v.id)
          .map((sl) => Number(sl.wholesale_cost));
        flatRows.push({
          key: `var-${v.id}`,
          targetType: 'variant',
          productId: p.id,
          variantId: v.id,
          name: `${p.name} — ${v.title}`,
          sku: v.sku,
          mrp: v.mrp,
          selling_price: v.selling_price,
          promo_price: v.promo_price,
          minCost: costs.length ? Math.min(...costs) : null,
        });
      }
    } else {
      const costs = (p.supplier_links || []).map((sl) => Number(sl.wholesale_cost));
      flatRows.push({
        key: `prod-${p.id}`,
        targetType: 'product',
        productId: p.id,
        variantId: null,
        name: p.name,
        sku: p.sku,
        mrp: p.mrp,
        selling_price: p.selling_price,
        promo_price: p.promo_price,
        minCost: costs.length ? Math.min(...costs) : null,
      });
    }
  }

  const startEdit = (row) => {
    setEditing(row);
    setEditForm({
      mrp: row.mrp ?? '',
      selling_price: row.selling_price ?? '',
      promo_price: row.promo_price ?? '',
      reason: '',
    });
    setHelperPct('');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!editing) return;
    const errs = validatePricingFields({
      mrp: editForm.mrp,
      sellingPrice: editForm.selling_price,
      promoPrice: editForm.promo_price,
    });
    if (errs.length > 0) {
      toast.error('Validation error', errs[0]);
      return;
    }
    setSaving(true);
    try {
      await updateProductOrVariantPricing({
        targetType: editing.targetType,
        productId: editing.productId,
        variantId: editing.variantId,
        previous: {
          mrp: editing.mrp,
          selling_price: editing.selling_price,
          promo_price: editing.promo_price,
        },
        next: editForm,
        reason: editForm.reason,
        actor: adminProfile,
      });
      toast.success('Pricing updated & logged to history');
      setEditing(null);
      load();
    } catch (err) {
      toast.error('Failed to update pricing', err?.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pricing & Margin Management"
        description="Manage INR MRP, selling prices, promotional prices, and inspect supplier cost margins. Note: Markup % and Gross Margin % are NOT net profit."
        breadcrumbs={[{ label: 'Supply & Pricing' }, { label: 'Pricing' }]}
      />

      <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-700">
        <p className="font-semibold text-[#222222]">Exact Pricing Formulas (INR):</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          <li>
            <strong>Markup %</strong> = (Selling Price − Supplier Cost) / Supplier Cost × 100 (when cost &gt; 0)
          </li>
          <li>
            <strong>Gross Margin %</strong> = (Selling Price − Supplier Cost) / Selling Price × 100 (when selling price &gt; 0)
          </li>
          <li>
            <em>Gross margin is not net profit</em> — gateway fees, shipping, taxes, discounts, and refunds still apply.
          </li>
        </ul>
      </div>

      {editing && (
        <form onSubmit={handleSave} className="rounded-xl border border-[#FF6500]/40 bg-white p-5 shadow-xs">
          <h2 className="mb-1 text-base font-semibold text-[#222222]">Edit Pricing: {editing.name}</h2>
          <p className="mb-4 text-xs text-slate-500">
            SKU: {editing.sku} · Lowest Mapped Supplier Cost:{' '}
            <strong>{editing.minCost !== null ? formatINR(editing.minCost) : 'No supplier cost mapped'}</strong>
          </p>

          {editing.minCost !== null && (
            <div className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-[#F7F7F7] p-3 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-[#222222]">
                <Calculator className="h-4 w-4 text-[#FF6500]" aria-hidden="true" />
                <span>Price Helper:</span>
              </div>
              <input
                type="number"
                step="0.1"
                min="0"
                value={helperPct}
                onChange={(e) => setHelperPct(e.target.value)}
                placeholder="Enter %"
                className="w-28 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const sp = computeSellingPriceFromMarkup(editing.minCost, helperPct);
                  if (sp !== null) setEditForm((f) => ({ ...f, selling_price: String(sp) }));
                }}
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-medium hover:border-[#FF6500]"
              >
                Apply as Markup %
              </button>
              <button
                type="button"
                onClick={() => {
                  const sp = computeSellingPriceFromMargin(editing.minCost, helperPct);
                  if (sp !== null) setEditForm((f) => ({ ...f, selling_price: String(sp) }));
                }}
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 font-medium hover:border-[#FF6500]"
              >
                Apply as Gross Margin %
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <FormField id="pr-mrp" label="MRP (INR)">
              <TextInput
                id="pr-mrp"
                type="number"
                step="0.01"
                min="0"
                value={editForm.mrp}
                onChange={(e) => setEditForm((f) => ({ ...f, mrp: e.target.value }))}
              />
            </FormField>
            <FormField id="pr-sp" label="Selling Price (INR)" required>
              <TextInput
                id="pr-sp"
                type="number"
                step="0.01"
                min="0"
                value={editForm.selling_price}
                onChange={(e) => setEditForm((f) => ({ ...f, selling_price: e.target.value }))}
              />
            </FormField>
            <FormField id="pr-promo" label="Promo Price (INR, Optional)">
              <TextInput
                id="pr-promo"
                type="number"
                step="0.01"
                min="0"
                value={editForm.promo_price}
                onChange={(e) => setEditForm((f) => ({ ...f, promo_price: e.target.value }))}
              />
            </FormField>
            <FormField id="pr-reason" label="Change Reason">
              <TextInput
                id="pr-reason"
                value={editForm.reason}
                onChange={(e) => setEditForm((f) => ({ ...f, reason: e.target.value }))}
                placeholder="e.g., Supplier cost update"
              />
            </FormField>
          </div>

          {editing.minCost !== null && editForm.selling_price !== '' && (
            <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-600">
              <span>
                Preview Markup:{' '}
                <strong>{calculateMarkupPercent(editForm.selling_price, editing.minCost) ?? '—'}%</strong>
              </span>
              <span>
                Preview Gross Margin:{' '}
                <strong>{calculateGrossMarginPercent(editForm.selling_price, editing.minCost) ?? '—'}%</strong>
              </span>
            </div>
          )}

          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-[#FF6500] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E05600] disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Pricing'}
            </button>
          </div>
        </form>
      )}

      <SearchFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search products or SKUs..."
      />

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : flatRows.length === 0 ? (
        <EmptyState
          icon={IndianRupee}
          title="No products to price yet"
          description="Create products and map supplier wholesale costs to manage selling prices and margins."
        />
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-[#F7F7F7] font-semibold uppercase text-slate-600">
                <tr>
                  <th className="px-4 py-3">Item</th>
                  <th className="px-4 py-3">Lowest Supplier Cost</th>
                  <th className="px-4 py-3">MRP</th>
                  <th className="px-4 py-3">Selling Price</th>
                  <th className="px-4 py-3">Promo Price</th>
                  <th className="px-4 py-3">Markup %</th>
                  <th className="px-4 py-3">Gross Margin %</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {flatRows.map((r) => {
                  const markup = r.minCost !== null ? calculateMarkupPercent(r.selling_price, r.minCost) : null;
                  const margin = r.minCost !== null ? calculateGrossMarginPercent(r.selling_price, r.minCost) : null;
                  return (
                    <tr key={r.key} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#222222]">{r.name}</p>
                        <p className="text-slate-500">{r.sku}</p>
                      </td>
                      <td className="px-4 py-3">{r.minCost !== null ? formatINR(r.minCost) : 'Unmapped'}</td>
                      <td className="px-4 py-3">{formatINR(r.mrp)}</td>
                      <td className="px-4 py-3 font-semibold text-[#222222]">{formatINR(r.selling_price)}</td>
                      <td className="px-4 py-3">{formatINR(r.promo_price)}</td>
                      <td className="px-4 py-3">{markup !== null ? `${markup}%` : '—'}</td>
                      <td className="px-4 py-3">{margin !== null ? `${margin}%` : '—'}</td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => startEdit(r)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:border-[#FF6500] hover:text-[#FF6500]"
                        >
                          <Edit2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="mb-3 text-sm font-semibold text-[#222222]">Recent Price & Cost History</h2>
        {history.length === 0 ? (
          <p className="text-xs text-slate-500">No price changes logged yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 text-xs">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  <strong>{h.product?.name || 'Item'}</strong>
                  {h.variant ? ` (${h.variant.title})` : ''} · Selling: {formatINR(h.old_selling_price)} →{' '}
                  {formatINR(h.new_selling_price)} · Cost: {formatINR(h.old_wholesale_cost)} →{' '}
                  {formatINR(h.new_wholesale_cost)}
                  {h.reason ? ` · "${h.reason}"` : ''}
                </span>
                <span className="text-slate-500">
                  {formatDateTime(h.created_at)} · {h.actor?.email || 'Admin'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
