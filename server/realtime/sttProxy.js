/**
 * Realtime speech-to-text relay: browser ⇄ Kavach ⇄ Sarvam Saaras v4 (WebSocket).
 *
 * The browser never sees the API key. It streams raw 16 kHz PCM16 mono frames to
 * /api/stt/stream; this relay base64-wraps them for Sarvam and forwards a small,
 * stable set of events back:
 *
 *   server → browser   {type:'ready'} {type:'speech_start'} {type:'speech_end'}
 *                      {type:'partial', text, language?} {type:'final', text, language?, confidence?}
 *                      {type:'unavailable', reason}  {type:'error', message, fatal}
 *   browser → server   binary PCM16 frames (≈100 ms each)
 *                      {type:'lock', language}   use this language for the next utterances
 *                      {type:'finish'}           user tapped "done": force the end of the turn
 *                      {type:'close'}
 *
 * Turn detection runs on Sarvam's VAD (silence_duration_ms below). "finish" sends a short
 * burst of silence so VAD closes the utterance immediately instead of waiting.
 */
import { WebSocketServer, WebSocket } from 'ws';

export const STT_PATH = '/api/stt/stream';
const SAMPLE_RATE = 16000;
/** Silence that ends an utterance. Seniors pause more than average; the client adds a short
 *  extra grace on top (longer when the sentence sounds unfinished). */
