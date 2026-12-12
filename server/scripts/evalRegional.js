/**
 * Regional-language evaluation: does Kavach still catch scams (and stay quiet on ordinary life)
 * when the senior speaks Tamil, Bengali, Telugu or Marathi?
 *
 *   node server/scripts/evalRegional.js --langs ta,bn,te,mr            build fixtures + run rules only
 *   node server/scripts/evalRegional.js --langs ta,bn,te,mr --ai claude  + Claude second opinion
 *
 * Method (mirrors the live app exactly):
 *   1. Every labelled sentence of the four sets (174) is translated into the language with Sarvam
 *      Mayura, colloquial mode (how people speak), and saved to
 *      server/tests/fixtures/regional/<lang>.json — so the test sentences are fixed and reviewable.
 *   2. Pipeline: the regional sentence is translated back to English (formal mode, as /api/analyze
 *      does), the rules read that English; with --ai, Claude reads the ORIGINAL regional words and
 *      its evidence is checked against both texts (mergeAiAssessment, extraTexts).
 *   3. Same scoring as evalDetection.js; results go to docs/eval/regional-<mode>.json.
 *
 * Limitation (stated in the report): these are machine translations of the original sentences,
 * not native speech, and the round trip uses the same translation engine.
 * Costs money: ~2 Sarvam calls per sentence per language, plus 1 Claude call with --ai.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { createTranslator } from '../adapters/translator.js';
import { createAiReviewer } from '../adapters/aiReviewer.js';
import { analyzeTranscript, mergeAiAssessment } from '../engine/localAnalyzer.js';
import { loadSet, scoreItem, computeMetrics } from './evalDetection.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const FIX_DIR = path.join(here, '..', 'tests', 'fixtures', 'regional');
const OUT_DIR = path.join(here, '..', '..', 'docs', 'eval');
const SETS = ['eval', 'heldout', 'fresh', 'genuine'];
const NAMES = { ta: 'Tamil', bn: 'Bengali', te: 'Telugu', mr: 'Marathi', kn: 'Kannada', ml: 'Malayalam', gu: 'Gujarati', pa: 'Punjabi', od: 'Odia' };

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const langs = arg('langs', 'ta,bn,te,mr').split(',');
const aiProvider = arg('ai', null);
const delayMs = Number(arg('delay', 1100)); // Sarvam free tier: 60 requests / minute
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!config.sarvam.apiKey) {
  console.error('SARVAM_API_KEY is required (translation).');
  process.exit(1);
}
const translator = createTranslator({ apiKey: config.sarvam.apiKey, baseUrl: config.sarvam.baseUrl, timeoutMs: 15000 });
const reviewer = aiProvider
  ? createAiReviewer({ ...config.ai, provider: aiProvider, sarvamKey: config.sarvam.apiKey, sarvamBaseUrl: config.sarvam.baseUrl })
  : null;

const items = SETS.flatMap((set) => loadSet(set).map((it) => ({ ...it, set })));
fs.mkdirSync(FIX_DIR, { recursive: true });
fs.mkdirSync(OUT_DIR, { recursive: true });

async function translateWithRetry(text, opts) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const res = await translator.translate(text, opts);
    if (res.ok) return res;
    await sleep(2000 * (attempt + 1));
  }
  return { ok: false };
}

/** Step 1: fixed regional test sentences (resumable). */
async function buildFixture(lang) {
  const file = path.join(FIX_DIR, `${lang}.json`);
  const data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { _meta: {}, items: {} };
  data._meta = {
    language: lang,
    engine: 'Sarvam mayura:v1, modern-colloquial',
    note: 'Machine translations of the labelled English/Hindi sentences — not native speech. For evaluation only.',
  };
  let added = 0;
  for (const it of items) {
    const key = `${it.set}:${it.id}`;
    if (data.items[key]?.text) continue;
    const res = await translateWithRetry(it.text, { from: 'auto', to: `${lang}-IN`, mode: 'modern-colloquial' });
    if (res.ok) {
      data.items[key] = { text: res.text, source: it.text };
      added += 1;
      if (added % 20 === 0) fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
    }
    await sleep(delayMs);
  }
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`[${lang}] fixture: ${Object.keys(data.items).length}/${items.length} sentences (${added} new)`);
  return data;
}

