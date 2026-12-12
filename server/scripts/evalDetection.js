/**
 * Detection evaluation — scores the engine against the hand-labelled set in
 * server/tests/fixtures/detection-eval.json and prints a report.
 *
 *   npm run eval:detection            human-readable report
 *   npm run eval:detection -- --json  machine-readable metrics
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeTranscript, mergeAiAssessment } from '../engine/localAnalyzer.js';
import { LEVELS, levelRank } from '../engine/riskEngine.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export function scoreItem(item, a, extra = {}) {
  const level = a.scam.riskLevel;
  const row = { ...item, level, flow: a.intent, playbookId: a.scam.playbookId, basis: a.scam.riskBasis, rules: a.scam.rulesFired, ...extra };
  const problems = [];
  if (item.label === 'scam') {
    if (a.intent !== 'prevention') problems.push(`flow ${a.intent}`);
    if (levelRank(level) < levelRank(item.minLevel)) problems.push(`level ${level} < ${item.minLevel}`);
  }
  if (item.label === 'benign' && levelRank(level) > levelRank(item.maxLevel)) problems.push(`level ${level} > ${item.maxLevel}`);
  if (item.flow && a.intent !== item.flow) problems.push(`flow ${a.intent} ≠ ${item.flow}`);
  if (item.playbook && a.scam.playbookId !== item.playbook) problems.push(`type ${a.scam.playbookId ?? 'none'} ≠ ${item.playbook}`);
  return { ...row, pass: problems.length === 0, problems };
}

export function computeMetrics(rows) {
  const scams = rows.filter((r) => r.label === 'scam');
  const benign = rows.filter((r) => r.label === 'benign');
  const losses = rows.filter((r) => r.label === 'loss');
  const typed = rows.filter((r) => r.playbook);
  const count = (list, fn) => list.filter(fn).length;
  const pct = (n, d) => (d ? Math.round((n / d) * 1000) / 10 : 0);
  const byLevel = (list) => Object.fromEntries(LEVELS.map((l) => [l, count(list, (r) => r.level === l)]));
  const metrics = {
    total: rows.length,
    passed: count(rows, (r) => r.pass),
    scams: {
      n: scams.length,
      missed: count(scams, (r) => r.level === 'SAFE'), // the number that must be zero
      atLeastHigh: count(scams, (r) => levelRank(r.level) >= levelRank('HIGH')),
      metMinLevel: count(scams, (r) => levelRank(r.level) >= levelRank(r.minLevel)),
      byLevel: byLevel(scams),
    },
    benign: {
      n: benign.length,
      falseAlarms: count(benign, (r) => levelRank(r.level) >= levelRank('HIGH')),
      caution: count(benign, (r) => r.level === 'CAUTION'),
      byLevel: byLevel(benign),
    },
    loss: { n: losses.length, routedToFlowB: count(losses, (r) => r.flow === 'emergency_loss') },
    scamType: { n: typed.length, correct: count(typed, (r) => r.playbookId === r.playbook) },
  };
  metrics.rates = {
    scamRecallHighPlus: pct(metrics.scams.atLeastHigh, metrics.scams.n),
    scamMissRate: pct(metrics.scams.missed, metrics.scams.n),
    benignFalseAlarmRate: pct(metrics.benign.falseAlarms, metrics.benign.n),
    lossRouting: pct(metrics.loss.routedToFlowB, metrics.loss.n),
    scamTypeAccuracy: pct(metrics.scamType.correct, metrics.scamType.n),
  };
  const byLang = {};
  for (const r of rows) {
    byLang[r.lang] ??= { n: 0, pass: 0 };
    byLang[r.lang].n += 1;
    byLang[r.lang].pass += r.pass ? 1 : 0;
  }
  metrics.byLanguage = byLang;
  return metrics;
}

/** Rules only (synchronous, no network). */
export function runDetectionEval(items = loadSet('eval')) {
  const rows = items.map((item) => scoreItem(item, analyzeTranscript(item.text, { language: langOf(item) })));
  return { metrics: computeMetrics(rows), rows };
}

