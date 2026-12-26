import axios from 'axios';
import { isPreview, previewAdapter } from './preview';
import { shouldRedirectToLogin } from './authRedirect';

// The backend base URL. In local development this points at the machine
// running Node/Express (Section 37 of the spec — NOT localhost from a phone,
// but the browser running this dashboard is on the same PC as the backend,
// so localhost is correct here).
const BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const client = axios.create({ baseURL: BASE_URL });

// ?preview=1 serves built-in sample data instead of calling the API (see preview.js).
if (isPreview()) client.defaults.adapter = previewAdapter;

client.interceptors.request.use((config) => {
  const token = localStorage.getItem('admin_token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

client.interceptors.response.use(
  (res) => res,
  (err) => {
    if (shouldRedirectToLogin(err, window.location.pathname)) {
      localStorage.removeItem('admin_token');
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

export default client;
