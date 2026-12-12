/** Thin fetch wrapper for the Kavach API (same origin in production, proxied in dev). */

/**
 * This browser's private space on the server: a random key made on first visit and kept in
 * localStorage. No login — contacts and cases stay with this browser, and other visitors of a
 * shared link never see them. (Private window / cleared data → a fresh, empty space.)
 */
let memoryKey = null;
export function deviceKey() {
  try {
    let key = localStorage.getItem('kavach.device');
    if (!key || !/^[A-Za-z0-9-]{16,64}$/.test(key)) {
      key = crypto.randomUUID();
      localStorage.setItem('kavach.device', key);
    }
    return key;
  } catch {
    memoryKey ??= globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-tab`;
    return memoryKey;
  }
}

/** Optional sign-in: the token (and who is signed in), kept on this device. */
const AUTH_KEY = 'kavach.auth';
const authListeners = new Set();
export function getAuth() {
  try {
    return JSON.parse(localStorage.getItem(AUTH_KEY) ?? 'null');
  } catch {
    return null;
  }
}
export function setAuth(value) {
  try {
    if (value) localStorage.setItem(AUTH_KEY, JSON.stringify(value));
    else localStorage.removeItem(AUTH_KEY);
  } catch {
    /* private mode */
  }
  authListeners.forEach((fn) => fn(value));
}
export const onAuthChange = (fn) => {
  authListeners.add(fn);
  return () => authListeners.delete(fn);
};

async function request(path, { method = 'GET', body, timeoutMs = 15000 } = {}) {
  const init = { method, headers: { 'X-Kavach-Device': deviceKey() }, signal: AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined };
  const token = getAuth()?.token;
  if (token) init.headers.Authorization = `Bearer ${token}`;
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const res = await fetch(path, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    if (res.status === 401 && token) setAuth(null); // signed out elsewhere / expired
    throw err;
  }
  return data;
}

export const api = {
  health: () => request('/api/health', { timeoutMs: 5000 }),
  relocalize: (sessionId, displayLanguage) => request('/api/relocalize', { method: 'POST', body: { sessionId, displayLanguage } }),
  state: (display) => request(`/api/state${display ? `?display=${encodeURIComponent(display)}` : ''}`),
  saveProfile: (profile) => request('/api/profile', { method: 'PUT', body: profile }),
  addContact: (contact) => request('/api/contacts', { method: 'POST', body: contact }),
  updateContact: (id, contact) => request(`/api/contacts/${encodeURIComponent(id)}`, { method: 'PUT', body: contact }),
  deleteContact: (id) => request(`/api/contacts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  loadDemoData: () => request('/api/demo-data', { method: 'POST' }),
  reset: () => request('/api/reset', { method: 'POST' }),
  analyze: (payload) => request('/api/analyze', { method: 'POST', body: payload, timeoutMs: 25000 }),
  authStart: (phone) => request('/api/auth/start', { method: 'POST', body: { phone } }),
  authVerify: (phone, code, name) => request('/api/auth/verify', { method: 'POST', body: { phone, code, name } }),
  authMe: () => request('/api/auth/me'),
  logout: () => request('/api/auth/logout', { method: 'POST', body: {} }),
  familyInvite: () => request('/api/family/invite', { method: 'POST', body: {} }),
  familyAccept: (code) => request('/api/family/accept', { method: 'POST', body: { code } }),
  familyDashboard: () => request('/api/family/dashboard'),
  familyUnlink: (userId) => request(`/api/family/link/${encodeURIComponent(userId)}`, { method: 'DELETE' }),
  readScreenshot: (form) => request('/api/read-screenshot', { method: 'POST', body: form, timeoutMs: 30000 }),
  guard: (payload) => request('/api/guard', { method: 'POST', body: payload, timeoutMs: 8000 }),
  recovery: (payload) => request('/api/recovery', { method: 'POST', body: payload }),
  tts: (text, language) => request('/api/tts', { method: 'POST', body: { text, language }, timeoutMs: 12000 }),
};
