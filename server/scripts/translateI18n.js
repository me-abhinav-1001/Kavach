/**
 * Generates Kavach's regional-language text with Claude and commits it as JSON:
 *   server/i18n/regional/<code>.json   — Kavach's spoken replies, rules and reasons (catalog.js)
 *   client/src/i18n/<code>.json        — the interface (from client/src/i18n/en.json)
 *
 *   npm run i18n:translate                      all 9 regional languages
 *   npm run i18n:translate -- --langs ta,bn     selected languages
 *   npm run i18n:translate -- --only client     interface only (or: --only server)
 *
 * Translation is by meaning, not word for word: each string is sent with where it appears,
 * the hand-written Hindi version as a reference, and the terms already chosen for that
 * language so the vocabulary stays consistent. Every result is checked:
 *   - placeholders like {name} must survive unchanged;
 *   - the text must be in the language's own script (scriptCheck.js) — no English words in
 *     English letters, because many seniors cannot read them.
 * A string that fails is sent back once with the problem named; one that still fails is left
 * out (the app falls back to English) and reported.
 *
 * Resumable: strings already translated by the same engine from the same English source, and
 * that pass the checks, are kept. Every file is marked machine-translated / unreviewed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import { config } from '../config.js';
import { CATALOG, REGIONAL_CODES, REGIONAL_DIR, translatableEntries } from '../i18n/catalog.js';
import { stray } from '../i18n/scriptCheck.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIR = path.join(here, '..', '..', 'client', 'src', 'i18n');
const MODEL = 'claude-opus-5-5';
const ENGINE = `Claude ${MODEL}`;
const CHUNK = 40;
const PARALLEL_LANGUAGES = 3;

const LANGUAGE_NAMES = {
  bn: 'Bengali (বাংলা)', ta: 'Tamil (தமிழ்)', te: 'Telugu (తెలుగు)', kn: 'Kannada (ಕನ್ನಡ)', ml: 'Malayalam (മലയാളം)',
  mr: 'Marathi (मराठी)', gu: 'Gujarati (ગુજરાતી)', pa: 'Punjabi in Gurmukhi (ਪੰਜਾਬੀ)', od: 'Odia (ଓଡ଼ିଆ)',
};

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : null;
};
const langs = (arg('langs')?.split(',') ?? REGIONAL_CODES).filter((c) => REGIONAL_CODES.includes(c));
const placeholders = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

if (!config.ai.anthropicKey) {
  console.error('ANTHROPIC_API_KEY is not set (.env).');
  process.exit(1);
}
const client = new Anthropic({ apiKey: config.ai.anthropicKey, maxRetries: 4, timeout: 600_000 });

const SYSTEM = `You translate the text of Kavach, a voice app that protects Indian senior citizens from phone, SMS and WhatsApp scams and helps them call the 1930 national cyber-crime helpline after money is stolen. The reader is an elderly person, often frightened, who may read only their own language's script and little or no English.

Translate the MEANING, not the words. Write each string the way a caring, educated native speaker would naturally say it to a respected elder — clear, warm, simple everyday words, never bookish or word-for-word. Re-order and re-phrase freely; English idioms and emphasis must become natural expressions in the target language.

Rules:
1. Write entirely in the target language's own script. Do not leave English words in English letters. For an English loanword that people really use in speech (call, message, bank, link, app, button, email, card, online), spell it in the target script as it is pronounced — the way the Hindi reference does (कॉल, मैसेज, बैंक, लिंक, ऐप). Where a common native word exists and is what an elder would say (worried, language, already, protect, steps, details, money, help, family, complaint), use the native word.
2. Acronyms and brand names: prefer spelling them in the target script as pronounced, as the Hindi reference does (ओटीपी, आरबीआई, एसओएस). Only these may stay in English letters when that is clearly how they are written in the language: OTP, UPI, PIN, CVV, QR, SMS, ID, KYC, APK, PAN, SOS, RBI, CBI, UTR, NCRP, I4C, AI, IST, WhatsApp, PhonePe, Paytm, AnyDesk, TeamViewer, Telegram, Chrome, Edge, Wispr Flow, Kavach, Hinglish. Web addresses (cybercrime.gov.in) stay exactly as they are. The email field label "To" stays "To".
3. Keep every placeholder in curly braces exactly as written, untranslated, e.g. {name}, {amount}, {minutes}. Keep digits as 0-9 numerals and the ₹ sign. "1930" is the helpline number.
4. English capitals used for emphasis (STOP, Do NOT, SCAM) must become natural emphasis in the target language — never English letters.
5. Respectful address throughout (Tamil -ங்க/-ுங்கள், Bengali আপনি, Telugu మీరు/-ండి, Kannada ನೀವು/-ಿ, Malayalam polite forms, Marathi तुम्ही/आपण, Gujarati તમે, Punjabi ਤੁਸੀਂ, Odia ଆପଣ). Where the speaker is the elder ("I have already sent money"), avoid fixing a gender if the language allows; otherwise use a form that reads naturally for anyone.
6. Length: button and label text must stay short (a few words). Spoken warnings are read aloud by a text-to-speech voice, so they must sound natural spoken aloud, in short sentences.
7. Use ONE consistent term per concept across all strings: "Golden Hour" (the first hour after money is stolen, when banks can still freeze it — translate the idea, e.g. "the crucial first hour", or a natural rendering), "1930 packet / freeze packet" (the set of ready-made complaint texts), "SOS contact" (a family member to alert), "scam/fraud", "freeze request". The "Already chosen terms" list shows earlier translations for this language; stay consistent with them.
8. Return a translation for every id given, and nothing else.

Where the text appears (from the id): voice.* microphone prompts and errors; home.*, quick.*, setup.*, how.* home-screen cards; verdict.* the scam-warning card; followup.* questions after money is lost; slot.* fact labels; packet.* the 1930 complaint pack; settings.*, about.* settings drawer; warning.* spoken scam warnings; doNot.* short "do not" rules; title.* scam-type names; rule.*/category.* reasons shown under "Why Kavach said this"; filler.* short spoken fillers.`;

const Result = z.object({ translations: z.array(z.object({ id: z.string(), text: z.string() })) });

const usage = { input: 0, output: 0, cacheRead: 0 };

async function translateBatch(code, items, chosen, feedback = '') {
  const payload = items.map(({ id, en, hi }) => ({ id, english: en, hindiReference: hi }));
  const content = [
    `Target language: ${LANGUAGE_NAMES[code]}`,
    chosen.length ? `Already chosen terms for this language (stay consistent):\n${JSON.stringify(chosen)}` : '',
    feedback,
    `Translate these strings:\n${JSON.stringify(payload, null, 1)}`,
  ].filter(Boolean).join('\n\n');
  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: 'medium', format: zodOutputFormat(Result) },
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content }],
  });
  usage.input += response.usage.input_tokens;
  usage.output += response.usage.output_tokens;
  usage.cacheRead += response.usage.cache_read_input_tokens ?? 0;
  if (response.stop_reason !== 'end_turn' || !response.parsed_output) {
    throw new Error(`${code}: stop_reason ${response.stop_reason}, no usable output`);
  }
  return new Map(response.parsed_output.translations.map((t) => [t.id, t.text.trim()]));
}

const problemOf = (text, en) => {
  if (!text) return 'missing';
  if (placeholders(text) !== placeholders(en)) return `placeholders must be exactly: ${placeholders(en) || 'none'}`;
  const words = stray(text);
  return words.length ? `English words in English letters: ${words.join(', ')}` : null;
};

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

const meta = (code) => ({
  language: code,
  machineTranslated: true,
  reviewed: false,
  engine: ENGINE,
  note: 'Machine-translated by meaning, in the native script. Please have a native speaker review before relying on it.',
});

async function translateFile(label, code, entries, file, wrap, unwrap) {
  const existing = unwrap(readJson(file));
  const sameEngine = existing.engine === ENGINE;
  const strings = {};
  const sources = {};
  for (const { id, en } of entries) {
    const old = existing.strings[id];
    if (sameEngine && old && existing.sources[id] === en && !problemOf(old, en)) {
      strings[id] = old;
      sources[id] = en;
    }
  }
  const todo = entries.filter(({ id }) => !strings[id]);
  const failed = [];
  const save = () => fs.writeFileSync(file, `${JSON.stringify(wrap(code, strings, sources), null, 2)}\n`);
  for (let i = 0; i < todo.length; i += CHUNK) {
    const batch = todo.slice(i, i + CHUNK);
    const chosen = Object.entries(strings).slice(0, 120).map(([id, text]) => ({ id, english: sources[id], text }));
    const out = await translateBatch(code, batch, chosen);
    const retry = [];
    for (const item of batch) {
      const text = out.get(item.id);
      const problem = problemOf(text, item.en);
      if (problem) retry.push({ ...item, problem });
      else (strings[item.id] = text), (sources[item.id] = item.en);
    }
    if (retry.length) {
      const feedback = `Your previous attempt at these strings had problems — fix them:\n${retry.map((r) => `- ${r.id}: ${r.problem}`).join('\n')}`;
      const again = await translateBatch(code, retry, chosen, feedback);
      for (const item of retry) {
        const text = again.get(item.id);
        const problem = problemOf(text, item.en);
        if (problem) failed.push(`${item.id} (${problem})`);
        else (strings[item.id] = text), (sources[item.id] = item.en);
      }
    }
    save(); // checkpoint after every batch
  }
  save();
  console.log(`[${label}] ${code}: ${Object.keys(strings).length}/${entries.length} strings${failed.length ? ` — left in English: ${failed.join('; ')}` : ''}`);
}

const hiInterface = readJson(path.join(CLIENT_DIR, 'hi.json'));
const enInterface = readJson(path.join(CLIENT_DIR, 'en.json'));
const replyEntries = translatableEntries().map(({ id, en }) => ({ id, en, hi: CATALOG[id]?.hi ?? '' }));
const interfaceEntries = Object.entries(enInterface).map(([id, en]) => ({ id, en, hi: hiInterface[id] ?? '' }));
const only = arg('only');

async function runLanguage(code) {
  if (only !== 'client') {
    await translateFile(
      'replies', code, replyEntries, path.join(REGIONAL_DIR, `${code}.json`),
      (c, strings, sources) => ({ meta: meta(c), strings, sources }),
      (json) => ({ strings: json?.strings ?? {}, sources: json?.sources ?? {}, engine: json?.meta?.engine }),
    );
  }
  if (only !== 'server') {
    await translateFile(
      'interface', code, interfaceEntries, path.join(CLIENT_DIR, `${code}.json`),
      (c, strings, sources) => ({ _meta: { ...meta(c), sources }, ...strings }),
      (json) => {
        if (!json) return { strings: {}, sources: {} };
        const { _meta, ...strings } = json;
        return { strings, sources: _meta?.sources ?? {}, engine: _meta?.engine };
      },
    );
  }
}

fs.mkdirSync(REGIONAL_DIR, { recursive: true });
const queue = [...langs];
await Promise.all(
  Array.from({ length: Math.min(PARALLEL_LANGUAGES, queue.length) }, async () => {
    while (queue.length) {
      const code = queue.shift();
      try {
        await runLanguage(code);
      } catch (err) {
        console.error(`${code}: ${err.message}`);
      }
    }
  }),
);
console.log(`Tokens — input ${usage.input}, output ${usage.output}, cache reads ${usage.cacheRead}`);
