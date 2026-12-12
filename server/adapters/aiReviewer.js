/**
 * AI second opinion on scam risk — Claude (Anthropic SDK) or Sarvam-105B.
 *
 * Both providers return the same structured assessment. The merge policy in
 * localAnalyzer.mergeAiAssessment decides what the AI is allowed to change:
 *   - it may RAISE the risk level, only with evidence it quotes from the transcript;
 *   - reaching CRITICAL also requires naming one of Kavach's official hard rules;
 *   - it may NEVER lower a rule-based verdict.
 *
 * Every method resolves to { ok: true, data, meta } or { ok: false, reason } — never throws.
 */
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { PLAYBOOKS } from '../engine/scamPlaybooks.js';
import { HARD_RULES } from '../engine/riskEngine.js';

const PLAYBOOK_IDS = PLAYBOOKS.map((p) => p.id);
const HARD_RULE_IDS = HARD_RULES.map((r) => r.id);

export const AiAssessment = z.object({
  flow: z.enum(['prevention', 'emergency_loss']),
  riskLevel: z.enum(['SAFE', 'CAUTION', 'HIGH', 'CRITICAL']),
  scamPattern: z.enum([...PLAYBOOK_IDS, 'OTHER', 'NONE']),
  hardRule: z.enum([...HARD_RULE_IDS, 'NONE']),
  evidence: z.array(z.string()),
  reasonEn: z.string(),
  reasonHi: z.string(),
  entities: z.object({
    amount: z.number().nullable(),
    bank: z.string().nullable(),
    channel: z.string().nullable(),
    suspectContact: z.string().nullable(),
    minutesAgo: z.number().nullable(),
    utr: z.string().nullable(),
  }),
});

export const SYSTEM_PROMPT = `You are Kavach's fraud analyst. Kavach is a voice assistant that protects Indian senior citizens from phone, SMS and WhatsApp scams. You read one transcript (Hindi in Devanagari, romanised Hinglish, English, or another Indian language) of what a senior said, and you return a structured risk assessment. Your output is shown to a frightened elderly person, so precision matters in both directions: a missed scam can cost their savings, and a false alarm about an ordinary call teaches them to ignore Kavach.

Risk levels:
- CRITICAL: one of the hard rules below applies, or someone is demanding money, an OTP/PIN, a link click, a QR scan or an app install while applying pressure (impersonating police/bank/officials/relatives, threats, urgency, or secrecy).
- HIGH: clear warning signs of a known fraud pattern, but no hard rule yet (e.g. "your account will be blocked, call this number").
- CAUTION: a single unusual sign worth checking with family (e.g. an unknown caller claiming to be police with no demand yet).
- SAFE: ordinary life. Do not flag: an OTP the person requested themselves; changing one's own PIN; paying a shop by QR; bank debit/credit SMS for their own payments, pension or cashback; sending money to family; visiting a police station or bank branch; a family member calling from their usual number; delivery or service calls with no payment demand; asking how to check a refund status.

Hard rules (official guidance says these are always fraud). Set hardRule to the one that applies, else NONE:
- PIN_TO_RECEIVE: told to enter a UPI PIN, scan a QR or approve a collect request in order to RECEIVE money (RBI: a PIN only ever sends money).
- CREDENTIAL_REQUEST: someone asks for an OTP, PIN, CVV, password, card number, card expiry or "the number on the back of the card" (RBI: no bank ever asks).
- DIGITAL_ARREST: "digital arrest", or police/CBI/ED/customs/court/TRAI/RBI demanding money, a video call, secrecy or credentials (I4C: no agency does this).
- REMOTE_ACCESS: asked to install AnyDesk, TeamViewer, QuickSupport, RustDesk, an APK, or to share the screen.
- SAFE_ACCOUNT: asked to move money to a "safe", "secure", "RBI" or "government" account.
- SECRECY_WITH_DEMAND: told to keep it secret or stay on the call while being asked for money or an OTP.
- FAKE_LINK: a link that puts a bank / government / company name on an address that is not theirs, a lookalike spelling (amaz0n, hdfcbnak), or an .apk app download.
- PAY_TO_RECEIVE: asked to pay a fee, tax, GST, charge or deposit first in order to receive a prize, refund, gift, loan, job, policy payout or parcel.

Scam patterns: DIGITAL_ARREST, KYC_FRAUD (fake bank KYC/account block), ELECTRICITY_SCAM (fake power cut), UPI_COLLECT_QR (QR/collect "receive money" trap, OLX/army buyer), APK_SCREEN_SHARE (remote access apps), COURIER_PARCEL (fake courier/customs fee), RELATIVE_VOICE_CLONE (relative in trouble, new number, AI voice), JOB_TASK_SCAM (task/like jobs, investment doubling), LOTTERY_CASHBACK (prize/lottery/cashback fee), TAX_REFUND_FRAUD (fake income-tax refund). Use OTHER for a different fraud and NONE when there is none.

flow: "emergency_loss" only if the senior says money has ALREADY left their account. A scammer mentioning that "fraud happened" on the senior's SIM or account is not a loss by the senior. Otherwise "prevention".

evidence: 1 to 3 short phrases copied EXACTLY, character for character, from the transcript (same script and spelling) that justify the level. Never paraphrase or translate evidence. Use an empty list only for SAFE.

reasonEn: one short sentence in plain English. reasonHi: the same in simple romanised Hinglish (e.g. "Bank kabhi CVV nahi maangta").

entities (null when not clearly stated; never guess): amount in rupees as a number (use the final value if the speaker corrects themselves); bank name; payment channel (UPI app, card, net banking); suspectContact as the scammer's 10-digit mobile or UPI ID exactly as spoken; minutesAgo since the money left; utr as a 12-digit number.`;

