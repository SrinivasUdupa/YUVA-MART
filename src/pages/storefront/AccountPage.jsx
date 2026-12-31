import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, LogOut, MapPin, Package, Plus, Star, Trash2, User } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useToast } from '../../context/ToastContext';
import {
  deleteCustomerAddress,
  listCustomerAddresses,
  listCustomerOrders,
  listCustomerOwnReviews,
  saveCustomerAddress,
} from '../../services/storefrontService';
import { formatDateTime, formatINR } from '../../lib/formatters';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { FormField, TextInput } from '../../components/ui/FormField';
import { LoadingState } from '../../components/ui/States';

const EMPTY_ADDR = {
  id: null,
  label: 'Home',
  recipient_name: '',
  phone: '',
  address_line1: '',
  address_line2: '',
  city: '',
  district: '',
  state: 'Karnataka',
  pincode: '',
  is_default: false,
};

export function AccountPage() {
  const { customerProfile, user, signOutCustomer, updateCustomerProfile, updateCustomerPassword } =
    useCustomerAuth();
  const toast = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState('overview');
  const [addresses, setAddresses] = useState([]);
  const [orders, setOrders] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);

  const [profileForm, setProfileForm] = useState({ full_name: '', phone: '' });
  const [addrFormOpen, setAddrFormOpen] = useState(false);
  const [addrForm, setAddrForm] = useState(EMPTY_ADDR);
  const [newPassword, setNewPassword] = useState('');

  const loadAccountData = useCallback(async () => {
    if (!customerProfile?.id) return;
    setLoading(true);
    try {
      const [addrList, orderList, revList] = await Promise.all([
        listCustomerAddresses(customerProfile.id),
        listCustomerOrders(),
        listCustomerOwnReviews(customerProfile.id),
      ]);
      setAddresses(addrList);
      setOrders(orderList);
      setReviews(revList);
      setProfileForm({
        full_name: customerProfile.full_name || '',
        phone: customerProfile.phone || '',
      });
    } catch (err) {
      toast.error('Failed to load account', err?.message);
    } finally {
      setLoading(false);
    }
  }, [customerProfile?.id, customerProfile?.full_name, customerProfile?.phone, toast]);

  useEffect(() => {
    loadAccountData();
  }, [loadAccountData]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    try {
      await updateCustomerProfile(profileForm);
      toast.success('Profile updated');
    } catch (err) {
      toast.error('Update failed', err?.message);
    }
  };

  const handleSaveAddress = async (e) => {
    e.preventDefault();
    if (!addrForm.recipient_name.trim() || !addrForm.address_line1.trim() || !/^[0-9]{6}$/.test(addrForm.pincode)) {
      toast.error('Invalid address', 'Recipient name, address line 1, city, and 6-digit PIN are required.');
      return;
    }
    try {
      await saveCustomerAddress(customerProfile.id, addrForm);
      toast.success('Address saved');
      setAddrFormOpen(false);
      setAddrForm(EMPTY_ADDR);
      loadAccountData();
    } catch (err) {
      toast.error('Failed to save address', err?.message);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error('Password too short', 'Minimum 6 characters required.');
      return;
    }
    try {
      await updateCustomerPassword(newPassword);
      setNewPassword('');
      toast.success('Password updated');
    } catch (err) {
      toast.error('Failed to update password', err?.message);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-extrabold text-[#222222]">
            Welcome, {customerProfile?.full_name || user?.email}
          </h1>
          <p className="text-xs text-slate-500">{customerProfile?.email || user?.email}</p>
        </div>
        <button
          type="button"
          onClick={async () => {
            try {
              await signOutCustomer();
              navigate('/', { replace: true });
            } catch (err) {
              toast.error('Sign out failed', err?.message || 'Unable to end session cleanly.');
            }
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-[#222222] hover:border-[#FF6500] hover:text-[#FF6500]"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign Out
        </button>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <aside className="lg:col-span-3">
          <nav aria-label="Account navigation" className="space-y-1 rounded-2xl border border-slate-200 bg-white p-3">
            {[
              { key: 'overview', label: 'Overview', icon: User },
              { key: 'orders', label: `My Orders (${orders.length})`, icon: Package },
              { key: 'addresses', label: `Address Book (${addresses.length})`, icon: MapPin },
              { key: 'reviews', label: `My Reviews (${reviews.length})`, icon: Star },
              { key: 'settings', label: 'Profile & Security', icon: User },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold ${
                    tab === t.key
                      ? 'bg-[#FF6500] text-white'
                      : 'text-[#222222] hover:bg-[#F7F7F7]'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{t.label}</span>
                </button>
              );
            })}
            <Link
              to="/wishlist"
              className="flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-[#222222] hover:bg-[#F7F7F7]"
            >
              <Heart className="h-4 w-4" aria-hidden="true" />
              <span>Wishlist</span>
            </Link>
          </nav>
        </aside>

        <div className="lg:col-span-9">
          {loading ? (
            <LoadingState />
          ) : tab === 'overview' ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">Orders Placed</p>
                  <p className="mt-1 text-2xl font-extrabold">{orders.length}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">Saved Addresses</p>
                  <p className="mt-1 text-2xl font-extrabold">{addresses.length}</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <p className="text-xs text-slate-500">Product Reviews</p>
                  <p className="mt-1 text-2xl font-extrabold">{reviews.length}</p>
                </div>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="text-base font-bold text-[#222222]">Recent Orders</h2>
                {orders.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">You have not placed any orders yet.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-slate-100 text-xs">
                    {orders.slice(0, 5).map((o) => (
                      <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                        <div>
                          <Link to={`/account/orders/${o.id}`} className="font-bold text-[#FF6500] hover:underline">
                            {o.order_number}
                          </Link>
                          <p className="text-slate-500">{formatDateTime(o.placed_at)}</p>
                        </div>
                        <div className="flex items-center gap-3">
                          <StatusBadge status={o.order_status} />
                          <strong className="text-[#222222]">{formatINR(o.grand_total_amount)}</strong>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : tab === 'orders' ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="mb-4 text-base font-bold text-[#222222]">My Order History</h2>
              {orders.length === 0 ? (
                <p className="text-xs text-slate-500">No orders placed yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {orders.map((o) => (
                    <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                      <div>
                        <Link to={`/account/orders/${o.id}`} className="text-sm font-bold text-[#FF6500] hover:underline">
                          {o.order_number}
                        </Link>
                        <p className="text-slate-500">
                          {formatDateTime(o.placed_at)} · {o.items?.length || 0} item(s)
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={o.order_status} />
                        <StatusBadge status={o.payment_status} />
                        {(o.payment_status === 'demo_success' || String(o.payment_mode || '').toLowerCase() === 'demo') && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-900 uppercase">
                            DEMO
                          </span>
                        )}
                        <strong className="text-sm">{formatINR(o.grand_total_amount)}</strong>
                        <Link
                          to={`/account/orders/${o.id}`}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 font-semibold hover:border-[#FF6500]"
                        >
                          Track / Manage
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : tab === 'addresses' ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[#222222]">Saved Delivery Addresses</h2>
                <button
                  type="button"
                  onClick={() => {
                    setAddrForm(EMPTY_ADDR);
                    setAddrFormOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#FF6500] px-3.5 py-2 text-xs font-semibold text-white"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add Address
                </button>
              </div>

              {addrFormOpen && (
                <form onSubmit={handleSaveAddress} className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-2">
                  <FormField id="ad-label" label="Address Type (Home / Work)">
                    <TextInput id="ad-label" value={addrForm.label} onChange={(e) => setAddrForm((a) => ({ ...a, label: e.target.value }))} />
                  </FormField>
                  <FormField id="ad-rec" label="Full Name" required>
                    <TextInput id="ad-rec" value={addrForm.recipient_name} onChange={(e) => setAddrForm((a) => ({ ...a, recipient_name: e.target.value }))} />
                  </FormField>
                  <FormField id="ad-ph" label="Mobile Number" required>
                    <TextInput id="ad-ph" value={addrForm.phone} onChange={(e) => setAddrForm((a) => ({ ...a, phone: e.target.value }))} />
                  </FormField>
                  <FormField id="ad-l1" label="House / Building / Street" required>
                    <TextInput id="ad-l1" value={addrForm.address_line1} onChange={(e) => setAddrForm((a) => ({ ...a, address_line1: e.target.value }))} />
                  </FormField>
                  <FormField id="ad-l2" label="Locality / Landmark">
                    <TextInput id="ad-l2" value={addrForm.address_line2} onChange={(e) => setAddrForm((a) => ({ ...a, address_line2: e.target.value }))} />
                  </FormField>
                  <FormField id="ad-city" label="City" required>
                    <TextInput id="ad-city" value={addrForm.city} onChange={(e) => setAddrForm((a) => ({ ...a, city: e.target.value }))} />
                  </FormField>
                  <FormField id="ad-dist" label="District">
                    <TextInput id="ad-dist" value={addrForm.district} onChange={(e) => setAddrForm((a) => ({ ...a, district: e.target.value }))} />
                  </FormField>
                  <FormField id="ad-st" label="State" required>
                    <TextInput id="ad-st" value={addrForm.state} onChange={(e) => setAddrForm((a) => ({ ...a, state: e.target.value }))} />
                  </FormField>
                  <FormField id="ad-pin" label="6-Digit PIN Code" required>
                    <TextInput id="ad-pin" maxLength={6} value={addrForm.pincode} onChange={(e) => setAddrForm((a) => ({ ...a, pincode: e.target.value.replace(/\D/g, '') }))} />
                  </FormField>
                  <div className="flex items-center gap-2">
                    <input type="checkbox" id="ad-def" checked={addrForm.is_default} onChange={(e) => setAddrForm((a) => ({ ...a, is_default: e.target.checked }))} />
                    <label htmlFor="ad-def" className="text-xs font-medium">Set as default address</label>
                  </div>
                  <div className="sm:col-span-2 flex justify-end gap-2">
                    <button type="button" onClick={() => setAddrFormOpen(false)} className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold">Cancel</button>
                    <button type="submit" className="rounded-xl bg-[#FF6500] px-4 py-2 text-xs font-semibold text-white">Save Address</button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {addresses.map((addr) => (
                  <div key={addr.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-[#222222]">
                        {addr.recipient_name} ({addr.label || 'Address'})
                      </span>
                      {addr.is_default && (
                        <span className="rounded-full bg-[#FFF3EB] px-2 py-0.5 text-[10px] font-bold text-[#FF6500]">
                          Default
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-slate-600">
                      {addr.address_line1}, {addr.address_line2 ? `${addr.address_line2}, ` : ''}
                      {addr.city}, {addr.state} — {addr.pincode}
                    </p>
                    <p className="mt-1 text-slate-500">Phone: {addr.phone}</p>
                    <div className="mt-3 flex gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setAddrForm({ ...addr, address_line2: addr.address_line2 || '', district: addr.district || '' });
                          setAddrFormOpen(true);
                        }}
                        className="font-semibold text-[#FF6500] hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteCustomerAddress(addr.id);
                          toast.success('Address deleted');
                          loadAccountData();
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-red-600 hover:underline"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : tab === 'reviews' ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="mb-4 text-base font-bold text-[#222222]">My Submitted Reviews</h2>
              {reviews.length === 0 ? (
                <p className="text-xs text-slate-500">You have not written any product reviews yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {reviews.map((r) => (
                    <li key={r.id} className="py-3">
                      <div className="flex items-center justify-between">
                        <Link to={`/product/${r.product?.slug}`} className="font-bold text-[#FF6500] hover:underline">
                          {r.product?.name}
                        </Link>
                        <StatusBadge status={r.moderation_status} />
                      </div>
                      <p className="mt-1 font-semibold">{r.rating}★ {r.title || ''}</p>
                      {r.comment && <p className="text-slate-600">{r.comment}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <form onSubmit={handleSaveProfile} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="text-base font-bold text-[#222222]">Personal Information</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <FormField id="pf-name" label="Full Name" required>
                    <TextInput id="pf-name" value={profileForm.full_name} onChange={(e) => setProfileForm((p) => ({ ...p, full_name: e.target.value }))} />
                  </FormField>
                  <FormField id="pf-phone" label="Phone Number">
                    <TextInput id="pf-phone" value={profileForm.phone} onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))} />
                  </FormField>
                </div>
                <button type="submit" className="rounded-xl bg-[#FF6500] px-4 py-2 text-xs font-semibold text-white">
                  Save Profile
                </button>
              </form>

              <form onSubmit={handleChangePassword} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
                <h2 className="text-base font-bold text-[#222222]">Change Password</h2>
                <FormField id="pf-pw" label="New Password">
                  <TextInput id="pf-pw" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                </FormField>
                <button type="submit" className="rounded-xl bg-[#222222] px-4 py-2 text-xs font-semibold text-white">
                  Update Password
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
