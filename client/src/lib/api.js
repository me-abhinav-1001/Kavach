/** Thin fetch wrapper for the Kavach API (same origin in production, proxied in dev). */
async function request(path, { method = 'GET', body, timeoutMs = 15000 } = {}) {
  const init = { method, signal: AbortSignal.timeout ? AbortSignal.timeout(timeoutMs) : undefined };
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) {
    init.headers = { 'Content-Type': 'application/json' };
    init.body = JSON.stringify(body);
  }
  const res = await fetch(path, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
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
  tts: (text, language) => request('/api/tts', { method: 'POST', body: { text, language }, timeoutMs: 12000 }),
};
