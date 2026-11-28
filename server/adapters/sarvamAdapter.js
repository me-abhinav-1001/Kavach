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
import { speakable } from './pronunciation.js';
import { PLAYBOOK_IDS } from '../engine/scamPlaybooks.js';

const AUTH_COOLDOWN_MS = 10 * 60 * 1000;
const SHORT_COOLDOWN_MS = 60 * 1000;
const FAILURES_BEFORE_OPEN = 2;
const TTS_MAX_CHARS = 2500; // Bulbul v3 REST limit
// Bulbul v3's natural pace is already calm. Slower than 1.0 stretches every pause between
// phrases to 0.5–0.8 s, which sounds choppy rather than gentle.
const TTS_PACE = 1.0;
const TTS_CACHE_LIMIT = 300;
const TTS_STREAM_MAX_CHARS = 3500; // Bulbul HTTP-stream limit

/** Bulbul v3 supports 11 languages; Odia is "od-IN" on the TTS API. */
const TTS_LANGUAGE = {
  'hi-IN': 'hi-IN', 'en-IN': 'en-IN', 'bn-IN': 'bn-IN', 'ta-IN': 'ta-IN', 'te-IN': 'te-IN', 'kn-IN': 'kn-IN',
  'ml-IN': 'ml-IN', 'mr-IN': 'mr-IN', 'gu-IN': 'gu-IN', 'pa-IN': 'pa-IN', 'od-IN': 'od-IN', 'or-IN': 'od-IN',
};
// Voice per language. Hindi uses Bulbul v4 Flash's "sanchita_hi_assistant": picked by ear for
// natural question intonation (v3 voices made questions sound like statements), and it reads
// Devanagari loanwords like "कॉल" well. The other languages keep Sarvam's recommended v3 voices.
const TTS_VOICES = {
  'hi-IN': { model: 'bulbul:v4-flash', speaker: 'sanchita_hi_assistant' },
  'en-IN': 'ishita', 'bn-IN': 'roopa', 'ta-IN': 'ishita', 'te-IN': 'neha', 'kn-IN': 'neha',
  'ml-IN': 'pooja', 'mr-IN': 'priya', 'gu-IN': 'priya', 'pa-IN': 'roopa', 'od-IN': 'ritu',
};
/** { model, speaker } for a language. SARVAM_TTS_SPEAKER (with SARVAM_TTS_MODEL) overrides every language. */
export function voiceFor(languageCode, cfg = {}) {
  if (cfg.ttsSpeaker) return { model: cfg.ttsModel || 'bulbul:v3', speaker: cfg.ttsSpeaker };
  const v = TTS_VOICES[languageCode] ?? TTS_VOICES['hi-IN'];
  return typeof v === 'string' ? { model: cfg.ttsModel || 'bulbul:v3', speaker: v } : v;
}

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
export { speakable };

export function createSarvamAdapter(cfg, { fetchImpl = globalThis.fetch, now = () => Date.now(), logger = console } = {}) {
  const configured = Boolean(cfg?.apiKey);
  const breaker = { failures: 0, openUntil: 0, reason: null };
  const ttsCache = new Map();
  const mp3Cache = new Map();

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

    /**
     * Streaming Bulbul v3: resolves as soon as Sarvam starts sending MP3 bytes, so playback can
     * begin while the rest of the sentence is still being generated. Finished clips are cached.
     * @returns {Promise<{ok:true, cached:Buffer}|{ok:true, body:ReadableStream, remember:(buf:Buffer)=>void}|{ok:false, reason}>}
     */
    async synthesizeStream(rawText, language = 'hi-IN') {
      const text = speakable(rawText);
      const languageCode = TTS_LANGUAGE[language] ?? 'hi-IN';
      const { model, speaker } = voiceFor(languageCode, cfg);
      const cacheKey = `mp3|${languageCode}|${model}|${speaker}|${text}`;
      if (mp3Cache.has(cacheKey)) return { ok: true, cached: mp3Cache.get(cacheKey) };
      if (!status().available) return { ok: false, reason: status().reason ?? 'is unavailable' };
      let response;
      try {
        response = await fetchImpl(`${cfg.baseUrl}/text-to-speech/stream`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-subscription-key': cfg.apiKey },
          signal: AbortSignal.timeout(cfg.timeoutMs),
          body: JSON.stringify({
            text: text.slice(0, TTS_STREAM_MAX_CHARS),
            language_code: languageCode,
            model,
            speaker,
            pace: TTS_PACE,
            enable_preprocessing: true,
            output_audio_codec: 'mp3',
            output_audio_bitrate: '64k',
            speech_sample_rate: 24000,
          }),
        });
      } catch (err) {
        return recordFailure(err?.name === 'TimeoutError' ? `timed out after ${cfg.timeoutMs / 1000}s` : 'could not be reached');
      }
      if (!response.ok || !response.body) {
        const cooldown = response.status === 401 || response.status === 403 ? AUTH_COOLDOWN_MS : response.status === 429 ? SHORT_COOLDOWN_MS : undefined;
        return recordFailure(reasonFor(response.status), cooldown);
      }
      recordSuccess(null);
      return {
        ok: true,
        body: response.body,
        remember: (buf) => {
          if (mp3Cache.size >= TTS_CACHE_LIMIT) mp3Cache.delete(mp3Cache.keys().next().value);
          mp3Cache.set(cacheKey, buf);
        },
      };
    },

    /** Sarvam Bulbul v3 Text-to-Speech → base64 WAV. Text should be in native script (Devanagari for Hindi). */
    async synthesize(rawText, language = 'hi-IN') {
      const text = speakable(rawText);
      const languageCode = TTS_LANGUAGE[language] ?? 'hi-IN';
      const { model, speaker } = voiceFor(languageCode, cfg);
      const cacheKey = `${languageCode}|${model}|${speaker}|${text}`;
      // Kavach's warnings are mostly fixed sentences: replay them instantly from memory.
      if (ttsCache.has(cacheKey)) return { ok: true, data: { ...ttsCache.get(cacheKey), cached: true } };
      const res = await call('/text-to-speech', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: text.slice(0, TTS_MAX_CHARS),
          language_code: languageCode,
          model,
          speaker,
          pace: TTS_PACE,
          enable_preprocessing: true, // reads ₹, numbers and dates naturally
          speech_sample_rate: 22050,
        }),
      });
      if (!res.ok) return res;
      const audio = res.data?.audios?.[0];
      if (typeof audio !== 'string' || !audio) return recordFailure('returned no audio');
      const result = { audioBase64: audio, mimeType: 'audio/wav' };
      if (ttsCache.size >= TTS_CACHE_LIMIT) ttsCache.delete(ttsCache.keys().next().value);
      ttsCache.set(cacheKey, result);
      return recordSuccess(result);
    },
  };
}
