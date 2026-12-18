import axios from 'axios';

// Accept either "http://host:5000" or "http://host:5000/api" without doubling /api
const rawApiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const API_URL = String(rawApiUrl).replace(/\/api\/?$/, '');

const api = axios.create({
  baseURL: `${API_URL}/api`,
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