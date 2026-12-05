import { useAuth } from '../../context/AuthContext';

/**
 * UI-only gate. Real authorization is enforced by PostgreSQL RLS in Supabase.
 */
export function PermissionGate({ permission, requireOwner = false, fallback = null, children }) {
  const { isOwnerAdmin, hasPermission } = useAuth();
  if (requireOwner && !isOwnerAdmin) return fallback;
  if (permission && !hasPermission(permission)) return fallback;
  return children;
}
