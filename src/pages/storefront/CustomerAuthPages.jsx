import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, MailCheck } from 'lucide-react';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { useToast } from '../../context/ToastContext';
import { supabase } from '../../lib/supabase';
import { FormField, TextInput } from '../../components/ui/FormField';
import { LoadingState } from '../../components/ui/States';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const RESEND_COOLDOWN_SECONDS = 60;
const RESEND_COOLDOWN_STORAGE_KEY = 'ym_auth_resend_until';

function readRemainingCooldown() {
  try {
    const raw = Number(sessionStorage.getItem(RESEND_COOLDOWN_STORAGE_KEY) || 0);
    if (!raw) return 0;
    const diff = Math.ceil((raw - Date.now()) / 1000);
    return diff > 0 ? diff : 0;
  } catch {
    return 0;
  }
}

function writeCooldownUntil(seconds) {
  try {
    if (seconds > 0) {
      sessionStorage.setItem(RESEND_COOLDOWN_STORAGE_KEY, String(Date.now() + seconds * 1000));
    } else {
      sessionStorage.removeItem(RESEND_COOLDOWN_STORAGE_KEY);
    }
  } catch {
    // ignore storage restrictions
  }
}

function isValidEmail(value) {
  return EMAIL_REGEX.test(String(value || '').trim());
}

function getPasswordChecks(password) {
  const val = String(password || '');
  return {
    minLength: val.length >= 8,
    hasLetter: /[A-Za-z]/.test(val),
    hasNumber: /\d/.test(val),
  };
}

function isStrongPassword(password) {
  const c = getPasswordChecks(password);
  return c.minLength && c.hasLetter && c.hasNumber;
}

function isUnconfirmedError(err) {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  return code === 'email_not_confirmed' || msg.includes('email not confirmed') || msg.includes('not confirmed');
}

function isRateLimitError(err) {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '').toLowerCase();
  return err?.status === 429 || code.includes('rate_limit') || msg.includes('rate limit');
}

function formatAuthErrorMessage(err, fallback) {
  const code = String(err?.code || '').toLowerCase();
  const msg = String(err?.message || '');
  const lower = msg.toLowerCase();

  if (isUnconfirmedError(err)) {
    return 'Your account exists, but your email address is not verified yet. Check your inbox or use "Resend verification email" below.';
  }
  if (code === 'invalid_credentials' || lower.includes('invalid login credentials')) {
    return 'Incorrect email or password. If you recently registered, ensure you use the exact password and confirm your email address first.';
  }
  if (code === 'user_not_found' || lower.includes('user not found')) {
    return 'No account found with this email address. Please create an account first.';
  }
  if (
    code === 'user_already_exists' ||
    code === 'email_exists' ||
    lower.includes('user already registered') ||
    lower.includes('already exists')
  ) {
    return 'An account with this email address already exists. Please sign in or reset your password.';
  }
  if (isRateLimitError(err)) {
    return 'Email sending rate limit exceeded. Please wait before requesting another verification email.';
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Network error while connecting to authentication service. Check your connection and try again.';
  }
  return msg || fallback;
}

function useCooldown(initialSeconds = 0) {
  const [secondsLeft, setSecondsLeft] = useState(() => Math.max(initialSeconds, readRemainingCooldown()));

  const start = (secs) => {
    const val = Math.max(0, Number(secs) || 0);
    writeCooldownUntil(val);
    setSecondsLeft(val);
  };

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        const next = prev <= 1 ? 0 : prev - 1;
        if (next === 0) writeCooldownUntil(0);
        return next;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  return [secondsLeft, start];
}

