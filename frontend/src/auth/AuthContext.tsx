import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { clearStoredToken, setStoredToken } from '../api/client';
import { getValidStoredToken, isValidJwtToken } from './token';

export interface AuthContextValue {
  token: string | null;
  isAuthenticated: boolean;
  login: (token: string) => void;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => getValidStoredToken());

  const login = useCallback((newToken: string) => {
    setStoredToken(newToken);
    setToken(newToken);
  }, []);

  const logout = useCallback(() => {
    clearStoredToken();
    setToken(null);
  }, []);

  const isAuthenticated = isValidJwtToken(token);

  const value = useMemo(
    () => ({
      token: isAuthenticated ? token : null,
      isAuthenticated,
      login,
      logout,
    }),
    [token, isAuthenticated, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return context;
}
