/**
 * Generates the regional-language text with Sarvam Mayura and commits it as JSON:
 *   server/i18n/regional/<code>.json   — Kavach's spoken replies, rules and reasons (catalog.js)
 *   client/src/i18n/<code>.json        — the interface (from client/src/i18n/en.json)
 *
 *   npm run i18n:translate                      all 9 regional languages
 *   npm run i18n:translate -- --langs ta,bn     selected languages
 *
 * Resumable: strings already translated from the same English source are kept. Each string
 * is translated on its own (Mayura merges batched lines). Placeholders like {name} are checked;
 * a string that loses one is retried in formal mode, then left out (the app falls back to English).
 * Every file is marked machine-translated / unreviewed so native speakers can check it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { createTranslator } from '../adapters/translator.js';
import { REGIONAL_CODES, REGIONAL_DIR, translatableEntries } from '../i18n/catalog.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIR = path.join(here, '..', '..', 'client', 'src', 'i18n');
const REQUESTS_PER_MINUTE = 55; // Sarvam free tier: 60 / min

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : null;
};
const langs = (arg('langs')?.split(',') ?? REGIONAL_CODES).filter((c) => REGIONAL_CODES.includes(c));
const placeholders = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

if (!config.sarvam.apiKey) {
  console.error('SARVAM_API_KEY is not set (.env).');
  process.exit(1);
}
const translator = createTranslator({ apiKey: config.sarvam.apiKey, baseUrl: config.sarvam.baseUrl, timeoutMs: 15000 });

// Simple rate limiter: at most REQUESTS_PER_MINUTE request starts per minute.
let nextSlot = Date.now();
const slot = async () => {
  const wait = Math.max(0, nextSlot - Date.now());
  nextSlot = Math.max(Date.now(), nextSlot) + 60000 / REQUESTS_PER_MINUTE;
  if (wait) await new Promise((r) => setTimeout(r, wait));
};

async function translateOne(text, to) {
  for (const mode of ['modern-colloquial', 'formal']) {
    await slot();
    let res = await translator.translate(text, { from: 'en-IN', to: `${to}-IN`, mode });
    if (!res.ok && /429/.test(res.reason)) {
      await new Promise((r) => setTimeout(r, 5000)); // rate-limited: back off and retry once
      res = await translator.translate(text, { from: 'en-IN', to: `${to}-IN`, mode });
    }
    if (res.ok && placeholders(res.text) === placeholders(text)) return { text: res.text.trim(), mode };
  }
  return null;
}

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

async function run(label, entries, fileFor, wrap, unwrap) {
  for (const code of langs) {
    const file = fileFor(code);
    const existing = unwrap(readJson(file));
    const strings = { ...existing.strings };
    const sources = { ...existing.sources };
    let done = 0;
    let skipped = 0;
    const todo = entries.filter(({ id, en }) => !(strings[id] && sources[id] === en));
    for (const { id, en } of todo) {
      const out = await translateOne(en, code);
      if (out) {
        strings[id] = out.text;
        sources[id] = en;
        done += 1;
      } else {
        delete strings[id];
        skipped += 1;
      }
      if ((done + skipped) % 20 === 0) fs.writeFileSync(file, `${JSON.stringify(wrap(code, strings, sources), null, 2)}\n`); // checkpoint
    }
    // Drop entries whose source no longer exists.
    const live = new Set(entries.map((e) => e.id));
    for (const id of Object.keys(strings)) if (!live.has(id)) delete strings[id], delete sources[id];
    fs.writeFileSync(file, `${JSON.stringify(wrap(code, strings, sources), null, 2)}\n`);
    console.log(`[${label}] ${code}: ${Object.keys(strings).length}/${entries.length} strings (${done} new, ${skipped} left in English)`);
  }
}

const meta = (code) => ({
  language: code,
  machineTranslated: true,
  reviewed: false,
  engine: 'Sarvam mayura:v1 (modern-colloquial, formal fallback)',
  note: 'Machine-translated. Please have a native speaker review before relying on it.',
});

fs.mkdirSync(REGIONAL_DIR, { recursive: true });
const only = arg('only');
if (only !== 'client') {
  await run(
    'replies',
    translatableEntries(),
    (code) => path.join(REGIONAL_DIR, `${code}.json`),
    (code, strings, sources) => ({ meta: meta(code), strings, sources }),
    (json) => ({ strings: json?.strings ?? {}, sources: json?.sources ?? {} }),
  );
}
if (only !== 'server') {
  const en = readJson(path.join(CLIENT_DIR, 'en.json'));
  await run(
    'interface',
    Object.entries(en).map(([id, text]) => ({ id, en: text })),
    (code) => path.join(CLIENT_DIR, `${code}.json`),
    (code, strings, sources) => ({ _meta: { ...meta(code), sources }, ...strings }),
    (json) => {
      if (!json) return { strings: {}, sources: {} };
      const { _meta, ...strings } = json;
      return { strings, sources: _meta?.sources ?? {} };
    },
  );
}
