import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useToast } from '../../context/ToastContext';
import { FormField, TextInput } from '../../components/ui/FormField';

export function CustomerLoginPage() {
  const { signInCustomer } = useCustomerAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await signInCustomer(email, password);
      toast.success('Welcome back!');
      const dest = location.state?.from?.pathname || '/';
      navigate(dest, { replace: true });
    } catch (err) {
      setError(err?.message || 'Sign in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-extrabold text-[#222222]">Sign In to Yuva Mart</h1>
        <p className="mt-1 text-xs text-slate-500">Access your orders, wishlist, and saved Karnataka addresses.</p>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <FormField id="cust-email" label="Email Address" required>
            <TextInput id="cust-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </FormField>
          <FormField id="cust-pass" label="Password" required>
            <TextInput id="cust-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </FormField>
          <div className="text-right">
            <Link to="/forgot-password" className="text-xs font-semibold text-[#FF6500] hover:underline">
              Forgot password?
            </Link>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[#FF6500] px-4 py-3 text-sm font-semibold text-white hover:bg-[#E05600] disabled:opacity-50"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-600">
          New to Yuva Mart?{' '}
          <Link to="/register" className="font-bold text-[#FF6500] hover:underline">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { signUpCustomer } = useCustomerAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    acceptedTerms: false,
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!form.fullName.trim() || !form.email.trim() || form.password.length < 6) {
      setError('Full name, email, and a password of at least 6 characters are required.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!form.acceptedTerms) {
      setError('Please accept the Terms of Use and Privacy Policy.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await signUpCustomer(form);
      if (data?.session) {
        toast.success('Account created!', 'Welcome to Yuva Mart.');
        navigate('/account', { replace: true });
      } else {
        toast.success('Verification email sent', 'Check your inbox to confirm your email address, then sign in.');
        navigate('/login', { replace: true });
      }
    } catch (err) {
      setError(err?.message || 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-extrabold text-[#222222]">Create Customer Account</h1>
        <p className="mt-1 text-xs text-slate-500">Shop across all categories with saved cart and order tracking.</p>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <FormField id="reg-name" label="Full Name" required>
            <TextInput id="reg-name" value={form.fullName} onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))} />
          </FormField>
          <FormField id="reg-email" label="Email Address" required>
            <TextInput id="reg-email" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
          </FormField>
          <FormField id="reg-phone" label="Phone Number (Optional)">
            <TextInput id="reg-phone" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
          </FormField>
          <FormField id="reg-pass" label="Password" required>
            <TextInput id="reg-pass" type="password" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
          </FormField>
          <FormField id="reg-cpass" label="Confirm Password" required>
            <TextInput id="reg-cpass" type="password" value={form.confirmPassword} onChange={(e) => setForm((f) => ({ ...f, confirmPassword: e.target.value }))} />
          </FormField>

          <label className="flex items-start gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={form.acceptedTerms}
              onChange={(e) => setForm((f) => ({ ...f, acceptedTerms: e.target.checked }))}
              className="mt-0.5 rounded border-slate-300 text-[#FF6500]"
            />
            <span>
              I accept the{' '}
              <Link to="/policies/terms" className="font-semibold text-[#FF6500] underline">Terms of Use</Link> and{' '}
              <Link to="/policies/privacy" className="font-semibold text-[#FF6500] underline">Privacy Policy</Link>.
            </span>
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[#FF6500] px-4 py-3 text-sm font-semibold text-white hover:bg-[#E05600] disabled:opacity-50"
          >
            {submitting ? 'Creating Account...' : 'Register'}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-600">
          Already have an account?{' '}
          <Link to="/login" className="font-bold text-[#FF6500] hover:underline">Sign In</Link>
        </p>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const { sendPasswordReset } = useCustomerAuth();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSending(true);
    try {
      await sendPasswordReset(email);
      setSent(true);
      toast.success('Reset email sent', 'Check your inbox for password recovery instructions.');
    } catch (err) {
      toast.error('Failed to send reset link', err?.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-extrabold text-[#222222]">Recover Password</h1>
        <p className="mt-1 text-xs text-slate-500">We will send a secure Supabase recovery link to your email.</p>
        {sent ? (
          <p className="mt-6 rounded-xl bg-emerald-50 p-4 text-xs text-emerald-800">
            Recovery instructions sent to <strong>{email}</strong>.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <FormField id="fp-email" label="Email Address" required>
              <TextInput id="fp-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </FormField>
            <button
              type="submit"
              disabled={sending}
              className="w-full rounded-xl bg-[#FF6500] px-4 py-3 text-sm font-semibold text-white hover:bg-[#E05600]"
            >
              {sending ? 'Sending...' : 'Send Recovery Link'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export function ResetPasswordPage() {
  const { updateCustomerPassword } = useCustomerAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (password.length < 6 || password !== confirm) {
      toast.error('Invalid password', 'Passwords must match and be at least 6 characters.');
      return;
    }
    setSaving(true);
    try {
      await updateCustomerPassword(password);
      toast.success('Password updated');
      navigate('/account', { replace: true });
    } catch (err) {
      toast.error('Update failed', err?.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-extrabold text-[#222222]">Set New Password</h1>
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <FormField id="rp-pass" label="New Password" required>
            <TextInput id="rp-pass" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </FormField>
          <FormField id="rp-cpass" label="Confirm New Password" required>
            <TextInput id="rp-cpass" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </FormField>
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-[#FF6500] px-4 py-3 text-sm font-semibold text-white hover:bg-[#E05600]"
          >
            {saving ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </div>
    </div>
  );
}
