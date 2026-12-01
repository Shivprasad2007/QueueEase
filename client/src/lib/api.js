import axios from 'axios';

export const API_URL = import.meta.env.VITE_API_URL || '/api';
export const TOKEN_KEY = 'queueease_token';
export const USER_KEY = 'queueease_user';

export const api = axios.create({
  baseURL: API_URL,
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = error.config?.url || '';
    if (status === 401 && !url.includes('/auth/login') && !url.includes('/auth/register')) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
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
