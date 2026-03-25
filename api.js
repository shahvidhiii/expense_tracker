// ============================================
// api.js — Frontend API Service Layer
// ============================================

// Auto-detect: use localhost in dev, relative path in production
const API_BASE = window.location.hostname === 'localhost' 
  ? 'http://localhost:5000/api' 
  : '/api';

// --- Token Management ---
const Auth = {
  getToken: () => localStorage.getItem('sc_token'),
  setToken: (token) => localStorage.setItem('sc_token', token),
  setUser: (user) => localStorage.setItem('sc_user', JSON.stringify(user)),
  getUser: () => {
    try { return JSON.parse(localStorage.getItem('sc_user')); }
    catch { return null; }
  },
  clear: () => {
    localStorage.removeItem('sc_token');
    localStorage.removeItem('sc_user');
  },
  isLoggedIn: () => !!localStorage.getItem('sc_token'),
};

// --- HTTP Helper ---
async function apiCall(endpoint, options = {}) {
  const token = Auth.getToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  try {
    const res = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers: { ...headers, ...options.headers },
    });

    const data = await res.json();

    // Auto logout on 401
    if (res.status === 401) {
      Auth.clear();
      showAuthScreen();
      throw new Error('Session expired. Please login again.');
    }

    if (!res.ok) {
      throw new Error(data.message || 'API request failed');
    }

    return data;
  } catch (error) {
    if (error.message === 'Failed to fetch') {
      throw new Error('Cannot connect to server. Is the backend running on port 5000?');
    }
    throw error;
  }
}

// --- Auth API ---
const AuthAPI = {
  register: (name, email, password) =>
    apiCall('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    }),

  login: (email, password) =>
    apiCall('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  getProfile: () => apiCall('/auth/me'),

  updateBudget: (monthlyBudget) =>
    apiCall('/auth/budget', {
      method: 'PUT',
      body: JSON.stringify({ monthlyBudget }),
    }),
};

// --- Expense API ---
const ExpenseAPI = {
  add: (expenseData) =>
    apiCall('/expenses', {
      method: 'POST',
      body: JSON.stringify(expenseData),
    }),

  getByDate: (date) => apiCall(`/expenses/${date}`),

  getAll: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return apiCall(`/expenses${query ? '?' + query : ''}`);
  },

  delete: (date) =>
    apiCall(`/expenses/${date}`, { method: 'DELETE' }),

  weeklySummary: () => apiCall('/expenses/summary/week'),

  monthlySummary: (month) => {
    const q = month ? `?month=${month}` : '';
    return apiCall(`/expenses/summary/month${q}`);
  },

  analytics: (from, to) =>
    apiCall(`/expenses/analytics?from=${from}&to=${to}`),
};
