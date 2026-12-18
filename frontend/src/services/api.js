import axios from 'axios';

// Resolve API base URL.
// In production we prefer same-origin "/api" so Vercel can proxy to Render.
// That avoids login failures when the browser/ISP cannot resolve onrender.com.
export const resolveApiBase = () => {
  const configured = import.meta.env.VITE_API_URL;

  if (import.meta.env.PROD) {
    if (
      !configured ||
      configured === 'same-origin' ||
      String(configured).includes('onrender.com')
    ) {
      return '/api';
    }
    return `${String(configured).replace(/\/api\/?$/, '')}/api`;
  }

  const raw = configured || 'http://localhost:5000';
  return `${String(raw).replace(/\/api\/?$/, '')}/api`;
};

export const API_BASE = resolveApiBase();

const api = axios.create({
  baseURL: API_BASE,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
});

// Request interceptor
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor
api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    const requestUrl = error.config?.url || '';
    const isLoginAttempt =
      requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');

    // Don't clear session / hard-redirect on a failed login attempt
    if (error.response?.status === 401 && !isLoginAttempt) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (!window.location.pathname.includes('/login')) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
