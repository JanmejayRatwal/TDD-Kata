import { useEffect, type ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { clearStoredToken } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { isValidJwtToken } from '../auth/token';

/**
 * Guards protected routes, clearing invalid/expired tokens and redirecting to /login.
 */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { token, isAuthenticated, logout } = useAuth();
  const valid = isAuthenticated && isValidJwtToken(token);

  useEffect(() => {
    if (!valid && token !== null) {
      logout();
    } else if (!valid) {
      clearStoredToken();
    }
  }, [valid, token, logout]);

  if (!valid) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}