const userMessage = (transcript, language) => `Language hint: ${language}\nTranscript:\n"""${transcript}"""`;

// ---------------------------------------------------------------------------
// Claude (Anthropic SDK)
// ---------------------------------------------------------------------------

function createClaudeReviewer({ apiKey, model, timeoutMs, effort }) {
  const client = new Anthropic({ apiKey, timeout: timeoutMs, maxRetries: 0 });
  return {
    provider: 'claude',
    model,
    async review(transcript, language = 'hi-IN', { timeoutMs: t = timeoutMs } = {}) {
      const started = Date.now();
      try {
        const response = await client.beta.messages.parse({
          model,
          max_tokens: 2000,
          // Server-side fallback: if the model declines for policy reasons, the API retries
          // on its default fallback model inside the same call.
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort, format: betaZodOutputFormat(AiAssessment) },
          system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
          messages: [{ role: 'user', content: userMessage(transcript, language) }],
        }, { timeout: t });
        const meta = { provider: 'claude', model: response.model, latencyMs: Date.now() - started, usage: response.usage };
        if (response.stop_reason === 'refusal') return { ok: false, reason: 'declined to assess', meta };
        if (!response.parsed_output) return { ok: false, reason: 'returned no usable assessment', meta };
        return { ok: true, data: response.parsed_output, meta };
      } catch (err) {
        if (err instanceof Anthropic.AuthenticationError) return { ok: false, reason: 'rejected the API key' };
        if (err instanceof Anthropic.RateLimitError) return { ok: false, reason: 'is rate-limited' };
        if (err instanceof Anthropic.APIConnectionTimeoutError) return { ok: false, reason: `timed out after ${t / 1000}s` };
        if (err instanceof Anthropic.APIError) return { ok: false, reason: `returned HTTP ${err.status}` };
        return { ok: false, reason: 'could not be reached' };
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Sarvam-105B (OpenAI-compatible chat completions with JSON schema)
// ---------------------------------------------------------------------------

const ASSESSMENT_JSON_SCHEMA = (() => {
  const schema = z.toJSONSchema(AiAssessment);
  delete schema.$schema;
  return schema;
})();

function createSarvamReviewer({ apiKey, baseUrl, model, timeoutMs, fetchImpl = globalThis.fetch }) {
  return {
    provider: 'sarvam',
    model,
    async review(transcript, language = 'hi-IN', { timeoutMs: t = timeoutMs } = {}) {
      const started = Date.now();
      let response;
      try {
        response = await fetchImpl(`${baseUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'api-subscription-key': apiKey },
          signal: AbortSignal.timeout(t),
          body: JSON.stringify({
            model,
            temperature: 0.2,
            max_tokens: 1200,
            reasoning_effort: null, // reasoning off: this is a fast classification
            response_format: { type: 'json_schema', json_schema: { name: 'kavach_assessment', strict: true, schema: ASSESSMENT_JSON_SCHEMA } },
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: userMessage(transcript, language) },
            ],
          }),
        });
      } catch (err) {
        return { ok: false, reason: err?.name === 'TimeoutError' ? `timed out after ${t / 1000}s` : 'could not be reached' };
      }
      const meta = { provider: 'sarvam', model, latencyMs: Date.now() - started };
      if (!response.ok) return { ok: false, reason: response.status === 401 || response.status === 403 ? 'rejected the API key' : `returned HTTP ${response.status}`, meta };
      try {
        const body = await response.json();
        meta.usage = body.usage;
        const content = body?.choices?.[0]?.message?.content ?? '';
        const jsonText = content.slice(content.indexOf('{'), content.lastIndexOf('}') + 1);
        const parsed = AiAssessment.safeParse(JSON.parse(jsonText));
        if (!parsed.success) return { ok: false, reason: 'returned an assessment that failed validation', meta };
        return { ok: true, data: parsed.data, meta };
      } catch {
        return { ok: false, reason: 'returned no usable assessment', meta };
      }
    },
  };
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

/**
 * Builds the reviewer. "auto" (default) = Claude first with Sarvam-105B as an automatic
 * fallback when Claude errors or times out; either alone if only one key is set.
 * @returns {null | { provider, model, review(transcript, language) }}
 */
export function createAiReviewer(cfg) {
  const claude = cfg.anthropicKey
    ? createClaudeReviewer({ apiKey: cfg.anthropicKey, model: cfg.claudeModel, timeoutMs: cfg.timeoutMs, effort: cfg.claudeEffort })
    : null;
  const sarvam = cfg.sarvamKey
    ? createSarvamReviewer({ apiKey: cfg.sarvamKey, baseUrl: cfg.sarvamBaseUrl, model: cfg.sarvamModel, timeoutMs: cfg.timeoutMs })
    : null;
  if (cfg.provider === 'claude') return claude;
  if (cfg.provider === 'sarvam') return sarvam;
  if (cfg.provider === 'none') return null;
  if (claude && sarvam) return combineReviewers(claude, sarvam, { timeoutMs: cfg.timeoutMs });
  return claude ?? sarvam;
}

export const HEDGE_MS = 2500; // Claude not back yet → start Sarvam in parallel
export const PREFER_PRIMARY_MS = 4000; // until then, wait for Claude even if Sarvam is ready

/**
 * The 9 regional languages get a longer window. Their scripts cost Claude several times more
 * tokens, so it is slower (median ~3.2 s, slowest 10% ~6.3 s vs ~2.7 / 4.5 s for Hindi and
 * English), and with the Hindi/English window Sarvam-105B answered ~37% of regional checks and
 * brought most of the false alarms (Tamil 10/70 → 3/70 with this window; docs/DETECTION.md §10).
 */
export const REGIONAL_TIMING = { hedgeMs: 5000, preferPrimaryMs: 7000, timeoutMs: 8000 };
export const isRegionalLanguage = (language) => !/^(?:hi|en)(?:-|$)/i.test(String(language ?? 'hi-IN'));
export function timingFor(language, timeoutMs = 5000) {
  return isRegionalLanguage(language)
    ? { ...REGIONAL_TIMING, timeoutMs: Math.max(timeoutMs, REGIONAL_TIMING.timeoutMs) }
    : { hedgeMs: HEDGE_MS, preferPrimaryMs: PREFER_PRIMARY_MS, timeoutMs };
}

/**
 * Hedged review: the primary (Claude — no false alarms in our evaluation) answers most cases.
 * If it is slow, the fallback (Sarvam-105B, ~1 s) starts at HEDGE_MS; once PREFER_PRIMARY_MS has
 * passed, whichever valid answer exists wins. If the primary fails early, the fallback starts at
 * once. Worst case ≈ PREFER_PRIMARY_MS instead of two full timeouts back to back.
 */
export function combineReviewers(primary, fallback, options = {}) {
  return {
    provider: primary.provider,
    model: primary.model,
    fallback: { provider: fallback.provider, model: fallback.model },
    review(transcript, language) {
      // Explicit options (tests) win; otherwise the timing for this language.
      const lang = timingFor(language, options.timeoutMs);
      const hedgeMs = options.hedgeMs ?? lang.hedgeMs;
      const preferPrimaryMs = options.preferPrimaryMs ?? lang.preferPrimaryMs;
      const callOpts = options.hedgeMs == null && lang.timeoutMs ? { timeoutMs: lang.timeoutMs } : undefined;
      return new Promise((resolve) => {
        let done = false;
        let primaryRes = null;
        let fallbackRes = null;
        let fallbackStarted = false;
        let preferWindowOver = false;
        const timers = [];
        const finish = (res) => {
          if (done) return;
          done = true;
          timers.forEach(clearTimeout);
          resolve(res);
        };
        const fromFallback = (res) => ({ ...res, meta: { ...res.meta, fallbackFrom: `${primary.provider} (${primaryRes?.reason ?? 'slow'})` } });
        const decide = () => {
          if (primaryRes?.ok) return finish(primaryRes);
          if (fallbackRes?.ok && (preferWindowOver || primaryRes)) return finish(fromFallback(fallbackRes));
          if (primaryRes && fallbackRes) return finish(primaryRes); // both failed: report the primary's reason
          return undefined;
        };
        const startFallback = () => {
          if (fallbackStarted || done) return;
          fallbackStarted = true;
          fallback.review(transcript, language, callOpts).then((r) => {
            fallbackRes = r;
            decide();
          });
        };
        primary.review(transcript, language, callOpts).then((r) => {
          primaryRes = r;
          if (!r.ok) startFallback();
          decide();
        });
        timers.push(setTimeout(startFallback, hedgeMs));
        timers.push(
          setTimeout(() => {
            preferWindowOver = true;
            decide();
          }, preferPrimaryMs),
        );
      });
    },
  };
}
