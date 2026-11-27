/**
 * Kavach Express server — serves the built React client and the /api routes on :3000.
 *
 * Every route works in Zero-Key Local Mode. When SARVAM_API_KEY is set, STT / NLU / TTS
 * are upgraded through the Sarvam adapter, which falls back to local per request.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { config, LOCAL_FALLBACK_NOTICE } from './config.js';
import { createStore, validateFamilyContact } from './store/db.js';
import { SessionManager } from './engine/sessionManager.js';
import { createSarvamAdapter } from './adapters/sarvamAdapter.js';

const SUPPORTED_LANGUAGES = new Set(['hi-IN', 'en-IN', 'bn-IN', 'ta-IN', 'te-IN', 'mr-IN', 'gu-IN', 'kn-IN', 'ml-IN', 'pa-IN', 'od-IN']);
const normalizeLanguage = (lang) => (SUPPORTED_LANGUAGES.has(lang) ? lang : 'hi-IN');

/**
 * @param {{ store?: object, sarvam?: object, now?: () => Date }} [deps] injectable for tests
 */
export function createApp(deps = {}) {
  const store = deps.store ?? createStore({ filePath: config.dataFile });
  const sarvam = deps.sarvam ?? createSarvamAdapter(config.sarvam);
  const sessions = new SessionManager({ store, now: deps.now });

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

  const engineStatus = () => {
    const status = sarvam.status();
    return {
      mode: status.available ? 'sarvam_cloud' : 'local_fallback',
      sarvamConfigured: status.configured,
      notice: status.available ? null : status.configured ? `Sarvam AI unavailable (${status.reason}) — running Local Voice Mode` : LOCAL_FALLBACK_NOTICE,
    };
  };

  app.get('/api/health', (_req, res) => {
    const { mode, sarvamConfigured, notice } = engineStatus();
    res.json({ status: 'ok', app: config.appName, mode, sarvamConfigured, notice });
  });

  app.get('/api/state', (_req, res) => {
    res.json(store.getState());
  });

  app.put('/api/family-contact', (req, res) => {
    const { value, error } = validateFamilyContact(req.body);
    if (error) return res.status(400).json({ error });
    return res.json({ familyContact: store.setFamilyContact(value) });
  });

  app.post('/api/analyze', async (req, res, next) => {
    try {
      const body = req.body ?? {};
      const transcript = typeof body.transcript === 'string' ? body.transcript.trim() : '';
      const forceFlow = ['emergency_loss', 'prevention'].includes(body.forceFlow) ? body.forceFlow : null;
      const skipFollowUp = body.skipFollowUp === true;
      const language = normalizeLanguage(body.language);
      const sessionId = typeof body.sessionId === 'string' && body.sessionId ? body.sessionId : undefined;
      if (!transcript && !forceFlow && !skipFollowUp) {
        return res.status(400).json({ error: 'transcript is required' });
      }

      // Optional cloud NLU — validated against the deterministic engine inside the session manager.
      let cloudHints = null;
      let cloudError = null;
      if (transcript && sarvam.status().available) {
        const result = await sarvam.extract(transcript, language);
        if (result.ok) cloudHints = result.data;
        else cloudError = result.reason;
      }

      const turn = sessions.processTurn({ sessionId, transcript, language, forceFlow, skipFollowUp, cloudHints });
      const { usedCloud, ...rest } = turn;
      const status = engineStatus();
      return res.json({
        ...rest,
        engineMode: usedCloud ? 'sarvam_cloud' : 'local_fallback',
        fallbackNotice: usedCloud ? null : cloudError ? `Sarvam AI ${cloudError} — answered with Local Voice Mode` : status.notice ?? LOCAL_FALLBACK_NOTICE,
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/stt', upload.single('audio'), async (req, res, next) => {
    try {
      const language = req.body?.language ? String(req.body.language) : 'unknown';
      if (!sarvam.status().available) {
        return res.json({ mode: 'local_fallback', transcript: null, message: 'SARVAM_API_KEY not set — use browser Web Speech API' });
      }
      if (!req.file?.buffer?.length) return res.status(400).json({ error: 'audio file is required (field name "audio")' });
      const result = await sarvam.transcribe(req.file.buffer, req.file.mimetype, language);
      if (!result.ok) {
        return res.json({ mode: 'local_fallback', transcript: null, message: `Sarvam STT ${result.reason} — use browser Web Speech API` });
      }
      return res.json({ mode: 'sarvam_cloud', transcript: result.data.transcript, detectedLanguage: result.data.languageCode });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/tts', async (req, res, next) => {
    try {
      const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
      const language = normalizeLanguage(req.body?.language);
      if (!text) return res.status(400).json({ error: 'text is required' });
      if (!sarvam.status().available) return res.json({ mode: 'local_fallback', audioBase64: null });
      const result = await sarvam.synthesize(text, language);
      if (!result.ok) return res.json({ mode: 'local_fallback', audioBase64: null, message: `Sarvam TTS ${result.reason}` });
      return res.json({ mode: 'sarvam_cloud', audioBase64: result.data.audioBase64, mimeType: result.data.mimeType });
    } catch (err) {
      return next(err);
    }
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // Built React client (single container: same origin, same port).
  const indexHtml = path.join(config.clientDist, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(config.clientDist, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(indexHtml));
  } else {
    app.get('/', (_req, res) =>
      res.type('text').send(`${config.appName} API is running. Build the client with "npm run build" (Docker does this automatically).`),
    );
  }

  // JSON errors only — never leak stack traces to the browser.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
    if (err instanceof multer.MulterError) return res.status(400).json({ error: err.message });
    console.error('[server] unexpected error:', err);
    return res.status(500).json({ error: 'Something went wrong. Please call 1930 directly if this is an emergency.' });
  });

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const app = createApp();
  const server = app.listen(config.port, '0.0.0.0', () => {
    const mode = config.sarvam.apiKey ? 'Sarvam AI cloud mode (with local fallback)' : 'Zero-Key Local Voice Mode';
    console.log(`[${config.appName}] listening on http://localhost:${config.port} — ${mode}`);
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