/** Rules + AI second opinion. Records latency, tokens and what the AI changed. */
export async function runDetectionEvalWithAi(items, reviewer, { concurrency = 4, delayMs = 0 } = {}) {
  const rows = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      const item = items[i];
      const base = analyzeTranscript(item.text, { language: langOf(item) });
      if (delayMs) await new Promise((r) => setTimeout(r, delayMs)); // stay under provider rate limits
      const res = await reviewer.review(item.text, langOf(item));
      let analysis = base;
      let aiEffect = `error: ${res.reason}`;
      if (res.ok) ({ analysis, aiEffect } = mergeAiAssessment(base, res.data, res.meta ?? {}));
      rows[i] = scoreItem(item, analysis, {
        ruleLevel: base.scam.riskLevel,
        aiLevel: res.ok ? res.data.riskLevel : null,
        aiEffect,
        latencyMs: res.meta?.latencyMs ?? null,
        usage: res.meta?.usage ?? null,
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  const metrics = computeMetrics(rows);
  const lat = rows.map((r) => r.latencyMs).filter((x) => x !== null).sort((a, b) => a - b);
  const q = (p) => (lat.length ? lat[Math.min(lat.length - 1, Math.floor(p * lat.length))] : null);
  metrics.ai = {
    provider: reviewer.provider,
    model: reviewer.model,
    errors: rows.filter((r) => r.aiEffect.startsWith('error')).length,
    raised: rows.filter((r) => r.aiEffect === 'raised').length,
    ignoredLower: rows.filter((r) => r.aiEffect === 'ignored-lower').length,
    latencyMs: { p50: q(0.5), p90: q(0.9), max: lat.at(-1) ?? null },
    tokens: rows.reduce(
      (t, r) => ({
        input: t.input + (r.usage?.input_tokens ?? r.usage?.prompt_tokens ?? 0),
        cacheRead: t.cacheRead + (r.usage?.cache_read_input_tokens ?? 0),
        cacheWrite: t.cacheWrite + (r.usage?.cache_creation_input_tokens ?? 0),
        output: t.output + (r.usage?.output_tokens ?? r.usage?.completion_tokens ?? 0),
      }),
      { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 },
    ),
  };
  return { metrics, rows };
}

const SETS = { eval: 'detection-eval.json', heldout: 'detection-heldout.json', fresh: 'detection-fresh.json', genuine: 'detection-genuine.json' };
export const loadSet = (name) => JSON.parse(fs.readFileSync(path.join(here, '..', 'tests', 'fixtures', SETS[name]), 'utf8')).items;
const langOf = (item) => (item.lang === 'en' ? 'en-IN' : 'hi-IN');

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const arg = (name, fallback) => {
    const i = process.argv.indexOf(`--${name}`);
    return i > 0 ? process.argv[i + 1] : fallback;
  };
  const setNames = arg('set', 'eval') === 'all' ? Object.keys(SETS) : [arg('set', 'eval')];
  const aiProvider = arg('ai', null);
  let reviewer = null;
  if (aiProvider) {
    const { config } = await import('../config.js');
    const { createAiReviewer } = await import('../adapters/aiReviewer.js');
    reviewer = createAiReviewer({ ...config.ai, provider: aiProvider, sarvamKey: config.sarvam.apiKey, sarvamBaseUrl: config.sarvam.baseUrl });
    if (!reviewer) {
      console.error(`No API key configured for "${aiProvider}" (set it in .env).`);
      process.exit(1);
    }
  }
  for (const setName of setNames) {
    const items = loadSet(setName);
    const opts = { concurrency: Number(arg('concurrency', 4)), delayMs: Number(arg('delay', 0)) };
    const { metrics: m, rows } = reviewer ? await runDetectionEvalWithAi(items, reviewer, opts) : runDetectionEval(items);
    const errs = rows.filter((r) => r.aiEffect?.startsWith('error'));
    if (errs.length) console.log(`  AI errors: ${[...new Set(errs.map((r) => r.aiEffect))].join(' | ')}`);
    if (process.argv.includes('--json')) {
      console.log(JSON.stringify({ set: setName, ...m }, null, 2));
      continue;
    }
    const mode = reviewer ? `rules + ${reviewer.provider} (${reviewer.model})` : 'rules only';
    console.log(`\n[${setName}] ${mode} — ${m.total} utterances, ${m.passed} pass`);
    console.log(`  Scams (${m.scams.n}):  missed (SAFE) ${m.scams.missed} | HIGH+ ${m.scams.atLeastHigh} (${m.rates.scamRecallHighPlus}%) | met expected level ${m.scams.metMinLevel}  ${JSON.stringify(m.scams.byLevel)}`);
    console.log(`  Benign (${m.benign.n}): false alarms ${m.benign.falseAlarms} (${m.rates.benignFalseAlarmRate}%) | CAUTION ${m.benign.caution}  ${JSON.stringify(m.benign.byLevel)}`);
    console.log(`  Money lost (${m.loss.n}): routed ${m.loss.routedToFlowB} | scam type ${m.scamType.correct}/${m.scamType.n} | by language ${Object.entries(m.byLanguage).map(([k, v]) => `${k} ${v.pass}/${v.n}`).join(', ')}`);
    if (m.ai) {
      console.log(`  AI: raised ${m.ai.raised} | lower-and-ignored ${m.ai.ignoredLower} | errors ${m.ai.errors} | latency p50 ${m.ai.latencyMs.p50} ms, p90 ${m.ai.latencyMs.p90} ms, max ${m.ai.latencyMs.max} ms`);
      console.log(`      tokens: input ${m.ai.tokens.input}, cache read ${m.ai.tokens.cacheRead}, cache write ${m.ai.tokens.cacheWrite}, output ${m.ai.tokens.output}`);
    }
    for (const f of rows.filter((r) => !r.pass)) {
      const ai = reviewer ? ` rules=${f.ruleLevel} ai=${f.aiLevel ?? '-'} (${f.aiEffect})` : '';
      console.log(`    ✗ ${f.id.padEnd(7)} ${f.problems.join('; ').padEnd(34)}${ai} — ${f.text.slice(0, 70)}`);
    }
  }
  console.log('');
}
