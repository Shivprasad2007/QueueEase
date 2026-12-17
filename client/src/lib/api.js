import axios from 'axios';

export const API_URL = import.meta.env.VITE_API_URL || '/api';

// The access token lives only in memory. The refresh token is an HttpOnly
// cookie managed by the server, so it is never readable from JavaScript.
let accessToken = null;
let refreshPromise = null;
// Incremented on every clearSession() (logout / session cleared). A refresh
// that started in an earlier epoch must not resurrect the session when it
// resolves late (logout-during-refresh race).
let sessionEpoch = 0;
const sessionListeners = new Set();
const SESSION_HINT_COOKIE_NAME = 'qe_session_hint';
const REFRESH_LOCK_NAME = 'qe-refresh';

/**
 * Presence-only session hint set by the server next to the HttpOnly refresh
 * cookie. Absent hint => no session to restore, so bootstrap skips the
 * speculative refresh call entirely (client/src/context/AuthContext.jsx).
 */
export function hasSessionHint() {
  if (typeof document === 'undefined') return false;
  return document.cookie
    .split(';')
    .some((entry) => entry.trim().startsWith(`${SESSION_HINT_COOKIE_NAME}=`));
}

function notify(session) {
  for (const listener of sessionListeners) listener(session);
}

export function getAccessToken() {
  return accessToken;
}

export function subscribeSession(listener) {
  sessionListeners.add(listener);
  return () => sessionListeners.delete(listener);
}

export function setSession(session) {
  accessToken = session?.token || null;
  notify({ token: accessToken, user: session?.user || null });
}

export function clearSession() {
  sessionEpoch += 1;
  // Drop the shared in-flight refresh so a later refreshSession() starts
  // fresh in the new epoch; holders of the old promise are rejected by the
  // epoch guard in requestRefresh() instead of applying stale state.
  refreshPromise = null;
  accessToken = null;
  notify({ token: null, user: null });
}

export const api = axios.create({
  baseURL: API_URL,
  timeout: 20000,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

function staleRefreshError() {
  const error = new Error('Session refresh superseded by a session change.');
  error.code = 'SESSION_SUPERSEDED';
  return error;
}

async function requestRefresh(epochAtStart) {
  if (epochAtStart !== sessionEpoch) throw staleRefreshError();
  const response = await axios.post(`${API_URL}/auth/refresh`, null, {
    withCredentials: true,
    timeout: 20000,
  });
  // Logout (or another clear) while the request was in flight: do not apply
  // the rotated session the server just issued.
  if (epochAtStart !== sessionEpoch) throw staleRefreshError();
  const { token, user } = response.data.data;
  setSession({ token, user });
  return { token, user };
}

/**
 * Refreshes the access token once, even if several requests fail at the same
 * time. Callers in this tab share the same in-flight promise.
 *
 * Cross-tab: where Web Locks is available, the actual POST is serialized
 * across tabs of this origin so two tabs cannot present the same refresh
 * cookie concurrently (which the server would treat as token reuse and
 * revoke the whole family). Tabs queue on the lock and then rotate
 * sequentially with the latest cookie. Where Web Locks is unavailable we
 * fall back to the previous per-tab single-flight behaviour.
 */
export function refreshSession() {
  if (!refreshPromise) {
    const epochAtStart = sessionEpoch;
    const run = async () => {
      if (typeof navigator !== 'undefined' && navigator.locks?.request) {
        return navigator.locks.request(REFRESH_LOCK_NAME, () =>
          requestRefresh(epochAtStart),
        );
      }
      return requestRefresh(epochAtStart);
    };
    const promise = run().finally(() => {
      if (refreshPromise === promise) refreshPromise = null;
    });
    refreshPromise = promise;
  }
  return refreshPromise;
}

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config || {};
    const status = error.response?.status;
    const url = original.url || '';
    const isAuthRequest = /\/auth\/(login|register|refresh|logout)/.test(url);

    if (status === 401 && !original._sessionRetry && !isAuthRequest) {
      original._sessionRetry = true;
      try {
        const { token } = await refreshSession();
        original.headers = original.headers || {};
        original.headers.Authorization = `Bearer ${token}`;
        return api(original);
      } catch {
        // Fall through and clear the local session below.
      }
    }

    if (status === 401 && !isAuthRequest) {
      clearSession();
      window.dispatchEvent(new CustomEvent('queueease:unauthorized'));
    }

    return Promise.reject(error);
  },
);

export function getErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  const payload = error?.response?.data?.error;
  if (!payload) {
    if (error?.code === 'ECONNABORTED') return 'The request timed out. Please try again.';
    if (!error?.response) return 'Cannot reach the server. Check your connection and try again.';
    return fallback;
  }
  const issue = payload.details?.issues?.[0]?.message;
  return issue || payload.message || fallback;
}

export function getFieldErrors(error) {
  const issues = error?.response?.data?.error?.details?.issues;
  if (!Array.isArray(issues)) return {};
  return issues.reduce((accumulator, issue) => {
    if (issue.field && !accumulator[issue.field]) accumulator[issue.field] = issue.message;
    return accumulator;
  }, {});
}

export async function downloadFile(path, params) {
  const response = await api.get(path, { params, responseType: 'blob' });
  const disposition = response.headers['content-disposition'] || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1] || 'queueease-report.csv';
  const url = window.URL.createObjectURL(response.data);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.URL.revokeObjectURL(url);
  return filename;
}
