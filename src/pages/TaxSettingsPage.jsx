import { useEffect, useState } from 'react';
import { getTaxFoundationData, updateTaxSettings } from '../services/contentSettingsService';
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
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getTaxFoundationData();
      setData(res);
      if (res.settings) {
        setForm({
          registration_status: res.settings.registration_status || 'unconfirmed',
          legal_business_name: res.settings.legal_business_name || '',
          trade_name: res.settings.trade_name || '',
          gstin: res.settings.gstin || '',
          business_state: res.settings.business_state || '',
          business_state_code: res.settings.business_state_code || '',
          tax_professional_verified: Boolean(res.settings.tax_professional_verified),
          is_tax_configured: Boolean(res.settings.is_tax_configured),
          notes: res.settings.notes || '',
        });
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

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="mb-2 text-sm font-semibold text-[#222222]">
              Tax Categories & Effective-Dated Rates ({data.categories.length} categories, {data.rates.length} rates)
            </h2>
            <p className="text-xs text-slate-500">
              No tax classifications or HSN rates are pre-seeded. Add confirmed HSN/SAC categories and CGST/SGST/IGST rates only after professional validation.
            </p>
          </section>
        </div>
      ) : null}
    </div>
  );
}
