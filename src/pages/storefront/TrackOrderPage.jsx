import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, Truck } from 'lucide-react';
import { lookupGuestOrder } from '../../services/storefrontService';
import { formatDateTime, formatINR } from '../../lib/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { FormField, TextInput } from '../../components/ui/FormField';

export function TrackOrderPage() {
  const [searchParams] = useSearchParams();
  const [orderNumber, setOrderNumber] = useState(searchParams.get('order') || '');
  const [contact, setContact] = useState('');
  const [result, setResult] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleTrack = async (e) => {
    e.preventDefault();
    if (!orderNumber.trim() || !contact.trim()) return;
    setLoading(true);
    setNotFound(false);
    try {
      const data = await lookupGuestOrder(orderNumber, contact);
      if (!data) {
        setResult(null);
        setNotFound(true);
      } else {
        setResult(data);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-2.5">
          <Truck className="h-6 w-6 text-[#FF6500]" aria-hidden="true" />
          <h1 className="text-2xl font-extrabold text-[#222222]">Track Your Order</h1>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Enter your Yuva Mart Order Number and the email or phone number used at checkout.
        </p>

        <form onSubmit={handleTrack} className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <FormField id="tr-ord" label="Order Number" required>
            <TextInput
              id="tr-ord"
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value)}
              placeholder="YM-20261204-XXXXXX"
            />
          </FormField>
          <FormField id="tr-contact" label="Email or Phone" required>
            <TextInput
              id="tr-contact"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              placeholder="Email or mobile"
            />
          </FormField>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#FF6500] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#E05600]"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              {loading ? 'Checking...' : 'Track Order'}
            </button>
          </div>
        </form>

        {notFound && (
          <p className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            No matching order was found for that order number and contact combination.
          </p>
        )}

        {result && (
          <div className="mt-8 space-y-4 border-t border-slate-200 pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[#222222]">{result.order_number}</h2>
                <p className="text-xs text-slate-500">Placed {formatDateTime(result.placed_at)}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={result.order_status} />
                <StatusBadge status={result.payment_status} />
                {result.payment_status === 'demo_success' && (
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 uppercase">
                    DEMO PAYMENT
                  </span>
                )}
              </div>
            </div>

            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 p-4 text-xs">
              {(result.items || []).map((it) => (
                <li key={it.id} className="flex justify-between py-2">
                  <span>
                    <strong>{it.product_name_snapshot}</strong> × {it.quantity}
                  </span>
                  <strong>{formatINR(it.line_total_amount)}</strong>
                </li>
              ))}
            </ul>

            <p className="text-right text-sm font-extrabold">
              Total: {formatINR(result.grand_total_amount)}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
