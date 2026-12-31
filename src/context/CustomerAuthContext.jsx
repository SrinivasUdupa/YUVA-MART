import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { getAppBaseUrl, isSupabaseConfigured, safeSupabaseSignOut, supabase } from '../lib/supabase';

const CustomerAuthContext = createContext(null);

export function CustomerAuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [customerProfile, setCustomerProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const requestIdRef = useRef(0);
  const lastUserIdRef = useRef(null);

  const loadOrCreateCustomerProfile = useCallback(async (user) => {
    const reqId = ++requestIdRef.current;
    if (!user || !supabase) {
      setCustomerProfile(null);
      return null;
    }

    const { data, error } = await supabase
      .from('customers')
      .select('id, auth_user_id, full_name, email, phone, status, created_at')
      .eq('auth_user_id', user.id)
      .maybeSingle();

    if (reqId !== requestIdRef.current) return null;

    if (error) {
      console.warn('Customer profile load failed:', error.message);
      setCustomerProfile(null);
      return null;
    }

    if (data) {
      setCustomerProfile(data);
      return data;
    }

    // Create customer profile row for newly authenticated customer (never grants admin access)
    const meta = user.user_metadata || {};
    const { data: created, error: createErr } = await supabase
      .from('customers')
      .insert({
        auth_user_id: user.id,
        full_name: meta.full_name || user.email?.split('@')[0] || 'Yuva Mart Customer',
        email: user.email || null,
        phone: meta.phone || null,
        status: 'active',
      })
      .select('id, auth_user_id, full_name, email, phone, status, created_at')
      .single();

    if (reqId !== requestIdRef.current) return null;

    if (createErr) {
      // Handle concurrent profile-creation race cleanly by re-fetching
      if (createErr.code === '23505') {
        const { data: existing } = await supabase
          .from('customers')
          .select('id, auth_user_id, full_name, email, phone, status, created_at')
          .eq('auth_user_id', user.id)
          .maybeSingle();
        if (reqId === requestIdRef.current) {
          setCustomerProfile(existing || null);
        }
        return existing || null;
      }
      console.warn('Customer profile init skipped:', createErr.message);
      setCustomerProfile(null);
      return null;
    }

    setCustomerProfile(created);
    return created;
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      if (!isSupabaseConfigured || !supabase) {
        setLoading(false);
        return;
      }
      try {
        const {
          data: { session: currentSession },
        } = await supabase.auth.getSession();
        if (!active) return;
        lastUserIdRef.current = currentSession?.user?.id || null;
        setSession(currentSession);
        if (currentSession?.user) {
          await loadOrCreateCustomerProfile(currentSession.user);
        } else {
          setCustomerProfile(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    init();

    if (!supabase) return () => { active = false; };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      const nextUserId = nextSession?.user?.id || null;
      const userChanged = nextUserId !== lastUserIdRef.current;
      lastUserIdRef.current = nextUserId;
      setSession(nextSession);
      if (!nextSession?.user) {
        requestIdRef.current += 1;
        setCustomerProfile(null);
        setLoading(false);
        return;
      }
      if (userChanged) {
        setCustomerProfile(null);
        setLoading(true);
      }
      loadOrCreateCustomerProfile(nextSession.user)
        .catch(() => {})
        .finally(() => {
          if (active) setLoading(false);
        });
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [loadOrCreateCustomerProfile]);

  const signUpCustomer = async ({ fullName, email, phone, password }) => {
    if (!supabase) throw new Error('Supabase is not configured.');
    const normalizedEmail = email.trim().toLowerCase();
    const redirectBase = getAppBaseUrl();
    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: {
        data: {
          full_name: fullName.trim(),
          phone: phone?.trim() || null,
        },
        emailRedirectTo: `${redirectBase}/auth/callback`,
      },
    });
    if (error) throw error;
    // Supabase returns a user with empty identities when email confirmation is on and the email already exists
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      const dupErr = new Error(
        'An account with this email already exists. Please sign in or reset your password.'
      );
      dupErr.code = 'user_already_exists';
      throw dupErr;
    }
    if (data?.user && data?.session) {
      await loadOrCreateCustomerProfile(data.user);
    }
    return data;
  };

  const resendVerificationEmail = async (email) => {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: email.trim().toLowerCase(),
      options: {
        emailRedirectTo: `${getAppBaseUrl()}/auth/callback`,
      },
    });
    if (error) throw error;
  };

  const signInCustomer = async (email, password) => {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (error) throw error;
    if (data?.user) {
      await loadOrCreateCustomerProfile(data.user);
    }
    return data;
  };

  const signOutCustomer = async () => {
    if (!supabase) return;
    requestIdRef.current += 1;
    lastUserIdRef.current = null;
    try {
      await safeSupabaseSignOut();
    } finally {
      setSession(null);
      setCustomerProfile(null);
    }
  };

  const updateCustomerProfile = async ({ full_name, phone }) => {
    if (!supabase || !customerProfile) throw new Error('Not signed in.');
    const { data, error } = await supabase
      .from('customers')
      .update({
        full_name: full_name.trim(),
        phone: phone?.trim() || null,
      })
      .eq('id', customerProfile.id)
      .select('id, auth_user_id, full_name, email, phone, status, created_at')
      .single();
    if (error) throw error;
    setCustomerProfile(data);
    return data;
  };

  const sendPasswordReset = async (email) => {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${getAppBaseUrl()}/auth/callback?next=/reset-password`,
    });
    if (error) throw error;
  };

  const updateCustomerPassword = async (newPassword) => {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
  };

  const refreshCustomerProfile = useCallback(
    (overrideUser) => loadOrCreateCustomerProfile(overrideUser || session?.user),
    [loadOrCreateCustomerProfile, session?.user]
  );

  const isEmailVerified = Boolean(
    session?.user && (session.user.email_confirmed_at || session.user.confirmed_at)
  );

  return (
    <CustomerAuthContext.Provider
      value={{
        session,
        user: session?.user || null,
        customerProfile,
        isAuthenticated: Boolean(session?.user),
        isEmailVerified,
        loading,
        signUpCustomer,
        resendVerificationEmail,
        signInCustomer,
        signOutCustomer,
        updateCustomerProfile,
        sendPasswordReset,
        updateCustomerPassword,
        refreshCustomerProfile,
      }}
    >
      {children}
    </CustomerAuthContext.Provider>
  );
}

export function useCustomerAuth() {
  const ctx = useContext(CustomerAuthContext);
  if (!ctx) throw new Error('useCustomerAuth must be used within CustomerAuthProvider');
  return ctx;
}
