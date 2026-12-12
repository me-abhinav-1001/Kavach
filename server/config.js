/**
 * Central runtime configuration.
 *
 * Kavach must boot with NO .env file and NO keys (Zero-Key Local Mode). Every
 * value here therefore has a safe default, and the optional Sarvam AI upgrade
 * switches on only when SARVAM_API_KEY is present.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

// Load a local .env if one exists (Node >= 20.12). Absence is normal, never fatal.
// Never under `node --test` (NODE_TEST_CONTEXT): tests run in Zero-Key mode so they cannot
// send a real SMS, call a paid AI, or depend on whoever's keys happen to be on the machine.
try {
  if (typeof process.loadEnvFile === 'function' && !process.env.NODE_TEST_CONTEXT) process.loadEnvFile(path.join(ROOT_DIR, '.env'));
} catch {
  /* no .env file — Zero-Key Local Mode */
}

const env = (name, fallback = '') => {
  const value = process.env[name];
  return value === undefined || value === null ? fallback : String(value).trim();
};

/** Single place to rename the product. */
export const APP_NAME = env('APP_NAME', 'Kavach');

export const config = {
  appName: APP_NAME,
  port: Number.parseInt(env('PORT', '3000'), 10) || 3000,
  dataFile: env('KAVACH_DATA_FILE') || path.join(ROOT_DIR, 'server', 'data', 'store.json'),
  clientDist: path.join(ROOT_DIR, 'client', 'dist'),
  sarvam: {
    apiKey: env('SARVAM_API_KEY'),
    baseUrl: env('SARVAM_BASE_URL', 'https://api.sarvam.ai'),
    timeoutMs: Number.parseInt(env('SARVAM_TIMEOUT_MS', '8000'), 10) || 8000,
    sttModel: env('SARVAM_STT_MODEL', 'saaras:v4'),
    chatModel: env('SARVAM_CHAT_MODEL', 'sarvam-105b'),
    ttsModel: env('SARVAM_TTS_MODEL', 'bulbul:v3'),
    ttsSpeaker: env('SARVAM_TTS_SPEAKER', ''), // empty = per-language default voice
  },
  /** AI second opinion on scam risk. "auto" = Claude if ANTHROPIC_API_KEY is set, else Sarvam, else off. */
  ai: {
    provider: env('AI_PROVIDER', 'auto'),
    anthropicKey: env('ANTHROPIC_API_KEY'),
    claudeModel: env('CLAUDE_MODEL', 'claude-sonnet-5-5'),
    claudeEffort: env('CLAUDE_EFFORT', 'low'),
    sarvamModel: env('SARVAM_CHAT_MODEL', 'sarvam-105b'),
    timeoutMs: Number.parseInt(env('AI_TIMEOUT_MS', '5000'), 10) || 5000,
  },
  /** Optional durable storage for accounts and cases: a Postgres mirror of the JSON store. */
  databaseUrl: env('DATABASE_URL'),
  /** Public address for links Kavach sends (family invites, WhatsApp voice replies). */
  publicUrl: env('PUBLIC_URL'),
  /** Twilio: SMS sign-in codes (Verify) and the WhatsApp bot. All optional. */
  twilio: {
    accountSid: env('TWILIO_ACCOUNT_SID'),
    authToken: env('TWILIO_AUTH_TOKEN'),
    verifySid: env('TWILIO_VERIFY_SID'),
    whatsappFrom: env('TWILIO_WHATSAPP_FROM'), // e.g. whatsapp:+14155238886 (sandbox)
  },
  /** Without Twilio, sign-in codes are shown on screen (demo mode). Set to "off" to disable sign-in instead. */
  authDemoCodes: env('AUTH_DEMO_CODES', 'on') !== 'off',
  /** Protection for a public link: per-visitor rate limits and a shared daily budget for paid cloud calls. */
  limits: {
    enabled: env('RATE_LIMITS', 'on') !== 'off',
    /** Paid cloud calls per day across all visitors (0 = unlimited). After that: local mode until tomorrow (UTC). */
    cloudDailyLimit: Number.parseInt(env('CLOUD_DAILY_LIMIT', '3000'), 10) || 0,
    /** Number of reverse proxies in front of the app (1 on Render / most hosts), so the visitor's IP is used. */
    trustProxy: Number.parseInt(env('TRUST_PROXY', '1'), 10) || 0,
  },
};

export const isSarvamConfigured = () => config.sarvam.apiKey.length > 0;

export const LOCAL_FALLBACK_NOTICE = 'Cloud AI key not set — running Local Voice Mode';