function PasswordInput({ id, value, onChange, autoComplete, disabled }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <TextInput
        id={id}
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        disabled={disabled}
        className="pr-10"
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-[#222222]"
      >
        {visible ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
      </button>
    </div>
  );
}

export function CustomerLoginPage() {
  const { signInCustomer, resendVerificationEmail } = useCustomerAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(Boolean(location.state?.needsVerification));
  const [error, setError] = useState(
    location.state?.needsVerification
      ? 'Please verify your email address before accessing your account.'
      : ''
  );
  const [cooldown, startCooldown] = useCooldown(0);
  const submitLockRef = useRef(false);
  const resendLockRef = useRef(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    setError('');
    setNeedsVerification(false);

    if (!isValidEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      await signInCustomer(email, password);
      toast.success('Welcome back!');
      const dest = location.state?.from?.pathname || '/';
      navigate(dest, { replace: true });
    } catch (err) {
      if (isUnconfirmedError(err)) {
        setNeedsVerification(true);
      }
      setError(formatAuthErrorMessage(err, 'Sign in failed.'));
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (resendLockRef.current || cooldown > 0 || !isValidEmail(email)) return;
    resendLockRef.current = true;
    setResending(true);
    try {
      await resendVerificationEmail(email);
      startCooldown(RESEND_COOLDOWN_SECONDS);
      toast.success('Verification email sent', `Please check ${email.trim()} for your confirmation link.`);
    } catch (err) {
      if (isRateLimitError(err)) {
        startCooldown(RESEND_COOLDOWN_SECONDS);
      }
      toast.error('Could not resend email', formatAuthErrorMessage(err, 'Please try again shortly.'));
    } finally {
      resendLockRef.current = false;
      setResending(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-extrabold text-[#222222]">Sign In to Yuva Mart</h1>
        <p className="mt-1 text-xs text-slate-500">Access your orders, wishlist, and saved Karnataka addresses.</p>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <p>{error}</p>
            {needsVerification && isValidEmail(email) && (
              <button
                type="button"
                onClick={handleResend}
                disabled={resending || cooldown > 0}
                className="mt-2 font-bold text-[#FF6500] underline hover:text-[#E05600] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {resending
                  ? 'Sending confirmation email...'
                  : cooldown > 0
                    ? `Resend available in ${cooldown}s`
                    : 'Resend verification email'}
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <FormField id="cust-email" label="Email Address" required>
            <TextInput
              id="cust-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </FormField>
          <FormField id="cust-pass" label="Password" required>
            <PasswordInput
              id="cust-pass"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </FormField>
          <div className="text-right">
            <Link to="/forgot-password" className="text-xs font-semibold text-[#FF6500] hover:underline">
              Forgot password?
            </Link>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-[#FF6500] px-4 py-3 text-sm font-semibold text-white hover:bg-[#E05600] disabled:cursor-not-allowed disabled:opacity-50"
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
  const { signUpCustomer, resendVerificationEmail } = useCustomerAuth();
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
  const [resending, setResending] = useState(false);
  const [pendingEmail, setPendingEmail] = useState('');
  const [error, setError] = useState('');
  const [cooldown, startCooldown] = useCooldown(0);
  const submitLockRef = useRef(false);
  const resendLockRef = useRef(false);

  const pwChecks = getPasswordChecks(form.password);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    setError('');

    if (!form.fullName.trim() || !form.email.trim() || !form.password || !form.confirmPassword) {
      setError('Full name, email address, password, and confirm password are required.');
      return;
    }
    if (!isValidEmail(form.email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (!isStrongPassword(form.password)) {
      setError('Password must be at least 8 characters and include at least one letter and one number.');
      return;
    }
    if (!form.acceptedTerms) {
      setError('Please accept the Terms of Use and Privacy Policy.');
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const data = await signUpCustomer(form);
      if (data?.session) {
        toast.success('Account created!', 'Welcome to Yuva Mart.');
        navigate('/account', { replace: true });
      } else {
        setPendingEmail(form.email.trim().toLowerCase());
        startCooldown(RESEND_COOLDOWN_SECONDS);
        toast.success(
          'Registration successful!',
          'Please check your email and verify your account before logging in.'
        );
      }
    } catch (err) {
      if (isRateLimitError(err)) {
        startCooldown(RESEND_COOLDOWN_SECONDS);
      }
      setError(formatAuthErrorMessage(err, 'Registration failed.'));
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (pendingEmail) {
    return (
      <div className="mx-auto max-w-md px-4 py-12">
        <div className="rounded-3xl border border-emerald-200 bg-white p-6 text-center shadow-sm sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <MailCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-2xl font-extrabold text-[#222222]">Verify Your Email</h1>
          <p className="mt-2 text-xs font-medium leading-relaxed text-slate-700">
            Registration successful! Please check your email and verify your account before logging in.
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Confirmation link sent to <strong className="text-[#222222]">{pendingEmail}</strong>. Check your spam folder if it does not appear in a minute.
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <Link
              to="/login"
              className="w-full rounded-xl bg-[#FF6500] px-4 py-3 text-sm font-semibold text-white hover:bg-[#E05600]"
            >
              Go to Sign In
            </Link>
            <button
              type="button"
              disabled={resending || cooldown > 0}
              onClick={async () => {
                if (resendLockRef.current || cooldown > 0) return;
                resendLockRef.current = true;
                setResending(true);
                try {
                  await resendVerificationEmail(pendingEmail);
                  startCooldown(RESEND_COOLDOWN_SECONDS);
                  toast.success('Verification email resent', `Check ${pendingEmail} again.`);
                } catch (err) {
                  if (isRateLimitError(err)) {
                    startCooldown(RESEND_COOLDOWN_SECONDS);
                  }
                  toast.error('Resend failed', formatAuthErrorMessage(err, 'Please wait a moment before retrying.'));
                } finally {
                  resendLockRef.current = false;
                  setResending(false);
                }
              }}
              className="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-semibold text-[#222222] hover:border-[#FF6500] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {resending
                ? 'Resending...'
                : cooldown > 0
                  ? `Resend available in ${cooldown}s`
                  : 'Resend Verification Email'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-extrabold text-[#222222]">Create Customer Account</h1>
        <p className="mt-1 text-xs text-slate-500">Shop across all categories with saved cart and order tracking.</p>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <FormField id="reg-name" label="Full Name" required>
            <TextInput
              id="reg-name"
              autoComplete="name"
              value={form.fullName}
              onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
            />
          </FormField>
          <FormField id="reg-email" label="Email Address" required>
            <TextInput
              id="reg-email"
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            />
          </FormField>
          <FormField id="reg-phone" label="Phone Number (Optional)">
            <TextInput
              id="reg-phone"
              type="tel"
              autoComplete="tel"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
            />
          </FormField>
          <FormField id="reg-pass" label="Password" required>
            <PasswordInput
              id="reg-pass"
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
            />
          </FormField>
          {form.password && (
            <ul className="space-y-1 rounded-xl bg-[#F7F7F7] px-3 py-2 text-[11px]">
              <li className={pwChecks.minLength ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                {pwChecks.minLength ? '✓' : '•'} At least 8 characters
              </li>
              <li className={pwChecks.hasLetter ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                {pwChecks.hasLetter ? '✓' : '•'} Contains at least one letter
              </li>
              <li className={pwChecks.hasNumber ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                {pwChecks.hasNumber ? '✓' : '•'} Contains at least one number
              </li>
            </ul>
          )}
          <FormField id="reg-cpass" label="Confirm Password" required>
            <PasswordInput
              id="reg-cpass"
              autoComplete="new-password"
              value={form.confirmPassword}
              onChange={(e) => setForm((f) => ({ ...f, confirmPassword: e.target.value }))}
            />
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
            className="w-full rounded-xl bg-[#FF6500] px-4 py-3 text-sm font-semibold text-white hover:bg-[#E05600] disabled:cursor-not-allowed disabled:opacity-50"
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
  const submitLockRef = useRef(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitLockRef.current) return;
    if (!isValidEmail(email)) {
      toast.error('Invalid email', 'Please enter a valid email address.');
      return;
    }
    submitLockRef.current = true;
    setSending(true);
    try {
      await sendPasswordReset(email);
      setSent(true);
      toast.success('Reset email sent', 'Check your inbox for password recovery instructions.');
    } catch (err) {
      toast.error('Failed to send reset link', formatAuthErrorMessage(err, 'Unable to send reset email.'));
    } finally {
      submitLockRef.current = false;
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-extrabold text-[#222222]">Recover Password</h1>
        <p className="mt-1 text-xs text-slate-500">We will send a secure Supabase recovery link to your email.</p>
        {sent ? (
          <p className="mt-6 rounded-xl bg-emerald-50 p-4 text-xs text-emerald-800">
            Recovery instructions sent to <strong>{email}</strong>.
          </p>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <FormField id="fp-email" label="Email Address" required>
              <TextInput id="fp-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </FormField>
            <button
              type="submit"
              disabled={sending}
              className="w-full rounded-xl bg-[#FF6500] px-4 py-3 text-sm font-semibold text-white hover:bg-[#E05600] disabled:opacity-50"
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
    if (!isStrongPassword(password)) {
      toast.error('Weak password', 'Use at least 8 characters with at least one letter and one number.');
      return;
    }
    if (password !== confirm) {
      toast.error('Invalid password', 'Passwords must match.');
      return;
    }
    setSaving(true);
    try {
      await updateCustomerPassword(password);
      toast.success('Password updated');
      navigate('/account', { replace: true });
    } catch (err) {
      toast.error('Update failed', formatAuthErrorMessage(err, 'Unable to update password.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="text-2xl font-extrabold text-[#222222]">Set New Password</h1>
        <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
          <FormField id="rp-pass" label="New Password" required>
            <PasswordInput id="rp-pass" value={password} onChange={(e) => setPassword(e.target.value)} />
          </FormField>
          <FormField id="rp-cpass" label="Confirm New Password" required>
            <PasswordInput id="rp-cpass" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </FormField>
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-[#FF6500] px-4 py-3 text-sm font-semibold text-white hover:bg-[#E05600] disabled:opacity-50"
          >
            {saving ? 'Updating...' : 'Update Password'}
          </button>
        </form>
      </div>
    </div>
  );
}

function parseSafeNextPath(rawNext, flowType) {
  if (flowType === 'recovery') return '/reset-password';
  if (rawNext && rawNext.startsWith('/') && !rawNext.startsWith('//')) {
    return rawNext;
  }
  return '/account';
}

export function AuthCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { refreshCustomerProfile, resendVerificationEmail } = useCustomerAuth();

  const handledRef = useRef(false);
  const resendLockRef = useRef(false);
  const [status, setStatus] = useState('verifying'); // 'verifying' | 'verified' | 'error'
  const [errorMessage, setErrorMessage] = useState('');
  const [resendEmail, setResendEmail] = useState('');
  const [resending, setResending] = useState(false);
  const [cooldown, startCooldown] = useCooldown(0);

  useEffect(() => {
    if (handledRef.current) return;
    handledRef.current = true;

    let active = true;

    async function completeAuthCallback() {
      if (!supabase) {
        if (active) {
          setStatus('error');
          setErrorMessage('Authentication service is not configured.');
        }
        return;
      }

      const hashParams = new URLSearchParams(
        window.location.hash.startsWith('#') ? window.location.hash.slice(1) : ''
      );

      const errParam = searchParams.get('error') || hashParams.get('error');
      const errCode = searchParams.get('error_code') || hashParams.get('error_code') || '';
      const errDesc = searchParams.get('error_description') || hashParams.get('error_description') || '';

      if (errParam || errDesc) {
        if (!active) return;
        const lower = `${errCode} ${errDesc}`.toLowerCase();
        setStatus('error');
        setErrorMessage(
          lower.includes('expired') || errCode === 'otp_expired'
            ? 'This verification link has expired. Please request a new verification email.'
            : 'This verification link is invalid or has already been used.'
        );
        return;
      }

      const code = searchParams.get('code');
      const tokenHash = searchParams.get('token_hash');
      const flowType = searchParams.get('type') || hashParams.get('type') || '';
      const nextPath = parseSafeNextPath(searchParams.get('next'), flowType);

      try {
        let verifiedSession = null;

        if (code) {
          const { data: existing } = await supabase.auth.getSession();
          if (existing?.session) {
            verifiedSession = existing.session;
          } else {
            const { data, error } = await supabase.auth.exchangeCodeForSession(code);
            if (error) throw error;
            verifiedSession = data?.session || null;
          }
        } else if (tokenHash && flowType) {
          const { data, error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: flowType,
          });
          if (error) throw error;
          verifiedSession = data?.session || null;
        } else {
          const { data, error } = await supabase.auth.getSession();
          if (error) throw error;
          verifiedSession = data?.session || null;
        }

        if (!verifiedSession) {
          throw new Error('This verification link is invalid or has already been used.');
        }

        await refreshCustomerProfile(verifiedSession.user).catch(() => {});

        if (!active) return;
        setStatus('verified');
        toast.success(
          flowType === 'recovery' ? 'Recovery verified' : 'Email verified!',
          flowType === 'recovery'
            ? 'You can now set a new password.'
            : 'Your email has been successfully verified! You can now log in to YUVA MART.'
        );
        navigate(nextPath, { replace: true });
      } catch (err) {
        if (!active) return;
        const msg = String(err?.message || '');
        const lower = msg.toLowerCase();
        setStatus('error');
        setErrorMessage(
          lower.includes('expired')
            ? 'This verification link has expired. Please request a new verification email.'
            : 'This verification link is invalid or has already been used.'
        );
      }
    }

    completeAuthCallback();

    return () => {
      active = false;
    };
  }, [navigate, refreshCustomerProfile, searchParams, toast]);

  if (status === 'verifying') {
    return (
      <div className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
          <LoadingState message="Verifying your email address. Please wait..." />
        </div>
      </div>
    );
  }

  if (status === 'verified') {
    return (
      <div className="mx-auto max-w-md px-4 py-12">
        <div className="rounded-3xl border border-emerald-200 bg-white p-8 text-center shadow-sm">
          <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" aria-hidden="true" />
          <h1 className="mt-3 text-xl font-extrabold text-[#222222]">Email Verified</h1>
          <p className="mt-1 text-xs text-slate-600">
            Your email has been successfully verified! You can now log in to YUVA MART.
          </p>
          <Link
            to="/account"
            className="mt-5 inline-block rounded-xl bg-[#FF6500] px-5 py-2.5 text-xs font-semibold text-white"
          >
            Continue to Account
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <div className="rounded-3xl border border-red-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-2.5 text-red-700">
          <AlertCircle className="h-6 w-6 shrink-0" aria-hidden="true" />
          <h1 className="text-xl font-extrabold text-[#222222]">Verification Link Issue</h1>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-600">{errorMessage}</p>

        <form
          className="mt-5 space-y-3 border-t border-slate-100 pt-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (resendLockRef.current || cooldown > 0) return;
            if (!isValidEmail(resendEmail)) {
              toast.error('Invalid email', 'Enter a valid email address.');
              return;
            }
            resendLockRef.current = true;
            setResending(true);
            try {
              await resendVerificationEmail(resendEmail);
              startCooldown(RESEND_COOLDOWN_SECONDS);
              toast.success('Verification email sent', `Check ${resendEmail.trim()} for a fresh link.`);
            } catch (err) {
              if (isRateLimitError(err)) {
                startCooldown(RESEND_COOLDOWN_SECONDS);
              }
              toast.error('Resend failed', formatAuthErrorMessage(err, 'Unable to resend email.'));
            } finally {
              resendLockRef.current = false;
              setResending(false);
            }
          }}
        >
          <FormField id="cb-resend-email" label="Resend Confirmation Email">
            <TextInput
              id="cb-resend-email"
              type="email"
              value={resendEmail}
              onChange={(e) => setResendEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </FormField>
          <button
            type="submit"
            disabled={resending || cooldown > 0}
            className="w-full rounded-xl bg-[#FF6500] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#E05600] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {resending
              ? 'Sending...'
              : cooldown > 0
                ? `Resend available in ${cooldown}s`
                : 'Send New Verification Link'}
          </button>
        </form>

        <div className="mt-5 flex justify-center gap-4 text-xs font-semibold">
          <Link to="/login" className="text-[#FF6500] hover:underline">
            Back to Sign In
          </Link>
          <Link to="/register" className="text-slate-600 hover:underline">
            Register Again
          </Link>
        </div>
      </div>
    </div>
  );
}
