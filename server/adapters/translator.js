/**
 * Sarvam Mayura translation for the 9 regional languages Kavach speaks besides Hindi and English
 * (bn, ta, te, kn, ml, mr, gu, pa, od).
 *
 *  - Input: the senior's words → English, so the rule engine can analyse them.
 *  - Output: Kavach's replies → the senior's language, in native script for the Bulbul voice.
 *
 * Kavach's replies are mostly fixed sentences, so translations are cached in memory.
 * Every method resolves to { ok, text } or { ok: false, reason } and never throws.
 */
const MAYURA_LANGUAGES = new Set(['bn-IN', 'gu-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'od-IN', 'pa-IN', 'ta-IN', 'te-IN', 'hi-IN', 'en-IN']);
export const REGIONAL_LANGUAGES = new Set(['bn-IN', 'ta-IN', 'te-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'gu-IN', 'pa-IN', 'od-IN']);
const MAX_INPUT = 1000; // mayura:v1 limit
const CACHE_LIMIT = 2000;

export const isRegional = (lang) => REGIONAL_LANGUAGES.has(lang === 'or-IN' ? 'od-IN' : lang);
const toMayura = (lang) => (lang === 'or-IN' ? 'od-IN' : lang);

/**
 * @param {{ apiKey: string, baseUrl: string, timeoutMs?: number, fetchImpl?: typeof fetch }} cfg
 */
export function createTranslator({ apiKey, baseUrl, timeoutMs = 6000, fetchImpl = globalThis.fetch }) {
  const cache = new Map();
  const remember = (key, value) => {
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
    cache.set(key, value);
  };

  async function translate(text, { from = 'auto', to, mode = 'modern-colloquial' }) {
    const input = String(text ?? '').trim();
    if (!input) return { ok: true, text: '' };
    if (!apiKey) return { ok: false, reason: 'not configured' };
    const target = toMayura(to);
    if (!MAYURA_LANGUAGES.has(target)) return { ok: false, reason: `unsupported language ${to}` };
    const key = `${from}|${target}|${mode}|${input}`;
    if (cache.has(key)) return { ok: true, text: cache.get(key), cached: true };

    const pieces = splitForLimit(input);
    const out = [];
    for (const piece of pieces) {
      let response;
      try {
        response = await fetchImpl(`${baseUrl}/translate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-subscription-key': apiKey },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            input: piece,
            source_language_code: from === 'auto' ? 'auto' : toMayura(from),
            target_language_code: target,
            model: 'mayura:v1',
            mode,
            speaker_gender: 'Female', // matches Kavach's female voice, for gendered verb forms
            numerals_format: 'international', // keep ₹18,000 and phone numbers in digits
          }),
        });
      } catch (err) {
        return { ok: false, reason: err?.name === 'TimeoutError' ? 'timed out' : 'could not be reached' };
      }
      if (!response.ok) return { ok: false, reason: `returned HTTP ${response.status}` };
      const body = await response.json().catch(() => null);
      if (typeof body?.translated_text !== 'string') return { ok: false, reason: 'returned no translation' };
      out.push(body.translated_text);
    }
    const result = out.join(' ');
    remember(key, result);
    return { ok: true, text: result };
  }

  return {
    translate,
    /** Translates a list, preserving order; failed items fall back to the original text. */
    async translateAll(texts, opts) {
      const results = await Promise.all(texts.map((t) => translate(t, opts)));
      return { ok: results.every((r) => r.ok), texts: results.map((r, i) => (r.ok ? r.text : texts[i])) };
    },
  };
}

/** Splits on sentence ends so each request stays under Mayura's 1,000-character limit. */
function splitForLimit(text) {
  if (text.length <= MAX_INPUT) return [text];
  const sentences = text.match(/[^.!?।]+[.!?।]*/g) ?? [text];
  const pieces = [];
  let current = '';
  for (const s of sentences) {
    if ((current + s).length > MAX_INPUT && current) {
      pieces.push(current.trim());
      current = s;
    } else current += s;
  }
  if (current.trim()) pieces.push(current.trim().slice(0, MAX_INPUT));
  return pieces;
}
