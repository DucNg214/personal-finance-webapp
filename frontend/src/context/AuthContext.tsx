import {
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { setAccessToken } from '../api/axiosClient';
import { authApi } from '../api/services';
import type { User } from '../types';
import { AuthContext } from './authContextStore';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadUser = useCallback(async () => {
    try {
      const me = await authApi.getMe();
      setUser(me);
    } catch {
      setAccessToken(null);
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    authApi
      .getMe()
      .then((me) => {
        if (active) setUser(me);
      })
      .catch(() => {
        if (active) {
          setAccessToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    const handleExpired = () => {
      setAccessToken(null);
      setUser(null);
    };

    window.addEventListener('pfm:auth-expired', handleExpired);
    return () => {
      active = false;
      window.removeEventListener('pfm:auth-expired', handleExpired);
    };
  }, []);

  const login = async (email: string, password: string) => {
    const res = await authApi.login({ email, password });
    setAccessToken(res.accessToken);
    setUser(res.user);
  };

  const register = async (
    email: string,
    password: string,
    fullName: string,
  ) => {
    await authApi.register({ email, password, fullName });
    await login(email, password);
  };

  const logout = async () => {
    try {
      await authApi.logout();
    } catch {
      // Ignore logout network errors
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        refreshUser: loadUser,
        user,
        isLoading,
        isAuthenticated: Boolean(user),
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
