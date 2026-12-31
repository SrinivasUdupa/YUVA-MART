import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseKey &&
  !supabaseUrl.includes('your-project-ref') &&
  !supabaseKey.includes('your-supabase-')
);

/**
 * Resolves the canonical origin URL for Supabase auth email redirects.
 * - On localhost in development: uses window.location.origin (http://localhost:5173)
 * - In production: uses VITE_APP_URL (trailing slashes stripped, never localhost)
 */
export function getAppBaseUrl() {
  const envUrl = (import.meta.env.VITE_APP_URL || '').trim().replace(/\/+$/, '');
  const hasWindow = typeof window !== 'undefined' && Boolean(window.location?.origin);
  const isLocalHost =
    hasWindow && ['localhost', '127.0.0.1'].includes(window.location.hostname);

  if (import.meta.env.DEV && isLocalHost) {
    return window.location.origin.replace(/\/+$/, '');
  }

  if (envUrl && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(envUrl)) {
    return envUrl;
  }

  return hasWindow ? window.location.origin.replace(/\/+$/, '') : 'https://yuva-mart.vercel.app';
}

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function requireSupabase() {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (or VITE_SUPABASE_ANON_KEY) to .env.local.'
    );
  }
  return supabase;
}

export function getPublicProductImageUrl(storagePath) {
  if (!storagePath || !supabase) return null;
  if (storagePath.startsWith('http://') || storagePath.startsWith('https://')) {
    return storagePath;
  }
  const { data } = supabase.storage.from('product-images').getPublicUrl(storagePath);
  return data?.publicUrl || null;
}

let signOutInFlight = null;

/**
 * Safely signs out of the current browser session without triggering stale-JWT
 * global logout 403 errors or duplicate concurrent /logout requests.
 */
export async function safeSupabaseSignOut() {
  if (!supabase) return;
  if (signOutInFlight) return signOutInFlight;

  signOutInFlight = (async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();

    if (!session?.access_token) {
      return;
    }

    // If the access token is already past expiry, try refreshing once.
    // A rejected refresh in GoTrue already clears storage and emits SIGNED_OUT,
    // avoiding a dead JWT POST /logout -> 403.
    const expiresAtMs = session.expires_at ? session.expires_at * 1000 : 0;
    if (expiresAtMs && expiresAtMs <= Date.now() + 5000) {
      const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
      if (refreshErr || !refreshed?.session?.access_token) {
        return;
      }
    }

    // Use local scope so signing out this browser session revokes only its token
    // on Supabase Auth without invalidating other tabs/devices into 403 session_not_found.
    const { error } = await supabase.auth.signOut({ scope: 'local' });
    if (error) {
      throw error;
    }
  })().finally(() => {
    signOutInFlight = null;
  });

  return signOutInFlight;
}