/** Step 2: the live pipeline on each regional sentence. */
async function runLanguage(lang, fixture) {
  const backFile = path.join(FIX_DIR, `${lang}.english.json`); // cache of the back-translations
  const back = fs.existsSync(backFile) ? JSON.parse(fs.readFileSync(backFile, 'utf8')) : {};
  const rows = [];
  for (const it of items) {
    const key = `${it.set}:${it.id}`;
    const regional = fixture.items[key]?.text;
    if (!regional) continue;
    if (!back[key]) {
      const res = await translateWithRetry(regional, { from: `${lang}-IN`, to: 'en-IN', mode: 'formal' });
      back[key] = res.ok ? res.text : null;
      fs.writeFileSync(backFile, `${JSON.stringify(back, null, 2)}\n`);
      await sleep(delayMs);
    }
    const english = back[key] ?? regional; // translation failed: rules see the original script (as the app would)
    const base = analyzeTranscript(english, { language: 'en-IN' });
    let analysis = base;
    let extra = { ruleLevel: base.scam.riskLevel, english, regional };
    if (reviewer) {
      const res = await reviewer.review(regional, `${lang}-IN`);
      let aiEffect = `error: ${res.reason}`;
      if (res.ok) ({ analysis, aiEffect } = mergeAiAssessment(base, res.data, res.meta ?? {}, { extraTexts: [regional] }));
      extra = { ...extra, aiLevel: res.ok ? res.data.riskLevel : null, aiEffect, latencyMs: res.meta?.latencyMs ?? null, usage: res.meta?.usage ?? null };
    }
    rows.push({ ...scoreItem({ ...it, lang }, analysis, extra), set: it.set });
  }
  return rows;
}

const summary = {};
for (const lang of langs) {
  const fixture = await buildFixture(lang);
  const rows = await runLanguage(lang, fixture);
  const m = computeMetrics(rows);
  m.bySet = Object.fromEntries(SETS.map((s) => [s, computeMetrics(rows.filter((r) => r.set === s))]));
  if (reviewer) {
    const lat = rows.map((r) => r.latencyMs).filter((x) => x != null).sort((a, b) => a - b);
    const q = (p) => (lat.length ? lat[Math.min(lat.length - 1, Math.floor(p * lat.length))] : null);
    m.ai = {
      model: reviewer.model,
      raised: rows.filter((r) => r.aiEffect === 'raised').length,
      errors: rows.filter((r) => r.aiEffect?.startsWith('error')).length,
      latencyMs: { p50: q(0.5), p90: q(0.9), max: lat.at(-1) ?? null },
    };
  }
  summary[lang] = { name: NAMES[lang], metrics: m, failures: rows.filter((r) => !r.pass).map((r) => ({ id: `${r.set}:${r.id}`, problems: r.problems, ruleLevel: r.ruleLevel, aiLevel: r.aiLevel, source: r.text, regional: r.regional, english: r.english })) };
  console.log(
    `[${lang}] ${reviewer ? `rules + ${reviewer.model}` : 'rules only'}: ${m.passed}/${m.total} pass | scams HIGH+ ${m.scams.atLeastHigh}/${m.scams.n}, missed ${m.scams.missed} | false alarms ${m.benign.falseAlarms}/${m.benign.n} | losses routed ${m.loss.routedToFlowB}/${m.loss.n}`,
  );
}
const outFile = path.join(OUT_DIR, `regional-${reviewer ? aiProvider : 'rules'}.json`);
fs.writeFileSync(outFile, `${JSON.stringify({ generatedAt: new Date().toISOString(), mode: reviewer ? `rules + ${reviewer.model}` : 'rules only', languages: summary }, null, 2)}\n`);
console.log(`wrote ${path.relative(process.cwd(), outFile)}`);
