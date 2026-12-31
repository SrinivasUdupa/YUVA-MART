import { useEffect, useState } from 'react';
import { getStoreAndInvoiceSettings, updateInvoiceSettings, updateStoreSettings } from '../services/contentSettingsService';
import { adminFetchGatewayStatus } from '../lib/razorpaySdk';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusBadge } from '../components/ui/StatusBadge';
import { ErrorState, LoadingState } from '../components/ui/States';
import { FormField, SelectInput, TextareaInput, TextInput } from '../components/ui/FormField';

export function BusinessSettingsPage() {
  const { adminProfile } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [invForm, setInvForm] = useState(null);
  const [gatewayStatus, setGatewayStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingInv, setSavingInv] = useState(false);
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
          cod_enabled: Boolean(res.store.cod_enabled),
          cod_min_order_inr: res.store.cod_min_order_inr ?? 0,
          cod_max_order_inr: res.store.cod_max_order_inr ?? '',
          cod_charge_inr: res.store.cod_charge_inr ?? 0,
          razorpay_mode: res.store.razorpay_mode || 'test',
        });
      }
      if (res.invoice) {
        setInvForm({
          is_configured: Boolean(res.invoice.is_configured),
          invoice_prefix: res.invoice.invoice_prefix || 'YM-INV-',
          next_sequence_number: res.invoice.next_sequence_number ?? 1,
          seller_address: res.invoice.seller_address || '',
          terms_and_conditions: res.invoice.terms_and_conditions || '',
          footer_note: res.invoice.footer_note || '',
        });
      }
      const { data: sess } = (await supabase?.auth.getSession()) || {};
      if (sess?.session?.access_token) {
        adminFetchGatewayStatus(sess.session.access_token)
          .then(setGatewayStatus)
          .catch(() => {});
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

              {/* COD & Razorpay Payment Settings */}
              <div className="border-t border-slate-200 pt-4">
                <h3 className="mb-3 text-sm font-semibold text-[#222222]">Payment &amp; Cash on Delivery (COD) Settings</h3>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <FormField id="st-rzp-mode" label="Razorpay Mode">
                    <SelectInput
                      id="st-rzp-mode"
                      value={form.razorpay_mode}
                      onChange={(e) => setForm((f) => ({ ...f, razorpay_mode: e.target.value }))}
                    >
                      <option value="test">Test Mode (rzp_test_)</option>
                      <option value="live">Live Mode (Requires RAZORPAY_LIVE_ENABLED=true)</option>
                    </SelectInput>
                  </FormField>
                  <FormField id="st-cod-min" label="COD Min Order (INR)">
                    <TextInput
                      id="st-cod-min"
                      type="number"
                      min="0"
                      value={form.cod_min_order_inr}
                      onChange={(e) => setForm((f) => ({ ...f, cod_min_order_inr: e.target.value }))}
                    />
                  </FormField>
                  <FormField id="st-cod-max" label="COD Max Order (INR, optional)">
                    <TextInput
                      id="st-cod-max"
                      type="number"
                      min="0"
                      value={form.cod_max_order_inr}
                      onChange={(e) => setForm((f) => ({ ...f, cod_max_order_inr: e.target.value }))}
                      placeholder="No limit"
                    />
                  </FormField>
                  <FormField id="st-cod-fee" label="COD Handling Fee (INR)">
                    <TextInput
                      id="st-cod-fee"
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.cod_charge_inr}
                      onChange={(e) => setForm((f) => ({ ...f, cod_charge_inr: e.target.value }))}
                    />
                  </FormField>
                </div>
                <label className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-[#222222]">
                  <input
                    type="checkbox"
                    checked={form.cod_enabled}
                    onChange={(e) => setForm((f) => ({ ...f, cod_enabled: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 accent-[#FF6500]"
                  />
                  Enable Cash on Delivery (COD) at Customer Checkout
                </label>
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

          {invForm && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!data?.invoice?.id) return;
                setSavingInv(true);
                try {
                  await updateInvoiceSettings(data.invoice.id, invForm, adminProfile);
                  toast.success('Invoice settings updated');
                  load();
                } catch (err) {
                  toast.error('Failed to save invoice settings', err?.message);
                } finally {
                  setSavingInv(false);
                }
              }}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#222222]">Invoice Numbering &amp; Legal Details</h2>
                <StatusBadge
                  status={invForm.is_configured ? 'active' : 'unconfirmed'}
                  label={invForm.is_configured ? 'Configured' : 'Unconfigured'}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField id="inv-prefix" label="Invoice Prefix">
                  <TextInput
                    id="inv-prefix"
                    value={invForm.invoice_prefix}
                    onChange={(e) => setInvForm((f) => ({ ...f, invoice_prefix: e.target.value }))}
                    placeholder="YM-INV-"
                  />
                </FormField>
                <FormField id="inv-seq" label="Next Sequence Number">
                  <TextInput
                    id="inv-seq"
                    type="number"
                    min="1"
                    value={invForm.next_sequence_number}
                    onChange={(e) => setInvForm((f) => ({ ...f, next_sequence_number: e.target.value }))}
                  />
                </FormField>
                <div className="sm:col-span-2">
                  <FormField id="inv-addr" label="Seller Legal Address on Invoice">
                    <TextareaInput
                      id="inv-addr"
                      rows={2}
                      value={invForm.seller_address}
                      onChange={(e) => setInvForm((f) => ({ ...f, seller_address: e.target.value }))}
                    />
                  </FormField>
                </div>
                <FormField id="inv-terms" label="Terms &amp; Conditions">
                  <TextareaInput
                    id="inv-terms"
                    rows={2}
                    value={invForm.terms_and_conditions}
                    onChange={(e) => setInvForm((f) => ({ ...f, terms_and_conditions: e.target.value }))}
                  />
                </FormField>
                <FormField id="inv-footer" label="Footer Note">
                  <TextareaInput
                    id="inv-footer"
                    rows={2}
                    value={invForm.footer_note}
                    onChange={(e) => setInvForm((f) => ({ ...f, footer_note: e.target.value }))}
                  />
                </FormField>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#222222]">
                <input
                  type="checkbox"
                  checked={invForm.is_configured}
                  onChange={(e) => setInvForm((f) => ({ ...f, is_configured: e.target.checked }))}
                  className="h-4 w-4 rounded border-slate-300 accent-[#FF6500]"
                />
                Enable automatic invoice generation on verified orders
              </label>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingInv}
                  className="rounded-lg bg-[#222222] px-4 py-2 text-sm font-semibold text-white hover:bg-black disabled:opacity-50"
                >
                  {savingInv ? 'Saving...' : 'Save Invoice Settings'}
                </button>
              </div>
            </form>
          )}

          {gatewayStatus && (
            <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
              <h2 className="mb-3 text-base font-semibold text-[#222222]">
                Backend Gateway &amp; Notification Connection Status (Masked)
              </h2>
              <dl className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-5">
                <div className="rounded-lg bg-[#F7F7F7] p-3">
                  <dt className="text-slate-500">Razorpay Key</dt>
                  <dd className="mt-1 font-mono font-bold text-[#222222]">
                    {gatewayStatus.maskedKeyId || 'Not Set'}
                  </dd>
                </div>
                <div className="rounded-lg bg-[#F7F7F7] p-3">
                  <dt className="text-slate-500">Key Mode</dt>
                  <dd className="mt-1 font-bold uppercase text-[#222222]">{gatewayStatus.keyMode}</dd>
                </div>
                <div className="rounded-lg bg-[#F7F7F7] p-3">
                  <dt className="text-slate-500">Webhook Secret</dt>
                  <dd className="mt-1 font-bold">
                    {gatewayStatus.webhookConfigured ? 'Configured' : 'Not Configured'}
                  </dd>
                </div>
                <div className="rounded-lg bg-[#F7F7F7] p-3">
                  <dt className="text-slate-500">Supabase Service Role</dt>
                  <dd className="mt-1 font-bold">
                    {gatewayStatus.supabaseServiceConfigured ? 'Configured' : 'Missing'}
                  </dd>
                </div>
                <div className="rounded-lg bg-[#F7F7F7] p-3">
                  <dt className="text-slate-500">Email (Resend)</dt>
                  <dd className="mt-1 font-bold">
                    {gatewayStatus.emailConfigured ? 'Configured' : 'Log-Only Mode'}
                  </dd>
                </div>
              </dl>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
