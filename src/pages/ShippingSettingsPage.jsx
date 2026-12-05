import { useEffect, useState } from 'react';
import { Plus, Trash2, Truck } from 'lucide-react';
import {
  deleteServiceablePincode,
  getShippingFoundationData,
  saveServiceablePincode,
} from '../services/contentSettingsService';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/ui/PageHeader';
import { StatusBadge } from '../components/ui/StatusBadge';
import { EmptyState, ErrorState, LoadingState, UnconfiguredNotice } from '../components/ui/States';
import { FormField, TextInput } from '../components/ui/FormField';

export function ShippingSettingsPage() {
  const { adminProfile } = useAuth();
  const toast = useToast();
  const [data, setData] = useState(null);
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
  });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      setData(await getShippingFoundationData());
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
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#222222]">Shipping Rule Configuration</h2>
              <StatusBadge
                status={data.settings?.is_configured ? 'active' : 'unconfirmed'}
                label={data.settings?.is_configured ? 'Configured' : 'Unconfigured'}
              />
            </div>
            <p className="mt-2 text-xs text-slate-600">
              Pricing model: {data.settings?.default_pricing_model || 'Not set'} · Flat rate:{' '}
              {data.settings?.flat_rate_inr ?? 'Not set'} · Free-shipping threshold:{' '}
              {data.settings?.free_shipping_threshold_inr ?? 'Not set'}
            </p>
          </section>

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
              <div className="flex items-end">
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
