import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, TOKEN_KEY, USER_KEY } from '../lib/api.js';

const AuthContext = createContext(null);

function readStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState(() => (localStorage.getItem(TOKEN_KEY) ? readStoredUser() : null));
  const [loading, setLoading] = useState(Boolean(localStorage.getItem(TOKEN_KEY)));

  const persistSession = useCallback((nextToken, nextUser) => {
    localStorage.setItem(TOKEN_KEY, nextToken);
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    let active = true;
    const storedToken = localStorage.getItem(TOKEN_KEY);
    if (!storedToken) {
      setLoading(false);
      return undefined;
    }

    api
      .get('/auth/me')
      .then((response) => {
        if (!active) return;
        const nextUser = response.data.data.user;
        setUser(nextUser);
        localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
      })
      .catch(() => {
        if (active) logout();
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [logout]);

  useEffect(() => {
    function handleUnauthorized() {
      logout();
    }
    window.addEventListener('queueease:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('queueease:unauthorized', handleUnauthorized);
  }, [logout]);

  const login = useCallback(
    async (credentials) => {
      const response = await api.post('/auth/login', credentials);
      const { token: nextToken, user: nextUser } = response.data.data;
      persistSession(nextToken, nextUser);
      return nextUser;
    },
    [persistSession],
  );

  const register = useCallback(
    async (payload) => {
      const response = await api.post('/auth/register', payload);
      const { token: nextToken, user: nextUser } = response.data.data;
      persistSession(nextToken, nextUser);
      return nextUser;
    },
    [persistSession],
  );

  const updateProfile = useCallback(async (payload) => {
    const response = await api.patch('/auth/profile', payload);
    const nextUser = response.data.data.user;
    setUser(nextUser);
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    return nextUser;
  }, []);

  const changePassword = useCallback(async (payload) => {
    const response = await api.patch('/auth/password', payload);
    return response.data;
  }, []);

  const refreshUser = useCallback(async () => {
    const response = await api.get('/auth/me');
    const nextUser = response.data.data.user;
    setUser(nextUser);
    localStorage.setItem(USER_KEY, JSON.stringify(nextUser));
    return nextUser;
  }, []);

  const value = useMemo(
    () => ({
      token,
      user,
      loading,
      isAuthenticated: Boolean(token && user),
      login,
      register,
      logout,
      updateProfile,
      changePassword,
      refreshUser,
    }),
    [token, user, loading, login, register, logout, updateProfile, changePassword, refreshUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
