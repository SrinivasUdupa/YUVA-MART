import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Headphones } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useToast } from '../../context/ToastContext';
import { submitSupportRequest } from '../../services/storefrontService';
import { FormField, TextareaInput, TextInput } from '../../components/ui/FormField';

export function SupportPage() {
  const { customerProfile, user } = useCustomerAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    name: customerProfile?.full_name || '',
    email: customerProfile?.email || user?.email || '',
    phone: customerProfile?.phone || '',
    orderNumber: '',
    subject: '',
    message: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.subject.trim() || !form.message.trim()) {
      toast.error('Missing fields', 'Name, email, subject, and message are required.');
      return;
    }
    setSubmitting(true);
    try {
      await submitSupportRequest({
        customerId: customerProfile?.id || null,
        ...form,
      });
      setSubmitted(true);
      toast.success('Support request submitted', 'Our team will review your message.');
    } catch (err) {
      toast.error('Failed to submit support request', err?.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-2.5">
          <Headphones className="h-6 w-6 text-[#FF6500]" aria-hidden="true" />
          <h1 className="text-2xl font-extrabold text-[#222222]">Customer Support</h1>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Need help with an order, PIN-code availability, cancellation, or return? Send us a message.
        </p>

        {submitted ? (
          <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900">
            Thank you. Your support request has been recorded in our system.
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField id="sup-name" label="Your Name" required>
                <TextInput id="sup-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
              </FormField>
              <FormField id="sup-email" label="Email" required>
                <TextInput id="sup-email" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
              </FormField>
              <FormField id="sup-phone" label="Phone (Optional)">
                <TextInput id="sup-phone" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
              </FormField>
              <FormField id="sup-ord" label="Order Number (Optional)">
                <TextInput id="sup-ord" value={form.orderNumber} onChange={(e) => setForm((f) => ({ ...f, orderNumber: e.target.value }))} />
              </FormField>
            </div>
            <FormField id="sup-subj" label="Subject" required>
              <TextInput id="sup-subj" value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} />
            </FormField>
            <FormField id="sup-msg" label="Message" required>
              <TextareaInput id="sup-msg" rows={4} value={form.message} onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))} />
            </FormField>
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[#FF6500] px-5 py-3 text-sm font-semibold text-white hover:bg-[#E05600]"
            >
              {submitting ? 'Sending...' : 'Send Support Request'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

const POLICIES = {
  shipping: {
    title: 'Shipping & Delivery Policy',
    body: 'Yuva Mart operates initially in serviceable areas of Karnataka, India (including Udupi, Manipal, Mangaluru, and Bengaluru) via supplier-direct fulfilment. Exact delivery charges, courier partners, and estimated delivery windows are displayed only when configured and verified for your PIN code.',
  },
  returns: {
    title: 'Cancellation, Return & Refund Policy',
    body: 'Customers may submit cancellation, return, or refund requests from their order details page. Final category-specific return windows and reverse-pickup terms are subject to approved store policy and supplier terms.',
  },
  privacy: {
    title: 'Privacy Policy',
    body: 'Customer account details, addresses, and order history are protected by Supabase Authentication and PostgreSQL Row-Level Security so only you and authorized Yuva Mart administrators can view necessary order data.',
  },
  terms: {
    title: 'Terms of Use',
    body: 'Yuva Mart is a multi-brand, single-retailer storefront displaying prices in Indian Rupees (INR). All orders and promotional coupon validations are verified server-side prior to order confirmation.',
  },
};

export function PolicyPage() {
  const { type } = useParams();
  const policy = POLICIES[type] || POLICIES.terms;

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-xs">
        <h1 className="text-2xl font-extrabold text-[#222222]">{policy.title}</h1>
        <p className="mt-4 text-sm leading-relaxed text-slate-700">{policy.body}</p>
        <p className="mt-4 rounded-xl bg-[#F7F7F7] p-3 text-xs text-slate-500">
          Note: Final legal disclosures, registered business address, and GST details will be published once finalized with the business owner and legal/tax advisors.
        </p>
      </div>
    </div>
  );
}
