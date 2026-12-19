import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1',
  headers: { 'Content-Type': 'application/json' },
});

// مسارات المصادقة: الـ 401 فيها يعني بيانات خاطئة وليس انتهاء جلسة
const AUTH_PATHS = ['/auth/login', '/auth/google', '/auth/register', '/auth/change-password', '/auth/delete-account', '/auth/change-email', '/auth/reset-password', '/auth/forgot-password'];

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token && config.headers) config.headers.Authorization = `Bearer ${token}`;
  // مع FormData يجب أن يضبط المتصفح الـ boundary بنفسه
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    config.headers.delete('Content-Type');
  }
  return config;
});

api.interceptors.response.use(
  (response) => {
    if (response.data?.success === true) {
      const envelope = response.data;
      response.data = envelope.data;
      (response as typeof response & { meta?: unknown }).meta = envelope.meta;
    }
    return response;
  },
  (error) => {
    if (error.response?.data?.success === false) {
      error.response.data = error.response.data.error;
    }
    const url: string = error.config?.url || '';
    const code = error.response?.data?.code;
    const isAuthAttempt = AUTH_PATHS.some((path) => url.includes(path));
    const sessionDead = error.response?.status === 401 && (code === 'SESSION_EXPIRED' || code === 'UNAUTHORIZED');
    const suspended = error.response?.status === 403 && /تعليق/.test(String(error.response?.data?.message || ''));
    if (suspended && !isAuthAttempt && localStorage.getItem('token')) {
      localStorage.removeItem('token');
      sessionStorage.setItem('auth_notice', error.response.data.message);
      window.location.assign('/login');
    } else if (sessionDead && !isAuthAttempt && localStorage.getItem('token')) {
      localStorage.removeItem('token');
      sessionStorage.setItem('auth_notice', 'انتهت جلستك، سجّل الدخول من جديد');
      window.location.assign('/login');
    }
    return Promise.reject(error);
  }
);

export default api;
