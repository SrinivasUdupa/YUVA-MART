import { useEffect, useState } from 'react';
import { Plus, Trash2, Truck } from 'lucide-react';
import {
  deleteServiceablePincode,
  getShippingFoundationData,
  saveServiceablePincode,
  updateShippingSettings,
} from '../services/contentSettingsService';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState, ErrorState, LoadingState, UnconfiguredNotice } from '../components/ui/States';
import { FormField, SelectInput, TextInput } from '../components/ui/FormField';

export function ShippingSettingsPage() {
  const { adminProfile } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [shipForm, setShipForm] = useState(null);
  const [savingShip, setSavingShip] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [pinForm, setPinForm] = useState({
    pincode: '',
    area_name: '',
    city: '',
    district: '',
    state: 'Karnataka',
    estimated_days_label: '',
    is_serviceable: true,
    cod_allowed: true,
  });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await getShippingFoundationData();
      setData(res);
      if (res.settings) {
        setShipForm({
          is_configured: Boolean(res.settings.is_configured),
          default_pricing_model: res.settings.default_pricing_model || 'flat_rate',
          flat_rate_inr: res.settings.flat_rate_inr ?? '',
          free_shipping_threshold_inr: res.settings.free_shipping_threshold_inr ?? '',
          notes: res.settings.notes || '',
        });
      }
    } catch (err) {
      setError(err?.message || 'Failed to load shipping settings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleAddPin = async (e) => {
    e.preventDefault();
    if (!/^[0-9]{6}$/.test(pinForm.pincode.trim())) {
      toast.error('Invalid PIN code', 'Enter a valid 6-digit Indian PIN code.');
      return;
    }
    try {
      await saveServiceablePincode(pinForm, adminProfile);
      toast.success('PIN code added');
      setPinForm({
        pincode: '',
        area_name: '',
        city: '',
        district: '',
        state: 'Karnataka',
        estimated_days_label: '',
        is_serviceable: true,
      });
      load();
    } catch (err) {
      toast.error('Failed to add PIN code', err?.message);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shipping & Serviceability Settings"
        description="Configuration foundation for Karnataka serviceability PINs, delivery charges, and courier tracking. No courier API is integrated."
        breadcrumbs={[{ label: 'Configuration & Logs' }, { label: 'Shipping Settings' }]}
      />

      <UnconfiguredNotice
        title="Delivery Rules & Courier Partners Undecided"
        message="Courier selection, rate calculation (flat/weight/location/supplier), free-shipping thresholds, split-shipment handling, and reverse logistics remain unconfigured until owner approval. Do not promise delivery dates without verified rules."
      />

      {loading ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <div className="space-y-6">
          {shipForm && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!data?.settings?.id) return;
                setSavingShip(true);
                try {
                  await updateShippingSettings(data.settings.id, shipForm, adminProfile);
                  toast.success('Shipping settings updated');
                  load();
                } catch (err) {
                  toast.error('Save failed', err?.message);
                } finally {
                  setSavingShip(false);
                }
              }}
              className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#222222]">Shipping Rule Configuration</h2>
                <StatusBadge
                  status={shipForm.is_configured ? 'active' : 'unconfirmed'}
                  label={shipForm.is_configured ? 'Configured' : 'Unconfigured'}
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <FormField id="sh-model" label="Pricing Model">
                  <SelectInput
                    id="sh-model"
                    value={shipForm.default_pricing_model}
                    onChange={(e) => setShipForm((s) => ({ ...s, default_pricing_model: e.target.value }))}
                  >
                    <option value="flat_rate">Flat Rate</option>
                    <option value="free_above_threshold">Free Above Threshold</option>
                    <option value="pincode_override">PIN Code Override</option>
                  </SelectInput>
                </FormField>
                <FormField id="sh-flat" label="Flat Rate (INR)">
                  <TextInput
                    id="sh-flat"
                    type="number"
                    min="0"
                    step="0.01"
                    value={shipForm.flat_rate_inr}
                    onChange={(e) => setShipForm((s) => ({ ...s, flat_rate_inr: e.target.value }))}
                    placeholder="e.g. 49"
                  />
                </FormField>
                <FormField id="sh-thresh" label="Free Shipping Threshold (INR)">
                  <TextInput
                    id="sh-thresh"
                    type="number"
                    min="0"
                    step="0.01"
                    value={shipForm.free_shipping_threshold_inr}
                    onChange={(e) => setShipForm((s) => ({ ...s, free_shipping_threshold_inr: e.target.value }))}
                    placeholder="e.g. 999"
                  />
                </FormField>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#222222]">
                  <input
                    type="checkbox"
                    checked={shipForm.is_configured}
                    onChange={(e) => setShipForm((s) => ({ ...s, is_configured: e.target.checked }))}
                    className="h-4 w-4 rounded border-slate-300 accent-[#FF6500]"
                  />
                  Activate live shipping calculation at checkout
                </label>
                <button
                  type="submit"
                  disabled={savingShip}
                  className="rounded-lg bg-[#FF6500] px-4 py-2 text-xs font-semibold text-white hover:bg-[#E05600] disabled:opacity-50"
                >
                  {savingShip ? 'Saving...' : 'Save Shipping Rules'}
                </button>
              </div>
            </form>
          )}

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
            <h2 className="text-base font-semibold text-[#222222]">Serviceable PIN Codes</h2>
            <form onSubmit={handleAddPin} className="grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-[#F7F7F7] p-4 sm:grid-cols-5">
              <FormField id="pin-code" label="6-Digit PIN" required>
                <TextInput
                  id="pin-code"
                  maxLength={6}
                  value={pinForm.pincode}
                  onChange={(e) => setPinForm((p) => ({ ...p, pincode: e.target.value }))}
                  placeholder="576101"
                />
              </FormField>
              <FormField id="pin-area" label="Area">
                <TextInput
                  id="pin-area"
                  value={pinForm.area_name}
                  onChange={(e) => setPinForm((p) => ({ ...p, area_name: e.target.value }))}
                  placeholder="Manipal"
                />
              </FormField>
              <FormField id="pin-city" label="City / District">
                <TextInput
                  id="pin-city"
                  value={pinForm.city}
                  onChange={(e) => setPinForm((p) => ({ ...p, city: e.target.value }))}
                  placeholder="Udupi"
                />
              </FormField>
              <FormField id="pin-state" label="State">
                <TextInput
                  id="pin-state"
                  value={pinForm.state}
                  onChange={(e) => setPinForm((p) => ({ ...p, state: e.target.value }))}
                />
              </FormField>
              <div className="flex flex-col justify-end gap-2">
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={pinForm.cod_allowed}
                    onChange={(e) => setPinForm((p) => ({ ...p, cod_allowed: e.target.checked }))}
                    className="accent-[#FF6500]"
                  />
                  COD Allowed
                </label>
                <button
                  type="submit"
                  className="inline-flex w-full items-center justify-center gap-1 rounded-lg bg-[#FF6500] px-3 py-2 text-xs font-semibold text-white hover:bg-[#E05600]"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add PIN
                </button>
              </div>
            </form>

            {data.pincodes.length === 0 ? (
              <EmptyState
                icon={Truck}
                title="No serviceable PIN codes added yet"
                description="Add verified Karnataka PIN codes (e.g., Udupi, Manipal, Mangaluru, Bengaluru) once serviceability rules are approved."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-[#F7F7F7] font-semibold uppercase text-slate-600">
                    <tr>
                      <th className="px-3 py-2">PIN</th>
                      <th className="px-3 py-2">Area / City</th>
                      <th className="px-3 py-2">State</th>
                      <th className="px-3 py-2">Serviceable</th>
                      <th className="px-3 py-2">COD</th>
                      <th className="px-3 py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.pincodes.map((pin) => (
                      <tr key={pin.id}>
                        <td className="px-3 py-2 font-semibold">{pin.pincode}</td>
                        <td className="px-3 py-2">{[pin.area_name, pin.city].filter(Boolean).join(', ') || '—'}</td>
                        <td className="px-3 py-2">{pin.state}</td>
                        <td className="px-3 py-2">
                          <StatusBadge status={pin.is_serviceable ? 'active' : 'inactive'} />
                        </td>
                        <td className="px-3 py-2">
                          <StatusBadge
                            status={pin.cod_allowed === false ? 'inactive' : 'active'}
                            label={pin.cod_allowed === false ? 'No COD' : 'COD OK'}
                          />
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteServiceablePincode(pin, adminProfile);
                              toast.success('PIN removed');
                              load();
                            }}
                            className="inline-flex items-center gap-1 text-red-600 hover:underline"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Remove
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
    </div>
  );
}
