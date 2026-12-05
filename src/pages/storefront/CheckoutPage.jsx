import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Lock, MapPin, ShieldCheck } from 'lucide-react';
import { useCart } from '../../context/CartContext';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useToast } from '../../context/ToastContext';
import {
  calculateCheckoutQuote,
  checkPincodeServiceability,
  listCustomerAddresses,
  placeCustomerOrder,
  saveCustomerAddress,
} from '../../services/storefrontService';
import { formatINR } from '../../lib/formatters';
import { EmptyState, LoadingState, UnconfiguredNotice } from '../../components/ui/States';
import { FormField, TextInput } from '../../components/ui/FormField';

const EMPTY_ADDRESS = {
  recipient_name: '',
  phone: '',
  address_line1: '',
  address_line2: '',
  city: '',
  district: '',
  state: 'Karnataka',
  pincode: '',
  label: 'Home',
};

export function CheckoutPage() {
  const { items, couponCode, setCouponCode, clearCart } = useCart();
  const { isAuthenticated, customerProfile, user } = useCustomerAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [addresses, setAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState('new');
  const [addressForm, setAddressForm] = useState(EMPTY_ADDRESS);
  const [customerEmail, setCustomerEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [couponInput, setCouponInput] = useState(couponCode || '');

  const [quote, setQuote] = useState(null);
  const [pinCheck, setPinCheck] = useState(null);
  const [loading, setLoading] = useState(true);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [placedOrder, setPlacedOrder] = useState(null);

  useEffect(() => {
    if (customerProfile || user) {
      setCustomerEmail(customerProfile?.email || user?.email || '');
      setAddressForm((f) => ({
        ...f,
        recipient_name: f.recipient_name || customerProfile?.full_name || '',
        phone: f.phone || customerProfile?.phone || '',
      }));
    }
  }, [customerProfile, user]);

  useEffect(() => {
    if (!customerProfile?.id) return;
    listCustomerAddresses(customerProfile.id)
      .then((list) => {
        setAddresses(list);
        if (list.length > 0) {
          const def = list.find((a) => a.is_default) || list[0];
          setSelectedAddressId(def.id);
        }
      })
      .catch(() => {});
  }, [customerProfile?.id]);

  const activeAddress =
    selectedAddressId !== 'new'
      ? addresses.find((a) => a.id === selectedAddressId) || addressForm
      : addressForm;

  const refreshQuote = useCallback(async () => {
    if (items.length === 0) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const q = await calculateCheckoutQuote({
        items,
        couponCode: couponCode,
        pincode: activeAddress?.pincode || '',
        shippingState: activeAddress?.state || 'Karnataka',
      });
      setQuote(q);
      if (activeAddress?.pincode && /^[0-9]{6}$/.test(activeAddress.pincode)) {
        const pin = await checkPincodeServiceability(activeAddress.pincode);
        setPinCheck(pin);
      } else {
        setPinCheck(null);
      }
    } catch (err) {
      toast.error('Checkout quote error', err?.message);
    } finally {
      setLoading(false);
    }
  }, [items, couponCode, activeAddress?.pincode, activeAddress?.state, toast]);

  useEffect(() => {
    refreshQuote();
  }, [refreshQuote]);

  if (placedOrder) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <div className="rounded-3xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <CheckCircle2 className="h-8 w-8" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-[#222222]">
            Order Recorded — Pending Payment Setup
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Order Number: <strong className="text-[#FF6500]">{placedOrder.order_number}</strong>
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Order Status: <strong>{placedOrder.order_status}</strong> · Payment Status:{' '}
            <strong>{placedOrder.payment_status}</strong> · Total:{' '}
            <strong>{formatINR(placedOrder.grand_total)}</strong>
          </p>
          <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-left text-xs text-amber-950">
            Razorpay / online payment gateway is scheduled for the next phase. This order has been recorded with <code>payment_status = pending</code> without faking a successful payment.
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {isAuthenticated ? (
              <Link
                to={`/account/orders/${placedOrder.order_id}`}
                className="rounded-xl bg-[#FF6500] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#E05600]"
              >
                View Order Details
              </Link>
            ) : (
              <Link
                to={`/track-order?order=${encodeURIComponent(placedOrder.order_number)}`}
                className="rounded-xl bg-[#FF6500] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#E05600]"
              >
                Track Guest Order
              </Link>
            )}
            <Link
              to="/shop"
              className="rounded-xl border border-slate-300 px-5 py-2.5 text-xs font-semibold text-[#222222]"
            >
              Continue Shopping
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
        <EmptyState
          title="Your cart is empty"
          description="Add products before proceeding to checkout."
          action={
            <Link to="/shop" className="rounded-xl bg-[#FF6500] px-5 py-2.5 text-xs font-semibold text-white">
              Go to Shop
            </Link>
          }
        />
      </div>
    );
  }

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    const addr = activeAddress;
    if (!addr?.recipient_name?.trim() || !addr?.address_line1?.trim() || !addr?.city?.trim() || !/^[0-9]{6}$/.test(addr?.pincode || '')) {
      toast.error('Invalid address', 'Full name, street address, city, and a valid 6-digit PIN code are required.');
      return;
    }
    if (!customerEmail.trim() && !addr?.phone?.trim()) {
      toast.error('Contact required', 'Provide an email address or mobile number.');
      return;
    }

    setPlacingOrder(true);
    try {
      if (isAuthenticated && customerProfile?.id && selectedAddressId === 'new') {
        await saveCustomerAddress(customerProfile.id, {
          ...addr,
          is_default: addresses.length === 0,
        }).catch(() => {});
      }

      const res = await placeCustomerOrder({
        items,
        shippingAddress: {
          label: addr.label || 'Delivery',
          recipient_name: addr.recipient_name,
          phone: addr.phone,
          address_line1: addr.address_line1,
          address_line2: addr.address_line2 || '',
          city: addr.city,
          district: addr.district || '',
          state: addr.state || 'Karnataka',
          pincode: addr.pincode,
        },
        customerName: addr.recipient_name,
        customerEmail: customerEmail.trim(),
        customerPhone: addr.phone?.trim() || '',
        couponCode,
        notes,
      });

      await clearCart();
      setPlacedOrder(res);
      toast.success('Order placed (Pending Payment Setup)', res.order_number);
    } catch (err) {
      toast.error('Order could not be placed', err?.message);
    } finally {
      setPlacingOrder(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-extrabold text-[#222222]">Secure Checkout</h1>
          <p className="text-xs text-slate-600">
            {isAuthenticated
              ? `Checking out as ${customerProfile?.full_name || user?.email}`
              : 'Guest Checkout enabled — or sign in to use saved addresses.'}
          </p>
        </div>
        {!isAuthenticated && (
          <button
            type="button"
            onClick={() => navigate('/login', { state: { from: { pathname: '/checkout' } } })}
            className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-[#222222] hover:border-[#FF6500]"
          >
            Sign In for Saved Addresses
          </button>
        )}
      </div>

      <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          {/* Contact & Delivery Address */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-[#222222]">
              <MapPin className="h-5 w-5 text-[#FF6500]" aria-hidden="true" />
              Delivery Address &amp; Contact
            </h2>

            {addresses.length > 0 && (
              <div className="mb-4 space-y-2">
                {addresses.map((addr) => (
                  <label
                    key={addr.id}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-xs ${
                      selectedAddressId === addr.id
                        ? 'border-[#FF6500] bg-[#FFF3EB]'
                        : 'border-slate-200'
                    }`}
                  >
                    <input
                      type="radio"
                      name="savedAddress"
                      checked={selectedAddressId === addr.id}
                      onChange={() => setSelectedAddressId(addr.id)}
                      className="mt-0.5 text-[#FF6500]"
                    />
                    <div>
                      <p className="font-bold text-[#222222]">
                        {addr.recipient_name} ({addr.label || 'Address'})
                      </p>
                      <p className="text-slate-600">
                        {addr.address_line1}, {addr.city}, {addr.state} — {addr.pincode}
                      </p>
                      <p className="text-slate-500">Phone: {addr.phone}</p>
                    </div>
                  </label>
                ))}
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#FF6500]">
                  <input
                    type="radio"
                    name="savedAddress"
                    checked={selectedAddressId === 'new'}
                    onChange={() => setSelectedAddressId('new')}
                  />
                  Use a new delivery address
                </label>
              </div>
            )}

            <div className="mb-4">
              <FormField id="co-email" label="Email for Order Updates" required>
                <TextInput
                  id="co-email"
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="customer@example.com"
                />
              </FormField>
            </div>

            {selectedAddressId === 'new' && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField id="co-name" label="Recipient Full Name" required>
                  <TextInput
                    id="co-name"
                    value={addressForm.recipient_name}
                    onChange={(e) => setAddressForm((f) => ({ ...f, recipient_name: e.target.value }))}
                  />
                </FormField>
                <FormField id="co-phone" label="Mobile Number" required>
                  <TextInput
                    id="co-phone"
                    value={addressForm.phone}
                    onChange={(e) => setAddressForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="10-digit mobile"
                  />
                </FormField>
                <div className="sm:col-span-2">
                  <FormField id="co-l1" label="House / Building / Street" required>
                    <TextInput
                      id="co-l1"
                      value={addressForm.address_line1}
                      onChange={(e) => setAddressForm((f) => ({ ...f, address_line1: e.target.value }))}
                    />
                  </FormField>
                </div>
                <FormField id="co-l2" label="Locality / Landmark">
                  <TextInput
                    id="co-l2"
                    value={addressForm.address_line2}
                    onChange={(e) => setAddressForm((f) => ({ ...f, address_line2: e.target.value }))}
                  />
                </FormField>
                <FormField id="co-city" label="City / Town" required>
                  <TextInput
                    id="co-city"
                    value={addressForm.city}
                    onChange={(e) => setAddressForm((f) => ({ ...f, city: e.target.value }))}
                    placeholder="e.g., Udupi, Manipal, Mangaluru, Bengaluru"
                  />
                </FormField>
                <FormField id="co-state" label="State" required>
                  <TextInput
                    id="co-state"
                    value={addressForm.state}
                    onChange={(e) => setAddressForm((f) => ({ ...f, state: e.target.value }))}
                  />
                </FormField>
                <FormField id="co-pin" label="6-Digit PIN Code" required>
                  <TextInput
                    id="co-pin"
                    maxLength={6}
                    value={addressForm.pincode}
                    onChange={(e) =>
                      setAddressForm((f) => ({ ...f, pincode: e.target.value.replace(/\D/g, '') }))
                    }
                    placeholder="576101"
                  />
                </FormField>
              </div>
            )}

            {pinCheck && (
              <p className="mt-3 text-xs font-medium text-slate-700">
                Serviceability status for <strong>{pinCheck.pincode}</strong>: {pinCheck.message}
              </p>
            )}

            <div className="mt-4">
              <FormField id="co-notes" label="Delivery Note (Optional)">
                <TextInput
                  id="co-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional delivery instructions"
                />
              </FormField>
            </div>
          </section>

          {/* Payment Integration Boundary Notice */}
          <UnconfiguredNotice
            title="Payment Gateway Boundary (Phase 3+)"
            message="Razorpay and online payment gateways are intentionally excluded from Phase 2. Submitting this order creates a real server-validated order with payment_status = 'pending' without simulating a paid transaction."
          />
        </div>

        {/* Right Summary */}
        <aside className="space-y-4 lg:col-span-5">
          {loading && !quote ? (
            <LoadingState message="Validating cart & prices on server..." />
          ) : (
            quote && (
              <div className="rounded-2xl border border-slate-200 bg-[#F7F7F7] p-6">
                <h2 className="text-base font-bold text-[#222222]">Server-Validated Summary</h2>
                <ul className="mt-4 divide-y divide-slate-200 text-xs">
                  {quote.items.map((li) => (
                    <li key={`${li.product_id}-${li.variant_id || 'b'}`} className="flex justify-between gap-3 py-2.5">
                      <div>
                        <p className="font-semibold text-[#222222]">
                          {li.name} × {li.quantity}
                        </p>
                        {li.variant_title && <p className="text-slate-500">{li.variant_title}</p>}
                        {!li.is_purchasable && (
                          <p className="font-semibold text-red-700">
                            Unavailable ({li.availability_status})
                          </p>
                        )}
                      </div>
                      <span className="font-semibold text-[#222222]">{formatINR(li.line_total)}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 flex gap-2">
                  <input
                    type="text"
                    aria-label="Coupon code"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                    placeholder="Coupon code"
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs uppercase"
                  />
                  <button
                    type="button"
                    onClick={() => setCouponCode(couponInput.trim().toUpperCase())}
                    className="rounded-xl bg-[#222222] px-3.5 py-2 text-xs font-semibold text-white"
                  >
                    Apply
                  </button>
                </div>
                {quote.coupon_message && (
                  <p className={`mt-1.5 text-xs ${quote.coupon_valid ? 'text-emerald-700' : 'text-red-700'}`}>
                    {quote.coupon_message}
                  </p>
                )}

                <dl className="mt-4 space-y-2 border-t border-slate-300 pt-4 text-xs">
                  <div className="flex justify-between">
                    <dt>Subtotal</dt>
                    <dd>{formatINR(quote.subtotal)}</dd>
                  </div>
                  {quote.discount_amount > 0 && (
                    <div className="flex justify-between font-semibold text-emerald-700">
                      <dt>Discount</dt>
                      <dd>-{formatINR(quote.discount_amount)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <dt>GST</dt>
                    <dd>{quote.is_tax_configured ? formatINR(quote.tax_amount) : 'Unconfigured (₹0.00)'}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt>Shipping</dt>
                    <dd>{quote.is_shipping_configured ? formatINR(quote.shipping_amount) : 'Unconfigured (₹0.00)'}</dd>
                  </div>
                  <div className="flex justify-between border-t border-slate-300 pt-3 text-lg font-extrabold text-[#222222]">
                    <dt>Payable Total</dt>
                    <dd>{formatINR(quote.grand_total)}</dd>
                  </div>
                </dl>

                <button
                  type="submit"
                  disabled={placingOrder}
                  className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#FF6500] px-5 py-3 text-sm font-semibold text-white hover:bg-[#E05600] disabled:opacity-50"
                >
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  {placingOrder ? 'Placing Order...' : 'Place Order (Pending Payment Setup)'}
                </button>
                <p className="mt-2 flex items-center justify-center gap-1 text-[11px] text-slate-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#FF6500]" aria-hidden="true" />
                  Totals &amp; availability verified server-side
                </p>
              </div>
            )
          )}
        </aside>
      </form>
    </div>
  );
}
