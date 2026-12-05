import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { LoadingState, PermissionDeniedState } from './States';

export function ProtectedRoute({ children, permission = null }) {
  const { session, isAuthorizedAdmin, hasPermission, loading, authError, signOut } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F7F7] p-6">
        <LoadingState message="Verifying admin session and database permissions..." />
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!isAuthorizedAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F7F7] p-6">
        <PermissionDeniedState
          title="Admin Access Required"
          message={
            authError ||
            'You are signed in, but this account does not have an active admin profile and role in the database. An auth.users record alone does not grant admin access.'
          }
          action={
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Link
                to="/"
                className="rounded-lg bg-[#FF6500] px-4 py-2 text-sm font-semibold text-white hover:bg-[#E05600]"
              >
                Return to Storefront
              </Link>
              <button
                type="button"
                onClick={() => signOut()}
                className="rounded-lg bg-[#222222] px-4 py-2 text-sm font-semibold text-white hover:bg-black"
              >
                Sign out
              </button>
            </div>
          }
        />
      </div>
    );
  }

  if (permission && !hasPermission(permission)) {
    return (
      <div className="p-6">
        <PermissionDeniedState
          title="Insufficient Permissions"
          message={`Your current role does not include "${permission}" access.`}
        />
      </div>
    );
  }

  return children;
}
