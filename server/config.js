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
try {
  if (typeof process.loadEnvFile === 'function') process.loadEnvFile(path.join(ROOT_DIR, '.env'));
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
    sttModel: env('SARVAM_STT_MODEL', 'saarika:v2.5'),
    chatModel: env('SARVAM_CHAT_MODEL', 'sarvam-m'),
    ttsModel: env('SARVAM_TTS_MODEL', 'bulbul:v2'),
    ttsSpeaker: env('SARVAM_TTS_SPEAKER', 'anushka'),
  },
};

export const isSarvamConfigured = () => config.sarvam.apiKey.length > 0;

export const LOCAL_FALLBACK_NOTICE = 'Cloud AI key not set — running Local Voice Mode';
