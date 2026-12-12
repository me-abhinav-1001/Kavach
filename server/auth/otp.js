/**
 * Phone sign-in codes.
 *
 *  - Twilio Verify (TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_VERIFY_SID): a real SMS; Twilio
 *    generates, sends, rate-limits and checks the code.
 *  - Demo mode (no Twilio keys, AUTH_DEMO_CODES not "off"): Kavach makes the code and SHOWS it on
 *    screen, clearly labelled — so sign-in and family linking can be shown on stage with no SMS.
 *
 * Either way: codes expire after 10 minutes, at most 5 wrong tries per code, and at most
 * 5 codes per phone per hour.
 */
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_SENDS_PER_HOUR = 5;
const RESEND_COOLDOWN_MS = 30 * 1000;

/** "98765 43210", "+91 98765-43210", "09876543210" → "+919876543210"; null if not an Indian mobile. */
export function normalisePhone(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  const ten = digits.length === 10 ? digits : digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : null;
  return ten && /^[6-9]\d{9}$/.test(ten) ? `+91${ten}` : null;
}
export const maskPhone = (e164) => (e164 ? `${e164.slice(0, 3)} ${'•'.repeat(6)}${e164.slice(-4)}` : '');
const hash = (s) => createHash('sha256').update(s).digest();

export function createOtpService({ twilio = {}, demoCodes = true, fetchImpl = globalThis.fetch, now = () => Date.now() } = {}) {
  const useTwilio = Boolean(twilio.accountSid && twilio.authToken && twilio.verifySid);
  const pending = new Map(); // phone → { hash, expires, attempts }
  const sends = new Map(); // phone → [timestamps]

  const allowSend = (phone) => {
    const t = now();
    const recent = (sends.get(phone) ?? []).filter((x) => t - x < 3600_000);
    if (recent.length && t - recent.at(-1) < RESEND_COOLDOWN_MS) return { ok: false, reason: 'wait', retryAfterS: Math.ceil((RESEND_COOLDOWN_MS - (t - recent.at(-1))) / 1000) };
    if (recent.length >= MAX_SENDS_PER_HOUR) return { ok: false, reason: 'too_many' };
    sends.set(phone, [...recent, t]);
    return { ok: true };
  };

  const twilioCall = async (path, body) => {
    const auth = Buffer.from(`${twilio.accountSid}:${twilio.authToken}`).toString('base64');
    const res = await fetchImpl(`https://verify.twilio.com/v2/Services/${twilio.verifySid}/${path}`, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body),
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  };

  return {
    mode: useTwilio ? 'sms' : demoCodes ? 'demo' : 'off',

    /** Sends (or, in demo mode, creates and returns) a code. */
    async start(phone) {
      const gate = allowSend(phone);
      if (!gate.ok) return gate;
      if (useTwilio) {
        try {
          const r = await twilioCall('Verifications', { To: phone, Channel: 'sms' });
          return r.ok ? { ok: true, channel: 'sms' } : { ok: false, reason: 'sms_failed', status: r.status };
        } catch {
          return { ok: false, reason: 'sms_failed' };
        }
      }
      if (!demoCodes) return { ok: false, reason: 'disabled' };
      const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
      pending.set(phone, { hash: hash(`${phone}:${code}`), expires: now() + CODE_TTL_MS, attempts: 0 });
      return { ok: true, channel: 'demo', demoCode: code };
    },

    /** true when the code is right (and then it cannot be used again). */
    async check(phone, code) {
      const clean = String(code ?? '').replace(/\D/g, '');
      if (clean.length !== 6) return { ok: false, reason: 'invalid' };
      if (useTwilio) {
        try {
          const r = await twilioCall('VerificationCheck', { To: phone, Code: clean });
          return r.ok && r.data.status === 'approved' ? { ok: true } : { ok: false, reason: r.status === 404 ? 'expired' : 'invalid' };
        } catch {
          return { ok: false, reason: 'sms_failed' };
        }
      }
      const p = pending.get(phone);
      if (!p || now() > p.expires) return { ok: false, reason: 'expired' };
      p.attempts += 1;
      if (p.attempts > MAX_ATTEMPTS) {
        pending.delete(phone);
        return { ok: false, reason: 'too_many' };
      }
      const good = timingSafeEqual(p.hash, hash(`${phone}:${clean}`));
      if (good) pending.delete(phone);
      return good ? { ok: true } : { ok: false, reason: 'invalid' };
    },
  };
}
