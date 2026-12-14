const BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const TOKEN_KEY = 'layerixgis.token';

let token = null;
let onUnauthorized = null;

export const getStoredToken = () => {
  try {
    token = localStorage.getItem(TOKEN_KEY);
  } catch {
    token = null;
  }
  return token;
};

export const setToken = (t) => {
  token = t;
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable (private mode) - token lives in memory only */
  }
};

export const setUnauthorizedHandler = (fn) => {
  onUnauthorized = fn;
};

export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

async function request(path, { method = 'GET', body, signal } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let res;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError('Cannot reach the server. Check your connection.', 0);
  }
  if (res.status === 204) return null;

  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON error page (e.g. platform 5xx) */
  }
  if (!res.ok) {
    if (res.status === 401 && token && onUnauthorized) onUnauthorized();
    const message = data?.error?.message || (res.status === 413 ? 'Upload too large' : `Request failed (${res.status})`);
    throw new ApiError(message, res.status, data?.error?.details);
  }
  return data;
}

const MAX_BATCH_FEATURES = 1000;
const MAX_BATCH_CHARS = 2_500_000; // stay well below the 4.5 MB serverless request limit

export const api = {
  health: () => request('/health'),
  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password } }),
  register: (name, email, password) => request('/auth/register', { method: 'POST', body: { name, email, password } }),
  me: () => request('/auth/me'),

  listLayers: () => request('/layers'),
  createLayer: (body) => request('/layers', { method: 'POST', body }),
  patchLayer: (id, body) => request(`/layers/${id}`, { method: 'PATCH', body }),
  deleteLayer: (id) => request(`/layers/${id}`, { method: 'DELETE' }),

  async fetchFeatures(layerId, onProgress) {
    const all = [];
    let after = null;
    do {
      const r = await request(`/layers/${layerId}/features?limit=2000${after ? `&after=${after}` : ''}`);
      all.push(...r.features);
      after = r.next;
      onProgress?.(all.length);
    } while (after);
    return all;
  },

  addFeatures: (layerId, features) => request(`/layers/${layerId}/features`, { method: 'POST', body: { features } }),

  /** Upload in size-limited batches. Resolves with the saved features (server ids). */
  async uploadFeatures(layerId, features, onProgress) {
    const saved = [];
    let batch = [];
    let chars = 0;
    const flush = async () => {
      if (!batch.length) return;
      const res = await this.addFeatures(layerId, batch);
      saved.push(...res.features);
      onProgress?.(saved.length, features.length);
      batch = [];
      chars = 0;
    };
    for (const f of features) {
      const size = JSON.stringify(f).length;
      if (batch.length >= MAX_BATCH_FEATURES || (batch.length && chars + size > MAX_BATCH_CHARS)) await flush();
      batch.push(f);
      chars += size;
    }
    await flush();
    return saved;
  },

  updateFeature: (id, body) => request(`/features/${id}`, { method: 'PUT', body }),
  deleteFeature: (id) => request(`/features/${id}`, { method: 'DELETE' }),
};