export const SILENCE_DURATION_MS = 1200;
const MAX_SESSION_MS = 10 * 60 * 1000;
const MAX_CONCURRENT_SESSIONS = 10; // the relay spends Sarvam credits: cap it
const FINISH_SILENCE_MS = SILENCE_DURATION_MS + 300;
const REALTIME_LANGUAGES = new Set(['auto', 'hi-IN', 'en-IN', 'bn-IN', 'ta-IN', 'te-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'gu-IN', 'pa-IN', 'or-IN']);

/** Odia is "or-IN" on the realtime API and "od-IN" elsewhere in Sarvam's APIs. */
const toRealtimeLanguage = (lang) => {
  const code = lang === 'od-IN' ? 'or-IN' : lang;
  return REALTIME_LANGUAGES.has(code) ? code : 'auto';
};
export const fromRealtimeLanguage = (lang) => (lang === 'or-IN' ? 'od-IN' : lang);

const defaultConnectUpstream = ({ baseUrl, apiKey, language }) => {
  const qs = new URLSearchParams({
    model: 'saaras:v4',
    language_code: language,
    stream_type: 'fast',
    mode: 'transcribe',
    endpointing: 'vad',
    sample_rate: String(SAMPLE_RATE),
    encoding: 'linear16',
    silence_duration_ms: String(SILENCE_DURATION_MS),
  });
  const wsBase = baseUrl.replace(/^http/, 'ws');
  return new WebSocket(`${wsBase}/speech-to-text-realtime/ws?${qs}`, { headers: { 'api-subscription-key': apiKey } });
};

/**
 * @param {import('node:http').Server} server
 * @param {{ apiKey: string, baseUrl: string, isAvailable?: () => boolean, connectUpstream?: Function, logger?: Pick<Console,'warn'>, admit?: (req: import('node:http').IncomingMessage) => (() => void) | null }} opts
 *   admit: per-visitor admission; returns a release function (called on close) or null to refuse with 429.
 */
export function attachSttProxy(server, { apiKey, baseUrl, isAvailable = () => Boolean(apiKey), connectUpstream = defaultConnectUpstream, logger = console, admit = () => () => {} }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== STT_PATH) return; // other upgrade paths are not ours
    // Only pages served by Kavach itself may stream (stops other sites spending the credits).
    const origin = req.headers.origin;
    let sameOrigin = !origin;
    try {
      sameOrigin = sameOrigin || new URL(origin).host === req.headers.host;
    } catch {
      sameOrigin = false;
    }
    // Per-visitor admission (concurrency + daily budget). Returns a release function, or null.
    const release = sameOrigin && wss.clients.size < MAX_CONCURRENT_SESSIONS ? admit(req) : null;
    if (!release) {
      const status = !sameOrigin ? '403 Forbidden' : wss.clients.size >= MAX_CONCURRENT_SESSIONS ? '503 Service Unavailable' : '429 Too Many Requests';
      socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (client) => {
      client.once('close', release);
      wss.emit('connection', client, url);
    });
  });

  wss.on('connection', (client, url) => {
    const send = (msg) => client.readyState === WebSocket.OPEN && client.send(JSON.stringify(msg));
    if (!apiKey || !isAvailable()) {
      send({ type: 'unavailable', reason: 'SARVAM_API_KEY not set — use browser speech recognition' });
      client.close(1000);
      return;
    }

    const language = toRealtimeLanguage(url.searchParams.get('language') ?? 'auto');
    const upstream = connectUpstream({ baseUrl, apiKey, language });
    const pending = []; // audio that arrives before Sarvam is ready (max ~3 s)
    let ready = false;
    let closed = false;

    const toUpstream = (obj) => upstream.readyState === WebSocket.OPEN && upstream.send(JSON.stringify(obj));
    const sendAudio = (buf) => toUpstream({ event: 'audio_input', audio: Buffer.from(buf).toString('base64') });
    const shutdown = (code = 1000, reason = '') => {
      if (closed) return;
      closed = true;
      clearTimeout(maxTimer);
      try {
        toUpstream({ event: 'end' });
        upstream.close();
      } catch {
        /* ignore */
      }
      if (client.readyState === WebSocket.OPEN) client.close(code, reason.slice(0, 120));
    };
    const maxTimer = setTimeout(() => shutdown(1000, 'session limit reached'), MAX_SESSION_MS);
    maxTimer.unref?.();

    upstream.on('unexpected-response', (_req, res) => {
      send({ type: 'unavailable', reason: `Sarvam realtime rejected the connection (HTTP ${res.statusCode})` });
      shutdown(1011, 'upstream rejected');
    });
    upstream.on('error', (err) => {
      logger.warn?.(`[stt] upstream error: ${err.message}`);
      send({ type: 'unavailable', reason: 'Sarvam realtime could not be reached' });
      shutdown(1011, 'upstream error');
    });
    upstream.on('close', (code, reason) => {
      if (!closed) {
        if (!ready) send({ type: 'unavailable', reason: `Sarvam realtime closed (${code} ${reason.toString().slice(0, 80)})` });
        shutdown(1011, 'upstream closed');
      }
    });
    upstream.on('message', (raw) => {
      let m;
      try {
        m = JSON.parse(raw.toString());
      } catch {
        return;
      }
      switch (m.event) {
        case 'session.begin':
          ready = true;
          for (const buf of pending.splice(0)) sendAudio(buf);
          send({ type: 'ready', language: fromRealtimeLanguage(m.config?.language_code ?? language) });
          break;
        case 'vad.speech_start':
          send({ type: 'speech_start' });
          break;
        case 'vad.speech_end':
          send({ type: 'speech_end' });
          break;
        case 'transcript.partial':
          send({ type: 'partial', text: m.text ?? '', language: m.language ? fromRealtimeLanguage(m.language) : undefined });
          break;
        case 'transcript.final':
          send({
            type: 'final',
            text: m.text ?? '',
            language: m.language ? fromRealtimeLanguage(m.language) : undefined,
            confidence: m.language_confidence,
          });
          break;
        case 'error':
          send({ type: 'error', message: m.message ?? m.code, fatal: Boolean(m.is_fatal) });
          if (m.is_fatal) shutdown(1011, m.code ?? 'error');
          break;
        default:
          break;
      }
    });

    client.on('message', (data, isBinary) => {
      if (isBinary) {
        if (ready) sendAudio(data);
        else if (pending.length < 30) pending.push(Buffer.from(data));
        return;
      }
      let msg;
      try {
        msg = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (msg.type === 'lock' && typeof msg.language === 'string') {
        toUpstream({ event: 'config.update', language_code: toRealtimeLanguage(msg.language) });
      } else if (msg.type === 'finish') {
        // Silence closes the current utterance through VAD right away.
        const silence = Buffer.alloc(Math.round((SAMPLE_RATE * 2 * FINISH_SILENCE_MS) / 1000));
        for (let i = 0; i < silence.length; i += 3200) sendAudio(silence.subarray(i, i + 3200));
      } else if (msg.type === 'close') {
        shutdown(1000, 'client closed');
      }
    });
    client.on('close', () => shutdown());
    client.on('error', () => shutdown());
  });

  return wss;
}
