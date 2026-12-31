import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CustomerAuthProvider } from '../../context/CustomerAuthContext';
import { ToastProvider } from '../../context/ToastContext';
import { AuthCallbackPage, CustomerLoginPage, RegisterPage } from './CustomerAuthPages';
import { CustomerProtectedRoute } from '../../components/storefront/CustomerProtectedRoute';
import { getAppBaseUrl, supabase } from '../../lib/supabase';

describe('Customer Auth Pages, Rate-Limit Cooldown & Email Verification', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    sessionStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  it('renders Customer Sign In page with registration link and password visibility toggle', () => {
    render(
      <ToastProvider>
        <CustomerAuthProvider>
          <MemoryRouter>
            <CustomerLoginPage />
          </MemoryRouter>
        </CustomerAuthProvider>
      </ToastProvider>
    );

    expect(screen.getByRole('heading', { name: /Sign In to Yuva Mart/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Create an account/i })).toHaveAttribute('href', '/register');

    const pwInput = document.getElementById('cust-pass');
    expect(pwInput).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: /Show password/i }));
    expect(pwInput).toHaveAttribute('type', 'text');
  });

  it('validates empty fields, invalid email, weak password, and password mismatch on RegisterPage', () => {
    render(
      <ToastProvider>
        <CustomerAuthProvider>
          <MemoryRouter>
            <RegisterPage />
          </MemoryRouter>
        </CustomerAuthProvider>
      </ToastProvider>
    );

    // Empty fields
    fireEvent.click(screen.getByRole('button', { name: /Register/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/required/i);

    // Invalid email format
    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Asha Rao' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'not-an-email' } });
    fireEvent.change(document.getElementById('reg-pass'), { target: { value: 'Secret123' } });
    fireEvent.change(document.getElementById('reg-cpass'), { target: { value: 'Secret123' } });
    fireEvent.click(screen.getByRole('button', { name: /Register/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/valid email address/i);

    // Password mismatch
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'asha@example.com' } });
    fireEvent.change(document.getElementById('reg-cpass'), { target: { value: 'Different123' } });
    fireEvent.click(screen.getByRole('button', { name: /Register/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Passwords do not match/i);

    // Weak password
    fireEvent.change(document.getElementById('reg-pass'), { target: { value: 'short' } });
    fireEvent.change(document.getElementById('reg-cpass'), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: /Register/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 8 characters/i);
  });

  it('resolves getAppBaseUrl safely for production VITE_APP_URL and strips trailing slashes', () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('VITE_APP_URL', 'https://yuva-mart.vercel.app///');
    expect(getAppBaseUrl()).toBe('https://yuva-mart.vercel.app');
  });

  it('shows Resend verification email button when unverified user attempts login', async () => {
    if (!supabase) return;
    vi.spyOn(supabase.auth, 'signInWithPassword').mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { code: 'email_not_confirmed', message: 'Email not confirmed' },
    });

    render(
      <ToastProvider>
        <CustomerAuthProvider>
          <MemoryRouter>
            <CustomerLoginPage />
          </MemoryRouter>
        </CustomerAuthProvider>
      </ToastProvider>
    );

    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'newuser@example.com' } });
    fireEvent.change(document.getElementById('cust-pass'), { target: { value: 'Secret123' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/email address is not verified yet/i);
      expect(screen.getByRole('button', { name: /Resend verification email/i })).toBeInTheDocument();
    });
  });

  it('displays exact verification message, starts 60s resend cooldown, and prevents rapid duplicate signup clicks', async () => {
    if (!supabase) return;
    const signUpSpy = vi.spyOn(supabase.auth, 'signUp').mockResolvedValue({
      data: { user: { id: 'u1', email: 'asha@example.com', identities: [{ id: 'id1' }] }, session: null },
      error: null,
    });

    render(
      <ToastProvider>
        <CustomerAuthProvider>
          <MemoryRouter>
            <RegisterPage />
          </MemoryRouter>
        </CustomerAuthProvider>
      </ToastProvider>
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Asha Rao' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'asha@example.com' } });
    fireEvent.change(document.getElementById('reg-pass'), { target: { value: 'Secret123' } });
    fireEvent.change(document.getElementById('reg-cpass'), { target: { value: 'Secret123' } });
    fireEvent.click(screen.getByRole('checkbox'));

    const submitBtn = screen.getByRole('button', { name: /Register/i });
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn); // rapid duplicate click

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Verify Your Email/i })).toBeInTheDocument();
      expect(
        screen.getByText(/Registration successful! Please check your email and verify your account before logging in\./i)
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Resend available in \d+s/i })).toBeDisabled();
    });

    expect(signUpSpy).toHaveBeenCalledTimes(1);
    expect(signUpSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          emailRedirectTo: expect.stringMatching(/\/auth\/callback$/),
        }),
      })
    );
  });

  it('handles Supabase 429 rate-limit response gracefully', async () => {
    if (!supabase) return;
    vi.spyOn(supabase.auth, 'signUp').mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { status: 429, code: 'over_email_send_rate_limit', message: 'Email rate limit exceeded' },
    });

    render(
      <ToastProvider>
        <CustomerAuthProvider>
          <MemoryRouter>
            <RegisterPage />
          </MemoryRouter>
        </CustomerAuthProvider>
      </ToastProvider>
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Asha Rao' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'asha@example.com' } });
    fireEvent.change(document.getElementById('reg-pass'), { target: { value: 'Secret123' } });
    fireEvent.change(document.getElementById('reg-cpass'), { target: { value: 'Secret123' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Register/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Email sending rate limit exceeded/i);
    });
  });

  it('handles PKCE ?code callback and redirects verified customer to /account', async () => {
    if (!supabase) return;
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({ data: { session: null }, error: null });
    const exchangeSpy = vi.spyOn(supabase.auth, 'exchangeCodeForSession').mockResolvedValueOnce({
      data: { session: { user: { id: 'u-verified', email: 'v@example.com' } } },
      error: null,
    });
    vi.spyOn(supabase, 'from').mockReturnValue({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { id: 'cust-verified', auth_user_id: 'u-verified', email: 'v@example.com', full_name: 'Verified User', status: 'active' },
            error: null,
          }),
        }),
      }),
    });

    render(
      <ToastProvider>
        <CustomerAuthProvider>
          <MemoryRouter initialEntries={['/auth/callback?code=pkce-test-code']}>
            <Routes>
              <Route path="/auth/callback" element={<AuthCallbackPage />} />
              <Route path="/account" element={<div>Verified Account Destination</div>} />
            </Routes>
          </MemoryRouter>
        </CustomerAuthProvider>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Verified Account Destination')).toBeInTheDocument();
    });
    expect(exchangeSpy).toHaveBeenCalledWith('pkce-test-code');
  });

  it('handles expired verification link errors gracefully on /auth/callback', async () => {
    render(
      <ToastProvider>
        <CustomerAuthProvider>
          <MemoryRouter initialEntries={['/auth/callback?error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired']}>
            <Routes>
              <Route path="/auth/callback" element={<AuthCallbackPage />} />
            </Routes>
          </MemoryRouter>
        </CustomerAuthProvider>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Verification Link Issue/i })).toBeInTheDocument();
      expect(
        screen.getByText(/This verification link has expired\. Please request a new verification email\./i)
      ).toBeInTheDocument();
    });
  });

  it('rejects duplicate signup when Supabase returns empty identities array', async () => {
    if (!supabase) return;
    vi.spyOn(supabase.auth, 'signUp').mockResolvedValueOnce({
      data: { user: { id: 'u-dup', email: 'dup@example.com', identities: [] }, session: null },
      error: null,
    });

    render(
      <ToastProvider>
        <CustomerAuthProvider>
          <MemoryRouter>
            <RegisterPage />
          </MemoryRouter>
        </CustomerAuthProvider>
      </ToastProvider>
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: 'Dup User' } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'dup@example.com' } });
    fireEvent.change(document.getElementById('reg-pass'), { target: { value: 'Secret123' } });
    fireEvent.change(document.getElementById('reg-cpass'), { target: { value: 'Secret123' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: /Register/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/already exists/i);
    });
  });

  it('maps invalid_credentials cleanly without masking unconfirmed errors', async () => {
    if (!supabase) return;
    vi.spyOn(supabase.auth, 'signInWithPassword').mockResolvedValueOnce({
      data: { user: null, session: null },
      error: { code: 'invalid_credentials', message: 'Invalid login credentials' },
    });

    render(
      <ToastProvider>
        <CustomerAuthProvider>
          <MemoryRouter>
            <CustomerLoginPage />
          </MemoryRouter>
        </CustomerAuthProvider>
      </ToastProvider>
    );

    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: 'user@example.com' } });
    fireEvent.change(document.getElementById('cust-pass'), { target: { value: 'WrongPass123' } });
    fireEvent.click(screen.getByRole('button', { name: /Sign In/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Incorrect email or password/i);
      expect(screen.queryByRole('button', { name: /Resend verification email/i })).not.toBeInTheDocument();
    });
  });

  it('blocks unauthenticated or unverified access to protected customer pages', async () => {
    if (!supabase) return;
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue({
      data: { session: { user: { id: 'u-unverified', email: 'u@example.com', email_confirmed_at: null } } },
      error: null,
    });

    render(
      <ToastProvider>
        <CustomerAuthProvider>
          <MemoryRouter initialEntries={['/account']}>
            <Routes>
              <Route path="/login" element={<div>Redirected To Login</div>} />
              <Route
                path="/account"
                element={
                  <CustomerProtectedRoute>
                    <div>Protected Account Page</div>
                  </CustomerProtectedRoute>
                }
              />
            </Routes>
          </MemoryRouter>
        </CustomerAuthProvider>
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Redirected To Login')).toBeInTheDocument();
      expect(screen.queryByText('Protected Account Page')).not.toBeInTheDocument();
    });
  });
});
