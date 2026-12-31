import { useEffect, useState } from 'react';
import {
  getTaxFoundationData,
  getTaxSummaryReport,
  saveTaxCategory,
  saveTaxRate,
  updateTaxSettings,
} from '../services/contentSettingsService';
import { formatINR } from '../lib/formatters';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ErrorState, LoadingState, UnconfiguredNotice } from '../components/ui/States';
import { FormField, SelectInput, TextareaInput, TextInput } from '../components/ui/FormField';

export function TaxSettingsPage() {
  const { adminProfile } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [report, setReport] = useState(null);
  const [form, setForm] = useState(null);
  const [catForm, setCatForm] = useState({ name: '', hsn_sac_code: '', description: '', is_active: true });
  const [rateForm, setRateForm] = useState({
    tax_category_id: '',
    cgst_rate: '9',
    sgst_rate: '9',
    igst_rate: '18',
    effective_from: new Date().toISOString().slice(0, 10),
    effective_to: '',
    is_active: true,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [res, rep] = await Promise.all([
        getTaxFoundationData(),
        getTaxSummaryReport().catch(() => null),
      ]);
      setData(res);
      setReport(rep);
      if (res.settings) {
        setForm({
          registration_status: res.settings.registration_status || 'unconfirmed',
          legal_business_name: res.settings.legal_business_name || '',
          trade_name: res.settings.trade_name || '',
          gstin: res.settings.gstin || '',
          business_state: res.settings.business_state || '',
          business_state_code: res.settings.business_state_code || '',
          tax_pricing_mode: res.settings.tax_pricing_mode || 'exclusive',
          shipping_tax_enabled: Boolean(res.settings.shipping_tax_enabled),
          shipping_tax_rate: res.settings.shipping_tax_rate ?? 0,
          tax_professional_verified: Boolean(res.settings.tax_professional_verified),
          is_tax_configured: Boolean(res.settings.is_tax_configured),
          notes: res.settings.notes || '',
        });
      }
      if (!rateForm.tax_category_id && res.categories?.length > 0) {
        setRateForm((r) => ({ ...r, tax_category_id: res.categories[0].id }));
      }
    } catch (err) {
      setError(err?.message || 'Failed to load tax settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!data?.settings?.id) return;
    if (form.is_tax_configured && !form.tax_professional_verified) {
      toast.error(
        'Professional validation required',
        'Do not activate production GST calculation until validated with a qualified Indian tax professional.'
      );
      return;
    }
    setSaving(true);
    try {
      await updateTaxSettings(data.settings.id, form, adminProfile);
      toast.success('Tax configuration foundation updated');
      load();
    } catch (err) {
      toast.error('Save failed', err?.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tax & GST Settings"
        description="Configurable GSTIN, legal identity, and tax classification foundation. Left inactive until owner details are confirmed and tax-professional validated."
        breadcrumbs={[{ label: 'Configuration & Logs' }, { label: 'Tax & GST Settings' }]}
      />

      <UnconfiguredNotice
        title="GST Registration & Tax Rules Are Unconfirmed"
        message="Do not enter guessed GSTINs, HSN codes, or flat tax rates. Validate entity registration status, HSN classifications, place-of-supply CGST/SGST/IGST logic, and invoice format with a qualified Indian tax professional before enabling."
      />

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : form ? (
        <div className="space-y-6">
          <form onSubmit={handleSave} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#222222]">GST Registration & Legal Profile</h2>
              <StatusBadge
                status={form.is_tax_configured ? 'active' : 'unconfirmed'}
                label={form.is_tax_configured ? 'Active (Configured)' : 'Inactive / Unconfirmed'}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <FormField id="tx-status" label="Registration Status">
                <SelectInput
                  id="tx-status"
                  value={form.registration_status}
                  onChange={(e) => setForm((f) => ({ ...f, registration_status: e.target.value }))}
                >
                  <option value="unconfirmed">Unconfirmed</option>
                  <option value="unregistered">Unregistered</option>
                  <option value="pending_registration">Pending Registration</option>
                  <option value="registered">Registered</option>
                </SelectInput>
              </FormField>
              <FormField id="tx-legal" label="Legal Business Name (When Confirmed)">
                <TextInput
                  id="tx-legal"
                  value={form.legal_business_name}
                  onChange={(e) => setForm((f) => ({ ...f, legal_business_name: e.target.value }))}
                />
              </FormField>
              <FormField id="tx-trade" label="Trade Name">
                <TextInput
                  id="tx-trade"
                  value={form.trade_name}
                  onChange={(e) => setForm((f) => ({ ...f, trade_name: e.target.value }))}
                />
              </FormField>
              <FormField id="tx-gstin" label="GSTIN (Only When Registered)">
                <TextInput
                  id="tx-gstin"
                  value={form.gstin}
                  onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value.toUpperCase() }))}
                />
              </FormField>
              <FormField id="tx-state" label="Principal State">
                <TextInput
                  id="tx-state"
                  value={form.business_state}
                  onChange={(e) => setForm((f) => ({ ...f, business_state: e.target.value }))}
                  placeholder="Leave blank until confirmed"
                />
              </FormField>
              <FormField id="tx-code" label="State Code">
                <TextInput
                  id="tx-code"
                  value={form.business_state_code}
                  onChange={(e) => setForm((f) => ({ ...f, business_state_code: e.target.value }))}
                />
              </FormField>
              <FormField id="tx-mode" label="Tax Pricing Mode">
                <SelectInput
                  id="tx-mode"
                  value={form.tax_pricing_mode}
                  onChange={(e) => setForm((f) => ({ ...f, tax_pricing_mode: e.target.value }))}
                >
                  <option value="exclusive">GST Exclusive (Added on top of selling price)</option>
                  <option value="inclusive">GST Inclusive (Extracted from selling price)</option>
                </SelectInput>
              </FormField>
              <FormField id="tx-ship-rate" label="Shipping GST Rate (%)">
                <TextInput
                  id="tx-ship-rate"
                  type="number"
                  min="0"
                  max="28"
                  step="0.01"
                  value={form.shipping_tax_rate}
                  onChange={(e) => setForm((f) => ({ ...f, shipping_tax_rate: e.target.value }))}
                />
              </FormField>
              <div className="flex items-end pb-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#222222]">
                  <input
                    type="checkbox"
                    checked={form.shipping_tax_enabled}
                    onChange={(e) => setForm((f) => ({ ...f, shipping_tax_enabled: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 accent-[#FF6500]"
                  />
                  Apply GST to shipping charges
                </label>
              </div>
            </div>

            <FormField id="tx-notes" label="Compliance Notes">
              <TextareaInput
                id="tx-notes"
                rows={2}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </FormField>

            <div className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-[#F7F7F7] p-3 text-xs">
              <label className="flex items-center gap-2 font-medium text-[#222222]">
                <input
                  type="checkbox"
                  checked={form.tax_professional_verified}
                  onChange={(e) => setForm((f) => ({ ...f, tax_professional_verified: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-[#FF6500]"
                />
                Validated with a qualified Indian tax professional
              </label>
              <label className="flex items-center gap-2 font-medium text-[#222222]">
                <input
                  type="checkbox"
                  checked={form.is_tax_configured}
                  onChange={(e) => setForm((f) => ({ ...f, is_tax_configured: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 text-[#FF6500]"
                />
                Mark tax configuration as active
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#FF6500] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E05600] disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Tax Settings'}
              </button>
            </div>
          </form>

          <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div>
              <h2 className="text-base font-semibold text-[#222222]">
                Tax Categories &amp; Effective-Dated Rates ({data.categories.length} categories, {data.rates.length} rates)
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Configure 0%, 5%, 12%, 18%, or 28% GST slabs with HSN/SAC codes and CGST/SGST/IGST splits after tax-professional validation.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!catForm.name.trim()) return;
                  try {
                    await saveTaxCategory(catForm, adminProfile);
                    toast.success('Tax category saved');
                    setCatForm({ name: '', hsn_sac_code: '', description: '', is_active: true });
                    load();
                  } catch (err) {
                    toast.error('Failed to save category', err?.message);
                  }
                }}
                className="space-y-3 rounded-lg border border-slate-200 bg-[#F7F7F7] p-4"
              >
                <h3 className="text-xs font-bold uppercase text-slate-600">Add GST Category / Slab</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FormField id="tc-name" label="Category Name" required>
                    <TextInput
                      id="tc-name"
                      value={catForm.name}
                      onChange={(e) => setCatForm((c) => ({ ...c, name: e.target.value }))}
                      placeholder="e.g. GST 18% Electronics"
                    />
                  </FormField>
                  <FormField id="tc-hsn" label="HSN / SAC Code">
                    <TextInput
                      id="tc-hsn"
                      value={catForm.hsn_sac_code}
                      onChange={(e) => setCatForm((c) => ({ ...c, hsn_sac_code: e.target.value }))}
                      placeholder="e.g. 8518"
                    />
                  </FormField>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={catForm.is_active}
                    onChange={(e) => setCatForm((c) => ({ ...c, is_active: e.target.checked }))}
                    className="accent-[#FF6500]"
                  />
                  Active Category
                </label>
                <div>
                  <button
                    type="submit"
                    className="rounded-lg bg-[#222222] px-3.5 py-2 text-xs font-semibold text-white hover:bg-black"
                  >
                    Save Tax Category
                  </button>
                </div>
              </form>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!rateForm.tax_category_id) {
                    toast.error('Select a tax category first');
                    return;
                  }
                  try {
                    await saveTaxRate(rateForm, adminProfile);
                    toast.success('Tax rate saved');
                    load();
                  } catch (err) {
                    toast.error('Failed to save rate', err?.message);
                  }
                }}
                className="space-y-3 rounded-lg border border-slate-200 bg-[#F7F7F7] p-4"
              >
                <h3 className="text-xs font-bold uppercase text-slate-600">Add GST Rate (CGST / SGST / IGST)</h3>
                <FormField id="tr-cat" label="Tax Category" required>
                  <SelectInput
                    id="tr-cat"
                    value={rateForm.tax_category_id}
                    onChange={(e) => setRateForm((r) => ({ ...r, tax_category_id: e.target.value }))}
                  >
                    <option value="">Select category...</option>
                    {data.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} {c.hsn_sac_code ? `(HSN ${c.hsn_sac_code})` : ''}
                      </option>
                    ))}
                  </SelectInput>
                </FormField>
                <div className="grid grid-cols-3 gap-2">
                  <FormField id="tr-cgst" label="CGST %">
                    <TextInput
                      id="tr-cgst"
                      type="number"
                      step="0.01"
                      value={rateForm.cgst_rate}
                      onChange={(e) => setRateForm((r) => ({ ...r, cgst_rate: e.target.value }))}
                    />
                  </FormField>
                  <FormField id="tr-sgst" label="SGST %">
                    <TextInput
                      id="tr-sgst"
                      type="number"
                      step="0.01"
                      value={rateForm.sgst_rate}
                      onChange={(e) => setRateForm((r) => ({ ...r, sgst_rate: e.target.value }))}
                    />
                  </FormField>
                  <FormField id="tr-igst" label="IGST %">
                    <TextInput
                      id="tr-igst"
                      type="number"
                      step="0.01"
                      value={rateForm.igst_rate}
                      onChange={(e) => setRateForm((r) => ({ ...r, igst_rate: e.target.value }))}
                    />
                  </FormField>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <FormField id="tr-from" label="Effective From" required>
                    <TextInput
                      id="tr-from"
                      type="date"
                      value={rateForm.effective_from}
                      onChange={(e) => setRateForm((r) => ({ ...r, effective_from: e.target.value }))}
                    />
                  </FormField>
                  <FormField id="tr-to" label="Effective To (Optional)">
                    <TextInput
                      id="tr-to"
                      type="date"
                      value={rateForm.effective_to}
                      onChange={(e) => setRateForm((r) => ({ ...r, effective_to: e.target.value }))}
                    />
                  </FormField>
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-[#FF6500] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#E05600]"
                >
                  Save Tax Rate
                </button>
              </form>
            </div>

            {data.rates.length > 0 && (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-[#F7F7F7] font-semibold uppercase text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2">CGST %</th>
                      <th className="px-3 py-2">SGST %</th>
                      <th className="px-3 py-2">IGST %</th>
                      <th className="px-3 py-2">Effective</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.rates.map((r) => (
                      <tr key={r.id}>
                        <td className="px-3 py-2 font-medium">{r.category?.name || r.tax_category_id}</td>
                        <td className="px-3 py-2">{r.cgst_rate}%</td>
                        <td className="px-3 py-2">{r.sgst_rate}%</td>
                        <td className="px-3 py-2">{r.igst_rate}%</td>
                        <td className="px-3 py-2">{r.effective_from}</td>
                        <td className="px-3 py-2"><StatusBadge status={r.is_active ? 'active' : 'inactive'} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {report && (
            <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h2 className="text-base font-semibold text-[#222222]">Admin GST Tax Summary Report</h2>
              <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-5">
                <div className="rounded-lg bg-[#F7F7F7] p-3">
                  <p className="text-slate-500">Taxable Value</p>
                  <p className="mt-1 font-bold">{formatINR(report.totals.taxable)}</p>
                </div>
                <div className="rounded-lg bg-[#F7F7F7] p-3">
                  <p className="text-slate-500">CGST</p>
                  <p className="mt-1 font-bold">{formatINR(report.totals.cgst)}</p>
                </div>
                <div className="rounded-lg bg-[#F7F7F7] p-3">
                  <p className="text-slate-500">SGST</p>
                  <p className="mt-1 font-bold">{formatINR(report.totals.sgst)}</p>
                </div>
                <div className="rounded-lg bg-[#F7F7F7] p-3">
                  <p className="text-slate-500">IGST</p>
                  <p className="mt-1 font-bold">{formatINR(report.totals.igst)}</p>
                </div>
                <div className="rounded-lg bg-[#FFF3EB] p-3">
                  <p className="text-slate-600">Invoiced Total</p>
                  <p className="mt-1 font-extrabold text-[#FF6500]">{formatINR(report.totals.grand)}</p>
                </div>
              </div>
            </section>
          )}
        </div>
      ) : null}
    </div>
  );
}
