/**
 * Display-language tests (no network): catalog completeness, placeholder safety,
 * and replies rendered in English / Hinglish / Devanagari / regional languages.
 */
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CATALOG, REGIONAL_CODES, REGIONAL_DIR, renderEntry, toDisplayCode } from '../i18n/catalog.js';
import { localizeTurn } from '../i18n/localize.js';
import { SessionManager } from '../engine/sessionManager.js';
import { createStore } from '../store/db.js';
import { stray } from '../i18n/scriptCheck.js';

const placeholders = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kavach-i18n-'));
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const manager = () => {
  const store = createStore({ filePath: path.join(tmp, `${Math.random()}.json`) });
  store.loadDemoData();
  return new SessionManager({ store });
};

describe('Reply catalog', () => {
  test('every entry has English, Hinglish and hand-written Devanagari', () => {
    for (const [id, e] of Object.entries(CATALOG)) {
      assert.ok(e.en && e['hi-Latn'] && e.hi, `${id} is incomplete`);
      assert.match(e.hi, /[ऀ-ॿ]/, `${id} Devanagari text is not in Devanagari`);
    }
  });

  test('placeholders are identical across hand-written languages', () => {
    for (const [id, e] of Object.entries(CATALOG)) {
      assert.deepEqual(placeholders(e['hi-Latn']), placeholders(e.en), `${id} hi-Latn`);
      assert.deepEqual(placeholders(e.hi), placeholders(e.en), `${id} hi`);
    }
  });

  test('generated regional files only contain known ids with intact placeholders', () => {
    for (const code of REGIONAL_CODES) {
      const file = path.join(REGIONAL_DIR, `${code}.json`);
      if (!fs.existsSync(file)) continue;
      const { strings, meta } = JSON.parse(fs.readFileSync(file, 'utf8'));
      assert.equal(meta.machineTranslated, true, `${code} must be marked as machine-translated`);
      for (const [id, text] of Object.entries(strings)) {
        assert.ok(CATALOG[id], `${code}: unknown id ${id}`);
        assert.deepEqual(placeholders(text), placeholders(CATALOG[id].en), `${code}: ${id} lost a placeholder`);
        assert.deepEqual(stray(text), [], `${code}: ${id} has English words in English letters`);
      }
    }
  });

  test('display codes', () => {
    assert.equal(toDisplayCode('ta-IN'), 'ta');
    assert.equal(toDisplayCode('or-IN'), 'od');
    assert.equal(toDisplayCode('hi-Latn'), 'hi-Latn');
    assert.equal(toDisplayCode('xx'), null);
    assert.equal(renderEntry('amount.doNotSend', 'hi', { amount: '₹50,000' }), 'यह ₹50,000 बिल्कुल मत भेजिए।');
  });
});

describe('Replies in the chosen display language (no API key)', () => {
  const turn = () => manager().processTurn({ transcript: 'Bank wala OTP maang raha hai, 5000 bhej do bol raha hai' });

  test('Hindi (Devanagari): reply, Do-NOT rules, reasons and voice all in Devanagari', async () => {
    const out = await localizeTurn(turn(), 'hi', null);
    assert.match(out.spokenReply, /^रुकिए!/);
    assert.ok(out.doNotRules.every((r) => /[ऀ-ॿ]/.test(r)));
    assert.ok(out.reasons.every((r) => /[ऀ-ॿ]/.test(r.text)));
    assert.equal(out.speech.lang, 'hi-IN');
    assert.match(out.speech.fallbackText, /^Rukiye!/, 'Hinglish fallback for browsers without a Hindi voice');
    assert.equal(out.displayFallback, null);
  });

  test('Hinglish and English', async () => {
    assert.match((await localizeTurn(turn(), 'hi-Latn', null)).spokenReply, /^Rukiye!/);
    const en = await localizeTurn(turn(), 'en', null);
    assert.match(en.spokenReply, /^Stop!/);
    assert.match(en.doNotRules[0], /^Do NOT/);
    assert.equal(en.speech.lang, 'en-IN');
  });

  test('a follow-up question renders fully in Devanagari, including the noted facts', async () => {
    const t = manager().processTurn({ transcript: 'Mere HDFC account se 18,000 kat gaye, PhonePe se' });
    const out = await localizeTurn(t, 'hi', null);
    assert.equal(out.spokenReply, 'घबराइए मत, हम अभी फ़्रीज़ रिक्वेस्ट बनाएँगे। मैंने नोट कर लिया है: ₹18,000, HDFC Bank, PhonePe। पैसा कितनी देर पहले कटा, और स्कैमर का फ़ोन नंबर या यूपीआई आईडी क्या था?');
  });

  test('a regional language with no translation available falls back to English — and is voiced in English', async () => {
    const out = await localizeTurn(turn(), 'xx-test-unknown', null);
    assert.match(out.spokenReply, /^Stop!/);
    assert.equal(out.displayFallback !== null, true);
  });
});

describe('Interface dictionaries (client/src/i18n)', () => {
  const dir = new URL('../../client/src/i18n/', import.meta.url);
  const load = (name) => JSON.parse(fs.readFileSync(new URL(name, dir), 'utf8'));
  const en = load('en.json');

  test('hand-written Hindi (Devanagari) and Hinglish cover every key with the same placeholders', () => {
    for (const name of ['hi.json', 'hi-Latn.json']) {
      const dict = load(name);
      for (const key of Object.keys(en)) {
        assert.ok(dict[key], `${name} is missing ${key}`);
        assert.deepEqual(placeholders(dict[key]), placeholders(en[key]), `${name}: ${key}`);
      }
    }
    const hi = load('hi.json');
    const romanOnly = Object.entries(hi).filter(([, v]) => !/[ऀ-ॿ]/.test(v) && /[A-Za-z]/.test(v.replace(/\{\w+\}/g, '')));
    assert.deepEqual(romanOnly.map(([k]) => k), ['language.hinglish'].filter((k) => !/[ऀ-ॿ]/.test(hi[k])), 'Devanagari file has Roman-only strings');
    for (const [key, text] of Object.entries(hi)) assert.deepEqual(stray(text), [], `hi.json: ${key} has English words in English letters`);
  });

  test('the script check catches code-mixed text and allows brand names, acronyms and web addresses', () => {
    assert.deepEqual(stray('Call இல்ல message-ஆல worry-ஆ இருக்கீங்களா?'), ['Call', 'message', 'worry']);
    assert.deepEqual(stray('{name}-க்கு WhatsApp அனுப்புங்கள் · OTP · cybercrime.gov.in'), []);
  });

  test('machine-translated regional files: marked, known keys only, placeholders intact', () => {
    for (const code of REGIONAL_CODES) {
      const file = new URL(`${code}.json`, dir);
      if (!fs.existsSync(file)) continue;
      const { _meta, ...strings } = JSON.parse(fs.readFileSync(file, 'utf8'));
      assert.equal(_meta?.machineTranslated, true, `${code}.json must be marked machine-translated`);
      for (const [key, text] of Object.entries(strings)) {
        assert.ok(key in en, `${code}.json has unknown key ${key}`);
        assert.deepEqual(placeholders(text), placeholders(en[key]), `${code}.json: ${key} lost a placeholder`);
        assert.deepEqual(stray(text), [], `${code}.json: ${key} has English words in English letters`);
      }
    }
  });
});
