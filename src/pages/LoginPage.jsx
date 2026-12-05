import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { BRAND } from '../lib/constants';
import { FormField, TextInput } from '../components/ui/FormField';

export function LoginPage() {
  const { session, isAuthorizedAdmin, loading, signIn, authError } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const location = useLocation();

  if (!loading && session && isAuthorizedAdmin) {
    const dest = location.state?.from?.pathname || '/admin';
    return <Navigate to={dest} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Enter both email and password.');
      return;
    }

    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err?.message || 'Sign in failed. Verify your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F7F7F7] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex flex-col items-center text-center">
          <img
            src="/yuva-mart-logo.png"
            alt="Yuva Mart"
            className="h-14 w-auto object-contain"
          />
          <p className="mt-2 text-xs font-medium text-slate-500">{BRAND.tagline}</p>
          <h1 className="mt-4 text-xl font-bold text-[#222222]">Admin Console Sign In</h1>
          <p className="mt-1 text-xs text-slate-500">
            Authorized Yuva Mart administrators only. Public registration is disabled.
          </p>
        </div>

        {!isSupabaseConfigured && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <p className="font-semibold">Supabase environment not configured</p>
              <p className="mt-1">
                Copy <code>.env.example</code> to <code>.env.local</code>, add{' '}
                <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_PUBLISHABLE_KEY</code>, and run{' '}
                <code>database_setup.sql</code> per <code>SUPABASE_SETUP.md</code>.
              </p>
            </div>
          </div>
        )}

        {(error || authError) && (
          <div
            role="alert"
            className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800"
          >
            {error || authError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <FormField id="login-email" label="Admin Email" required>
            <TextInput
              id="login-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="owner@example.com"
              disabled={!isSupabaseConfigured || submitting}
            />
          </FormField>

          <FormField id="login-password" label="Password" required>
            <TextInput
              id="login-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              disabled={!isSupabaseConfigured || submitting}
            />
          </FormField>

          <button
            type="submit"
            disabled={!isSupabaseConfigured || submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#FF6500] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#E05600] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? 'Signing in...' : 'Sign In to Admin'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
