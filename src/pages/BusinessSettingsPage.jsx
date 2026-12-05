import { useEffect, useState } from 'react';
import { getStoreAndInvoiceSettings, updateStoreSettings } from '../services/contentSettingsService';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ErrorState, LoadingState, UnconfiguredNotice } from '../components/ui/States';
import { FormField, TextareaInput, TextInput } from '../components/ui/FormField';

export function BusinessSettingsPage() {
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
      const res = await getStoreAndInvoiceSettings();
      setData(res);
      if (res.store) {
        setForm({
          store_name: res.store.store_name || 'Yuva Mart',
          tagline: res.store.tagline || 'Shop Smart. Live Better.',
          support_email: res.store.support_email || '',
          support_phone: res.store.support_phone || '',
          business_address: res.store.business_address || '',
          timezone: res.store.timezone || '',
        });
      }
    } catch (err) {
      setError(err?.message || 'Failed to load business settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!data?.store?.id) return;
    setSaving(true);
    try {
      await updateStoreSettings(data.store.id, form, adminProfile);
      toast.success('Store settings updated');
      load();
    } catch (err) {
      toast.error('Failed to save store settings', err?.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Website & Business Settings"
        description="Confirmed brand identity, currency (INR), language (English), and unconfigured legal/invoice placeholders."
        breadcrumbs={[{ label: 'Configuration & Logs' }, { label: 'Business Settings' }]}
      />

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <div className="space-y-6">
          {form && (
            <form onSubmit={handleSave} className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#222222]">Store Profile</h2>
                <div className="flex gap-2 text-xs">
                  <span className="rounded-full bg-[#FFF3EB] px-2.5 py-0.5 font-semibold text-[#FF6500]">
                    Currency: {data.store.currency_code} ({data.store.currency_symbol})
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">
                    Language: {data.store.primary_language}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700">
                    COD: {data.store.cod_enabled ? 'Enabled' : 'Disabled (Undecided)'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField id="st-name" label="Store Name" required>
                  <TextInput
                    id="st-name"
                    value={form.store_name}
                    onChange={(e) => setForm((f) => ({ ...f, store_name: e.target.value }))}
                  />
                </FormField>
                <FormField id="st-tag" label="Tagline" required>
                  <TextInput
                    id="st-tag"
                    value={form.tagline}
                    onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))}
                  />
                </FormField>
                <FormField id="st-email" label="Support Email (Leave blank until confirmed)">
                  <TextInput
                    id="st-email"
                    type="email"
                    value={form.support_email}
                    onChange={(e) => setForm((f) => ({ ...f, support_email: e.target.value }))}
                  />
                </FormField>
                <FormField id="st-phone" label="Support Phone (Leave blank until confirmed)">
                  <TextInput
                    id="st-phone"
                    value={form.support_phone}
                    onChange={(e) => setForm((f) => ({ ...f, support_phone: e.target.value }))}
                  />
                </FormField>
                <FormField id="st-tz" label="Timezone (Optional)">
                  <TextInput
                    id="st-tz"
                    value={form.timezone}
                    onChange={(e) => setForm((f) => ({ ...f, timezone: e.target.value }))}
                    placeholder="e.g., Asia/Kolkata"
                  />
                </FormField>
                <div className="sm:col-span-2">
                  <FormField id="st-addr" label="Registered / Operating Address (Blank until confirmed)">
                    <TextareaInput
                      id="st-addr"
                      rows={2}
                      value={form.business_address}
                      onChange={(e) => setForm((f) => ({ ...f, business_address: e.target.value }))}
                    />
                  </FormField>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-[#FF6500] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E05600] disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Business Settings'}
                </button>
              </div>
            </form>
          )}

          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#222222]">Invoice Numbering & Legal Details</h2>
              <StatusBadge
                status={data.invoice?.is_configured ? 'active' : 'unconfirmed'}
                label={data.invoice?.is_configured ? 'Configured' : 'Unconfigured'}
              />
            </div>
            <UnconfiguredNotice
              title="Invoice Issuance Inactive"
              message="Invoice prefix, seller legal address, and numbering series remain unconfigured until legal entity details and GST status are approved."
            />
          </section>
        </div>
      )}
    </div>
  );
}
