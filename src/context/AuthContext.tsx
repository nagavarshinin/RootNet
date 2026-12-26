import React, { useCallback, useEffect, useState } from 'react';
import { api, getStoredToken, setStoredToken } from '../services/api';
import type { AuthUser, UserRole } from '../types/domain';
import { AuthContext } from './useAuth';

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;

    api
      .me()
      .then((res) => setUser(res.user))
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      });
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api.login(email, password);
    setStoredToken(res.token);
    setUser(res.user);
    setIsAuthModalOpen(false);
  }, []);

  const register = useCallback(
    async (payload: { email: string; password: string; name: string; role: UserRole }) => {
      const res = await api.register(payload);
      setStoredToken(res.token);
      setUser(res.user);
      setIsAuthModalOpen(false);
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      // Ignore logout network error
    }
    setStoredToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthModalOpen,
        openAuthModal: () => setIsAuthModalOpen(true),
        closeAuthModal: () => setIsAuthModalOpen(false),
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
