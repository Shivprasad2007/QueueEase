import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, clearSession, getAccessToken, hasSessionHint, refreshSession, setSession, subscribeSession } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => getAccessToken());
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(
    () =>
      subscribeSession((session) => {
        setToken(session.token || null);
        setUser(session.user || null);
      }),
    [],
  );

  // A page reload has no in-memory access token. The HttpOnly refresh cookie is
  // the only persisted credential, so restore the session silently.
  useEffect(() => {
    let active = true;

    // No session hint => no refresh cookie to rotate (logged-out visit).
    // Skip the speculative refresh entirely; settled logged-out state.
    if (!hasSessionHint()) {
      setLoading(false);
      return () => {
        active = false;
      };
    }

    refreshSession()
      .then(({ token: nextToken, user: nextUser }) => {
        if (!active) return;
        setToken(nextToken);
        setUser(nextUser);
      })
      .catch(() => {
        if (!active) return;
        setToken(null);
        setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const logout = useCallback(async () => {
    const request = api.post('/auth/logout').catch(() => undefined);
    // Bumping the session epoch here supersedes any in-flight refresh, so a
    // late refresh response cannot resurrect the session after sign-out.
    clearSession();
    await request;
  }, []);

  useEffect(() => {
    function handleUnauthorized() {
      // The interceptor already cleared the in-memory token; this makes sure the
      // context and any realtime connection follow immediately.
      clearSession();
    }
    window.addEventListener('queueease:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('queueease:unauthorized', handleUnauthorized);
  }, []);

  const login = useCallback(async (credentials) => {
    const response = await api.post('/auth/login', credentials);
    const { token: nextToken, user: nextUser } = response.data.data;
    setSession({ token: nextToken, user: nextUser });
    return nextUser;
  }, []);

  const register = useCallback(async (payload) => {
    const response = await api.post('/auth/register', payload);
    const { token: nextToken, user: nextUser } = response.data.data;
    setSession({ token: nextToken, user: nextUser });
    return nextUser;
  }, []);

  const updateProfile = useCallback(async (payload) => {
    const response = await api.patch('/auth/profile', payload);
    const nextUser = response.data.data.user;
    setSession({ token: getAccessToken(), user: nextUser });
    return nextUser;
  }, []);

  const changePassword = useCallback(async (payload) => {
    const response = await api.patch('/auth/password', payload);
    return response.data;
  }, []);

  const refreshUser = useCallback(async () => {
    const response = await api.get('/auth/me');
    const nextUser = response.data.data.user;
    setSession({ token: getAccessToken(), user: nextUser });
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
