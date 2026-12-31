import { Navigate, useLocation } from 'react-router-dom';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import { LoadingState } from '../ui/States';

export function CustomerProtectedRoute({ children }) {
  const { isAuthenticated, isEmailVerified, loading } = useCustomerAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <LoadingState message="Checking your account session..." />
      </div>
    );
  }

  if (!isAuthenticated || !isEmailVerified) {
    return <Navigate to="/login" state={{ from: location, needsVerification: isAuthenticated && !isEmailVerified }} replace />;
  }

  return children;
}
