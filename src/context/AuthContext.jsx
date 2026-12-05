import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, safeSupabaseSignOut, supabase } from '../lib/supabase';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [adminProfile, setAdminProfile] = useState(null);
  const [roles, setRoles] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);
  const requestIdRef = useRef(0);
  const lastUserIdRef = useRef(null);

  const clearAdminState = useCallback(() => {
    setAdminProfile(null);
    setRoles([]);
    setPermissions([]);
  }, []);

  const loadAdminAuthorization = useCallback(
    async (user) => {
      const reqId = ++requestIdRef.current;
      if (!user || !supabase) {
        clearAdminState();
        return;
      }

      setAuthError(null);
      // Verify active admin profile + active roles from database (auth.users alone is never sufficient)
      const { data: profile, error: profileErr } = await supabase
        .from('admin_profiles')
        .select('id, email, full_name, phone, is_active')
        .eq('id', user.id)
        .maybeSingle();

      if (reqId !== requestIdRef.current) return;

      if (profileErr) {
        clearAdminState();
        setAuthError(
          profileErr.message || 'Unable to verify admin authorization in database.'
        );
        return;
      }

      if (!profile || !profile.is_active) {
        clearAdminState();
        return;
      }

      const { data: userRoles, error: rolesErr } = await supabase
        .from('user_roles')
        .select(
          `
          id,
          is_active,
          role:roles (
            id,
            code,
            name,
            is_active,
            role_permissions (
              permission:permissions ( code )
            )
          )
        `
        )
        .eq('user_id', user.id)
        .eq('is_active', true);

      if (reqId !== requestIdRef.current) return;

      if (rolesErr) {
        clearAdminState();
        setAuthError(rolesErr.message || 'Unable to load admin roles.');
        return;
      }

      const activeRoles = (userRoles || [])
        .map((ur) => ur.role)
        .filter((r) => r && r.is_active);

      if (activeRoles.length === 0) {
        clearAdminState();
        return;
      }

      const permSet = new Set();
      for (const role of activeRoles) {
        for (const rp of role.role_permissions || []) {
          if (rp?.permission?.code) permSet.add(rp.permission.code);
        }
      }

      setAdminProfile(profile);
      setRoles(activeRoles.map(({ id, code, name }) => ({ id, code, name })));
      setPermissions(Array.from(permSet));
    },
    [clearAdminState]
  );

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
          error,
        } = await supabase.auth.getSession();

        if (!active) return;
        if (error) {
          lastUserIdRef.current = null;
          setAuthError(error.message);
          setSession(null);
          clearAdminState();
        } else {
          lastUserIdRef.current = currentSession?.user?.id || null;
          setSession(currentSession);
          if (currentSession?.user) {
            await loadAdminAuthorization(currentSession.user);
          } else {
            clearAdminState();
          }
        }
      } catch (err) {
        if (active) setAuthError(err?.message || 'Failed to restore session.');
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
        clearAdminState();
        setAuthError(null);
        setLoading(false);
        return;
      }

      if (userChanged) {
        // Clear any prior session's privileges immediately before verifying the newly signed-in user
        clearAdminState();
        setLoading(true);
        loadAdminAuthorization(nextSession.user).finally(() => {
          if (active) setLoading(false);
        });
      } else {
        loadAdminAuthorization(nextSession.user).catch(() => {});
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [clearAdminState, loadAdminAuthorization]);

  const signIn = async (email, password) => {
    if (!supabase) {
      throw new Error('Supabase environment variables are not configured.');
    }
    setAuthError(null);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  };

  const signOut = async () => {
    if (!supabase) return;
    requestIdRef.current += 1;
    lastUserIdRef.current = null;
    try {
      await safeSupabaseSignOut();
    } finally {
      setSession(null);
      setAuthError(null);
      clearAdminState();
    }
  };

  const isOwnerAdmin = roles.some((r) => r.code === 'owner_admin');
  const isAuthorizedAdmin = Boolean(
    !loading &&
      session?.user &&
      adminProfile?.id === session.user.id &&
      adminProfile?.is_active &&
      roles.length > 0
  );
  const hasPermission = (code) => isOwnerAdmin || permissions.includes(code);

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user || null,
        adminProfile,
        roles,
        permissions,
        isOwnerAdmin,
        isAuthorizedAdmin,
        hasPermission,
        loading,
        authError,
        signIn,
        signOut,
        refreshAuthorization: () => loadAdminAuthorization(session?.user),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
