/**
 * Voice pipeline tests (no network): realtime STT relay against a fake Sarvam server,
 * the Mayura translator, and a full regional-language turn through /api/analyze.
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WebSocketServer, WebSocket } from 'ws';
import { attachSttProxy, STT_PATH } from '../realtime/sttProxy.js';
import { createTranslator, isRegional } from '../adapters/translator.js';
import { createApp } from '../index.js';
import { createStore } from '../store/db.js';

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const nextMessage = (ws, predicate = () => true, timeoutMs = 3000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out waiting for message')), timeoutMs);
    const onMessage = (raw) => {
      const msg = JSON.parse(raw.toString());
      if (predicate(msg)) {
        clearTimeout(timer);
        ws.off('message', onMessage);
        resolve(msg);
      }
    };
    ws.on('message', onMessage);
  });

describe('Realtime STT relay (fake Sarvam upstream)', () => {
  let fakeSarvam;
  let fakeHttp;
  let fakePort;
  const seen = { connections: [], configUpdates: [], audioFrames: 0, silentFrames: 0 };
  let relayServer;
  let relayPort;

  before(async () => {
    // A tiny stand-in for wss://api.sarvam.ai/speech-to-text-realtime/ws
    fakeHttp = http.createServer();
    fakeSarvam = new WebSocketServer({ server: fakeHttp });
    fakeSarvam.on('connection', (ws, req) => {
      const lang = new URL(req.url, 'http://x').searchParams.get('language_code');
      seen.connections.push(lang);
      ws.send(JSON.stringify({ event: 'session.begin', config: { language_code: lang } }));
      ws.on('message', (raw) => {
        const m = JSON.parse(raw.toString());
        if (m.event === 'config.update') seen.configUpdates.push(m.language_code);
        if (m.event !== 'audio_input') return;
        const pcm = Buffer.from(m.audio, 'base64');
        if (pcm.every((b) => b === 0)) seen.silentFrames += 1;
        else seen.audioFrames += 1;
        if (seen.audioFrames === 3 && !pcm.every((b) => b === 0)) {
          ws.send(JSON.stringify({ event: 'vad.speech_start', utterance_idx: 0 }));
          ws.send(JSON.stringify({ event: 'transcript.partial', utterance_idx: 0, text: 'வங்கி' }));
          ws.send(JSON.stringify({ event: 'vad.speech_end', utterance_idx: 0 }));
          ws.send(JSON.stringify({ event: 'transcript.final', utterance_idx: 0, text: 'வங்கி ஊழியர் OTP கேட்கிறார்', language: 'ta-IN', language_confidence: 0.97 }));
        }
      });
    });
    fakePort = await listen(fakeHttp);

    relayServer = http.createServer();
    attachSttProxy(relayServer, {
      apiKey: 'test-key',
      baseUrl: 'http://unused',
      logger: { warn() {} },
      connectUpstream: ({ language }) => new WebSocket(`ws://127.0.0.1:${fakePort}/?language_code=${language}`),
    });
    relayPort = await listen(relayServer);
  });

  after(() => {
    for (const c of fakeSarvam.clients) c.terminate();
    fakeSarvam.close();
    fakeHttp.closeAllConnections();
    fakeHttp.close();
    relayServer.closeAllConnections();
    relayServer.close();
  });

  test('streams audio, relays VAD/partial/final with the detected language', async () => {
    const client = new WebSocket(`ws://127.0.0.1:${relayPort}${STT_PATH}?language=auto`);
    const ready = await nextMessage(client, (m) => m.type === 'ready');
    assert.equal(ready.language, 'auto');
    for (let i = 0; i < 3; i += 1) client.send(Buffer.alloc(3200, 7)); // 3 × 100 ms of "speech"
    const final = await nextMessage(client, (m) => m.type === 'final');
    assert.equal(final.text, 'வங்கி ஊழியர் OTP கேட்கிறார்');
    assert.equal(final.language, 'ta-IN');
    assert.equal(final.confidence, 0.97);
    assert.equal(seen.connections.at(-1), 'auto');

    client.send(JSON.stringify({ type: 'lock', language: 'od-IN' }));
    client.send(JSON.stringify({ type: 'finish' }));
    await new Promise((r) => setTimeout(r, 200));
    assert.deepEqual(seen.configUpdates, ['or-IN'], 'Odia is "or-IN" on the realtime API');
    assert.ok(seen.silentFrames >= 15, `finish sends ≥1.5 s of silence (got ${seen.silentFrames} frames)`);
    client.terminate();
  });

  test('connections from other websites are refused', async () => {
    const client = new WebSocket(`ws://127.0.0.1:${relayPort}${STT_PATH}`, { headers: { Origin: 'https://evil.example' } });
    const status = await new Promise((resolve) => {
      client.on('unexpected-response', (_req, res) => resolve(res.statusCode));
      client.on('open', () => resolve('opened'));
      client.on('error', () => {});
    });
    assert.equal(status, 403);
  });

  test('without a key the browser is told to use its own speech recognition', async () => {
    const server = http.createServer();
    attachSttProxy(server, { apiKey: '', baseUrl: 'http://unused' });
    const port = await listen(server);
    const client = new WebSocket(`ws://127.0.0.1:${port}${STT_PATH}`);
    const msg = await nextMessage(client);
    assert.equal(msg.type, 'unavailable');
    assert.match(msg.reason, /browser speech recognition/);
    client.terminate();
    server.closeAllConnections();
    server.close();
  });
});

describe('Mayura translator (mocked network)', () => {
  test('translates, caches, and maps Odia to od-IN', async () => {
    const calls = [];
    const tr = createTranslator({
      apiKey: 'k',
      baseUrl: 'https://sarvam.test',
      fetchImpl: async (url, init) => {
        const body = JSON.parse(init.body);
        calls.push(body);
        return new Response(JSON.stringify({ translated_text: `[${body.target_language_code}] ${body.input}`, source_language_code: 'en-IN' }), { status: 200 });
      },
    });
    assert.deepEqual(await tr.translate('Stop!', { from: 'en-IN', to: 'or-IN' }), { ok: true, text: '[od-IN] Stop!' });
    const again = await tr.translate('Stop!', { from: 'en-IN', to: 'or-IN' });
    assert.equal(again.cached, true);
    assert.equal(calls.length, 1, 'second call served from cache');
    assert.equal(calls[0].speaker_gender, 'Female');
    assert.equal(calls[0].numerals_format, 'international');
    assert.ok(isRegional('ta-IN') && !isRegional('hi-IN') && !isRegional('en-IN'));
  });

  test('failures are reported, never thrown', async () => {
    const tr = createTranslator({ apiKey: 'k', baseUrl: 'https://sarvam.test', fetchImpl: async () => new Response('{}', { status: 429 }) });
    assert.deepEqual(await tr.translate('hi', { to: 'ta-IN' }), { ok: false, reason: 'returned HTTP 429' });
  });
});

describe('Regional-language turn through /api/analyze', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kavach-voice-'));
  after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  test('Tamil: rules read the English translation, the reply comes back in Tamil', async () => {
    const translator = {
      async translate(text, { to }) {
        if (to === 'en-IN') return { ok: true, text: 'The bank employee is asking for my OTP' };
        return { ok: true, text: `[${to}] ${text}` };
      },
      async translateAll(texts, { to }) {
        return { ok: true, texts: texts.map((t) => `[${to}] ${t}`) };
      },
    };
    const app = createApp({ store: createStore({ filePath: path.join(tmp, 's.json') }), reviewer: null, translator });
    const server = http.createServer(app);
    const port = await listen(server);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript: 'வங்கி ஊழியர் OTP கேட்கிறார்', language: 'ta-IN' }),
      });
      const body = await res.json();
      assert.equal(body.riskLevel, 'CRITICAL');
      assert.equal(body.detectedLanguage, 'ta-IN');
      assert.equal(body.transcript, 'வங்கி ஊழியர் OTP கேட்கிறார்');
      assert.equal(body.transcriptEnglish, 'The bank employee is asking for my OTP');
      // From the committed Tamil catalog when available, else the live translator.
      const tamil = (s) => /[\u0B80-\u0BFF]/.test(s) || s.startsWith('[ta-IN] ');
      assert.ok(tamil(body.spokenReply), body.spokenReply);
      assert.ok(body.doNotRules.every(tamil));
      assert.ok(body.reasons.every((r) => tamil(r.text)), 'reasons rendered in Tamil');
      assert.ok(body.reasons.every((r) => r.evidence === undefined), 'no English-translation quotes shown as "heard"');
      assert.deepEqual(body.speech, { text: body.spokenReply, lang: 'ta-IN' });
      assert.equal(body.replyLanguage, 'ta');
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });
});

describe('Hedged AI review (Claude first, Sarvam if slow)', async () => {
  const { combineReviewers, timingFor } = await import('../adapters/aiReviewer.js');
  test('regional languages wait longer for Claude (slower on their scripts); Hindi and English stay fast', () => {
    assert.deepEqual(timingFor('hi-IN', 5000), { hedgeMs: 2500, preferPrimaryMs: 4000, timeoutMs: 5000 });
    assert.deepEqual(timingFor('en-IN', 5000), { hedgeMs: 2500, preferPrimaryMs: 4000, timeoutMs: 5000 });
    for (const l of ['ta-IN', 'bn-IN', 'te-IN', 'mr-IN', 'kn-IN', 'ml-IN', 'gu-IN', 'pa-IN', 'od-IN']) {
      assert.deepEqual(timingFor(l, 5000), { hedgeMs: 5000, preferPrimaryMs: 7000, timeoutMs: 8000 }, l);
    }
  });
  const fake = (provider, ms, ok = true) => {
    const calls = { n: 0 };
    return {
      calls,
      provider,
      model: `${provider}-model`,
      review: () => {
        calls.n += 1;
        return new Promise((r) => setTimeout(() => r(ok ? { ok: true, data: { by: provider }, meta: { provider } } : { ok: false, reason: `${provider} down` }), ms));
      },
    };
  };
  const opts = { hedgeMs: 40, preferPrimaryMs: 80 };
  test('fast primary answers alone; the fallback is never called', async () => {
    const a = fake('claude', 10);
    const b = fake('sarvam', 5);
    const res = await combineReviewers(a, b, opts).review('x');
    assert.equal(res.data.by, 'claude');
    assert.equal(b.calls.n, 0);
  });
  test('slow primary: the fallback starts at the hedge and wins after the preference window', async () => {
    const t0 = Date.now();
    const res = await combineReviewers(fake('claude', 400), fake('sarvam', 10), opts).review('x');
    assert.equal(res.data.by, 'sarvam');
    assert.match(res.meta.fallbackFrom, /claude/);
    assert.ok(Date.now() - t0 < 200, `took ${Date.now() - t0} ms`);
  });
  test('primary arriving inside the preference window still wins over a ready fallback', async () => {
    const res = await combineReviewers(fake('claude', 60), fake('sarvam', 5), opts).review('x');
    assert.equal(res.data.by, 'claude');
  });
  test('primary failing early starts the fallback at once; both failing reports the primary', async () => {
    const res = await combineReviewers(fake('claude', 5, false), fake('sarvam', 5), opts).review('x');
    assert.equal(res.data.by, 'sarvam');
    const both = await combineReviewers(fake('claude', 5, false), fake('sarvam', 5, false), opts).review('x');
    assert.equal(both.ok, false);
    assert.equal(both.reason, 'claude down');
  });
});
