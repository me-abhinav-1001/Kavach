/**
 * Optional Sarvam AI adapter (STT · chat extraction · Bulbul TTS) with a circuit breaker.
 *
 * Contract: every method resolves to { ok: true, data } or { ok: false, reason } and
 * NEVER throws, so callers can always fall back to Local Voice Mode for that request.
 *
 * Breaker policy:
 *  - missing key           → adapter reports unavailable, no network calls at all
 *  - 401 / 403 (bad key)   → open for 10 minutes
 *  - 429 (rate limited)    → open for 60 seconds
 *  - timeout (> 8 s) / 5xx / network error → fall back now; open for 60 s after 2 in a row
 */
import { PLAYBOOK_IDS } from '../engine/scamPlaybooks.js';

const AUTH_COOLDOWN_MS = 10 * 60 * 1000;
const SHORT_COOLDOWN_MS = 60 * 1000;
const FAILURES_BEFORE_OPEN = 2;
const TTS_MAX_CHARS = 1500;

const EXTRACTION_PROMPT = `You extract facts for India's 1930 cyber-fraud helpline from what a frightened senior citizen said (Hindi, Hinglish or English).
Return ONLY one JSON object, no prose, with exactly these keys:
{"flow":"prevention"|"emergency_loss","scamPattern":one of ${JSON.stringify(PLAYBOOK_IDS)} or null,
 "entities":{"amount":number|null,"bank":string|null,"channel":string|null,"suspectContact":string|null,"minutesAgo":number|null,"utr":string|null}}
Rules:
- "emergency_loss" only if money has ALREADY left the account (kat gaye, bhej diya, debited). Otherwise "prevention".
- If the speaker corrects themselves ("18,500 nahi nahi 18,000", "SBI nahi HDFC"), use the FINAL value.
- amount is in rupees as a plain number (e.g. "pachaas hazaar" -> 50000).
- suspectContact is the scammer's 10-digit mobile or UPI ID exactly as spoken. utr is a 12-digit number.
- minutesAgo is how long ago the money left ("10 minute pehle" -> 10, "aadha ghanta" -> 30).
- Use null for anything not clearly stated. Never guess.`;

const reasonFor = (status) => {
  if (status === 401 || status === 403) return 'rejected the API key';
  if (status === 429) return 'is rate-limited';
  if (status >= 500) return 'is temporarily down';
  return `returned HTTP ${status}`;
};

/** Pulls the first JSON object out of a model reply (handles <think> blocks and ``` fences). */
export function parseJsonReply(content) {
  if (typeof content !== 'string') return null;
  const cleaned = content.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
}

/**
 * @param {{ apiKey: string, baseUrl: string, timeoutMs: number, sttModel: string, chatModel: string, ttsModel: string, ttsSpeaker: string }} cfg
 * @param {{ fetchImpl?: typeof fetch, now?: () => number, logger?: Pick<Console, 'warn'> }} [deps]
 */
export function createSarvamAdapter(cfg, { fetchImpl = globalThis.fetch, now = () => Date.now(), logger = console } = {}) {
  const configured = Boolean(cfg?.apiKey);
  const breaker = { failures: 0, openUntil: 0, reason: null };

  const status = () => {
    if (!configured) return { configured: false, available: false, reason: 'not configured' };
    const open = now() < breaker.openUntil;
    return { configured: true, available: !open, reason: open ? breaker.reason : null };
  };

  const recordFailure = (reason, cooldownMs) => {
    breaker.failures += 1;
    breaker.reason = reason;
    if (cooldownMs || breaker.failures >= FAILURES_BEFORE_OPEN) breaker.openUntil = now() + (cooldownMs ?? SHORT_COOLDOWN_MS);
    logger.warn?.(`[sarvam] ${reason} — falling back to Local Voice Mode`);
    return { ok: false, reason };
  };
  const recordSuccess = (data) => {
    breaker.failures = 0;
    breaker.openUntil = 0;
    breaker.reason = null;
    return { ok: true, data };
  };

  /** One guarded HTTP call: timeout, status handling and JSON parsing. */
  async function call(pathname, init) {
    if (!status().available) return { ok: false, reason: status().reason ?? 'is unavailable' };
    let response;
    try {
      response = await fetchImpl(`${cfg.baseUrl}${pathname}`, {
        ...init,
        headers: { 'api-subscription-key': cfg.apiKey, ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(cfg.timeoutMs),
      });
    } catch (err) {
      const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
      return recordFailure(timedOut ? `timed out after ${cfg.timeoutMs / 1000}s` : 'could not be reached');
    }
    if (!response.ok) {
      const cooldown = response.status === 401 || response.status === 403 ? AUTH_COOLDOWN_MS : response.status === 429 ? SHORT_COOLDOWN_MS : undefined;
      return recordFailure(reasonFor(response.status), cooldown);
    }
    try {
      return { ok: true, data: await response.json() };
    } catch {
      return recordFailure('returned an unreadable response');
    }
  }

  return {
    status,

    /** Sarvam chat completion → structured hints (validated later by the local engine). */
    async extract(transcript, language) {
      const res = await call('/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
        body: JSON.stringify({
          model: cfg.chatModel,
          temperature: 0.1,
          max_tokens: 600,
          messages: [
            { role: 'system', content: EXTRACTION_PROMPT },
            { role: 'user', content: `Language hint: ${language}\nSpeech: ${transcript}` },
          ],
        }),
      });
      if (!res.ok) return res;
      const parsed = parseJsonReply(res.data?.choices?.[0]?.message?.content);
      if (!parsed || typeof parsed !== 'object') return recordFailure('returned no usable JSON');
      return recordSuccess(parsed);
    },

    /** Sarvam Speech-to-Text (saarika) for a recorded audio blob. */
    async transcribe(buffer, mimeType = 'audio/webm', language = 'unknown') {
      const form = new FormData();
      const ext = /wav/.test(mimeType) ? 'wav' : /ogg/.test(mimeType) ? 'ogg' : /mp4|m4a|aac/.test(mimeType) ? 'm4a' : 'webm';
      form.append('file', new Blob([buffer], { type: mimeType.split(';')[0] || 'audio/webm' }), `speech.${ext}`);
      form.append('model', cfg.sttModel);
      form.append('language_code', /^[a-z]{2}-IN$/.test(language) ? language : 'unknown');
      const res = await call('/speech-to-text', { method: 'POST', body: form });
      if (!res.ok) return res;
      const transcript = typeof res.data?.transcript === 'string' ? res.data.transcript.trim() : '';
      if (!transcript) return recordFailure('heard no speech');
      return recordSuccess({ transcript, languageCode: res.data.language_code ?? language });
    },

    /** Sarvam Bulbul Text-to-Speech → base64 WAV. */
    async synthesize(text, language = 'hi-IN') {
      const res = await call('/text-to-speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text.slice(0, TTS_MAX_CHARS),
          target_language_code: language,
          speaker: cfg.ttsSpeaker,
          model: cfg.ttsModel,
          pace: 0.92,
          enable_preprocessing: true,
        }),
      });
      if (!res.ok) return res;
      const audio = res.data?.audios?.[0];
      if (typeof audio !== 'string' || !audio) return recordFailure('returned no audio');
      return recordSuccess({ audioBase64: audio, mimeType: 'audio/wav' });
    },
  };
}
