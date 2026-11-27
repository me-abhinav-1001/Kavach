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
  state: () => request('/api/state'),
  saveFamilyContact: (contact) => request('/api/family-contact', { method: 'PUT', body: contact }),
  analyze: (payload) => request('/api/analyze', { method: 'POST', body: payload, timeoutMs: 20000 }),
  tts: (text, language) => request('/api/tts', { method: 'POST', body: { text, language }, timeoutMs: 12000 }),
  stt: (blob, language) => {
    const form = new FormData();
    form.append('audio', blob, blob.type.includes('wav') ? 'speech.wav' : 'speech.webm');
    form.append('language', language);
    return request('/api/stt', { method: 'POST', body: form, timeoutMs: 15000 });
  },
};
