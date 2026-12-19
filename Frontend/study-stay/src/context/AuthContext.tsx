import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { authApi } from '../services/endpoints';
import { connectSocket, disconnectSocket } from '../services/socket';
import type { User } from '../types';

interface AuthState {
  user: User | null;
  loading: boolean;
  token: string | null;
  signIn: (token: string, user?: User) => Promise<void>;
  signOut: () => void;
  refresh: () => Promise<User | null>;
  setUser: (user: User) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('token'));
  const [user, setUserState] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(localStorage.getItem('token')));

  const refresh = useCallback(async () => {
    if (!localStorage.getItem('token')) { setUserState(null); setLoading(false); return null; }
    try {
      const me = await authApi.me();
      setUserState(me);
      return me;
    } catch {
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh, token]);

  useEffect(() => {
    if (token && user) connectSocket(token);
    return () => { if (!token) disconnectSocket(); };
  }, [token, user]);

  const signIn = useCallback(async (nextToken: string, nextUser?: User) => {
    localStorage.setItem('token', nextToken);
    disconnectSocket();
    setToken(nextToken);
    if (nextUser) setUserState(nextUser);
    setLoading(true);
    try {
      setUserState(await authApi.me());
    } finally {
      setLoading(false);
    }
  }, []);

  const signOut = useCallback(() => {
    localStorage.removeItem('token');
    disconnectSocket();
    setToken(null);
    setUserState(null);
  }, []);

  const value = useMemo(() => ({ user, loading, token, signIn, signOut, refresh, setUser: setUserState }), [user, loading, token, signIn, signOut, refresh]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};

export const homePathFor = (role?: string) => (role === 'admin' ? '/admin' : role === 'owner' ? '/owner' : '/student');
