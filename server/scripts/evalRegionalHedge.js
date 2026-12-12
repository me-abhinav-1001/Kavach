/**
 * What the app actually does with a regional sentence, re-scored from cached answers (no API calls):
 * the hedged review (Claude first; Sarvam-105B starts at HEDGE_MS; Claude preferred until
 * PREFER_PRIMARY_MS; each reviewer times out at AI_TIMEOUT_MS), using the latency each reviewer
 * actually took in evalRegional.js (--ai claude and --ai sarvam, both run with a long timeout so
 * every answer and its true latency is cached). Also reports the fast path: when the rules already
 * say CRITICAL the app does not wait for any AI.
 *
 *   node server/scripts/evalRegionalHedge.js --langs ta,bn,te,mr
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeTranscript, mergeAiAssessment } from '../engine/localAnalyzer.js';
import { timingFor } from '../adapters/aiReviewer.js';
import { loadSet, scoreItem, computeMetrics } from './evalDetection.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const FIX_DIR = path.join(here, '..', 'tests', 'fixtures', 'regional');
const OUT_DIR = path.join(here, '..', '..', 'docs', 'eval');
const SETS = ['eval', 'heldout', 'fresh', 'genuine'];
const arg = (n, d) => (process.argv.includes(`--${n}`) ? process.argv[process.argv.indexOf(`--${n}`) + 1] : d);
const langs = arg('langs', 'ta,bn,te,mr').split(',');
// Default: the app's own timing for each language (timingFor); --timeout/--hedge/--prefer override.
let TIMEOUT;
let HEDGE_MS;
let PREFER_PRIMARY_MS;
const setTiming = (lang) => {
  const t = timingFor(`${lang}-IN`, Number(process.env.AI_TIMEOUT_MS ?? 5000));
  TIMEOUT = Number(arg('timeout', t.timeoutMs));
  HEDGE_MS = Number(arg('hedge', t.hedgeMs));
  PREFER_PRIMARY_MS = Number(arg('prefer', t.preferPrimaryMs));
};
const OUT_NAME = arg('out', 'regional-hedged.json');
const read = (f) => JSON.parse(fs.readFileSync(path.join(FIX_DIR, f), 'utf8'));
const items = SETS.flatMap((set) => loadSet(set).map((it) => ({ ...it, set })));
const q = (xs, p) => (xs.length ? xs[Math.min(xs.length - 1, Math.floor(p * xs.length))] : null);

/** The race in combineReviewers(), replayed on measured latencies. */
export function race(claude, sarvam) {
  const cOk = claude?.ok && claude.meta.latencyMs <= TIMEOUT;
  const tc = cOk ? claude.meta.latencyMs : TIMEOUT;
  if (cOk && tc <= HEDGE_MS) return { winner: 'claude', res: claude, ms: tc };
  const sOk = sarvam?.ok && sarvam.meta.latencyMs <= TIMEOUT;
  const ts = HEDGE_MS + (sOk ? sarvam.meta.latencyMs : TIMEOUT);
  const sWin = sOk ? Math.max(ts, cOk ? PREFER_PRIMARY_MS : Math.min(PREFER_PRIMARY_MS, tc)) : Infinity;
  if (cOk && tc <= sWin) return { winner: 'claude', res: claude, ms: tc };
  if (sOk) return { winner: 'sarvam', res: sarvam, ms: sWin };
  return { winner: 'none', res: null, ms: Math.max(tc, ts) };
}

const summary = {};
for (const lang of langs) {
  setTiming(lang);
  const fixture = read(`${lang}.json`).items;
  const back = read(`${lang}.english.json`);
  const claude = read(`${lang}.claude.json`);
  const sarvam = read(`${lang}.sarvam.json`);
  const rows = [];
  const waits = [];
  const winners = { fastPath: 0, claude: 0, sarvam: 0, none: 0 };
  for (const it of items) {
    const key = `${it.set}:${it.id}`;
    const regional = fixture[key]?.text;
    if (!regional) continue;
    const english = back[key] ?? regional;
    const base = analyzeTranscript(english, { language: 'en-IN' });
    let analysis = base;
    let wait = 0;
    if (base.scam.riskLevel === 'CRITICAL') winners.fastPath += 1; // the app answers at once
    else {
      const r = race(claude[key], sarvam[key]);
      winners[r.winner] += 1;
      wait = r.ms;
      if (r.res) ({ analysis } = mergeAiAssessment(base, r.res.data, r.res.meta ?? {}, { extraTexts: [regional] }));
    }
    waits.push(wait);
    rows.push({ ...scoreItem({ ...it, lang }, analysis, { english, regional, ruleLevel: base.scam.riskLevel }), set: it.set });
  }
  const m = computeMetrics(rows);
  m.bySet = Object.fromEntries(SETS.map((s) => [s, computeMetrics(rows.filter((r) => r.set === s))]));
  waits.sort((a, b) => a - b);
  m.hedge = { timeoutMs: TIMEOUT, hedgeMs: HEDGE_MS, preferPrimaryMs: PREFER_PRIMARY_MS, answeredBy: winners, aiWaitMs: { p50: q(waits, 0.5), p90: q(waits, 0.9), max: waits.at(-1) } };
  summary[lang] = { metrics: m, failures: rows.filter((r) => !r.pass).map((r) => ({ id: `${r.set}:${r.id}`, problems: r.problems, source: r.text, english: r.english })) };
  console.log(
    `[${lang}] hedged (app): ${m.passed}/${m.total} pass | scams HIGH+ ${m.scams.atLeastHigh}/${m.scams.n}, missed ${m.scams.missed} | false alarms ${m.benign.falseAlarms}/${m.benign.n} | losses ${m.loss.routedToFlowB}/${m.loss.n} | answered: ${JSON.stringify(winners)} | AI wait p50 ${m.hedge.aiWaitMs.p50} ms, p90 ${m.hedge.aiWaitMs.p90} ms`,
  );
}
fs.writeFileSync(path.join(OUT_DIR, OUT_NAME), `${JSON.stringify({ generatedAt: new Date().toISOString(), mode: 'hedged replay (Claude Sonnet 5.5 + Sarvam-105B), from cached answers', languages: summary }, null, 2)}\n`);
