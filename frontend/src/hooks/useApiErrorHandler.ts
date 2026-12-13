import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { getErrorMessage } from '../utils/errors';

/**
 * Normalizes API errors for protected pages, clearing the session and redirecting
 * to `/login` whenever the backend responds with 401 Unauthorized.
 */
export function useApiErrorHandler() {
  const navigate = useNavigate();
  const { logout } = useAuth();

  const handleApiError = useCallback(
    (error: unknown, fallbackMessage: string): string | null => {
      if (error instanceof ApiError && error.status === 401) {
        logout();
        navigate('/login', { replace: true });
        return null;
      }
      return getErrorMessage(error, fallbackMessage);
    },
    [logout, navigate],
  );

  return { handleApiError };
}
