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
import { createStore, validateFamilyContact, validateProfile } from './store/db.js';
import { SessionManager } from './engine/sessionManager.js';
import { createSarvamAdapter } from './adapters/sarvamAdapter.js';
import { createAiReviewer } from './adapters/aiReviewer.js';
import { createTranslator, isRegional } from './adapters/translator.js';
import { attachSttProxy } from './realtime/sttProxy.js';
import { localizeRecovery, localizeTurn } from './i18n/localize.js';
import { detectRecoveryActions, RECOVERY_IDS } from './engine/recovery.js';
import { createMessageReader, IMAGE_TYPES, MAX_IMAGE_BYTES } from './adapters/messageReader.js';
import { checkScope } from './security/scope.js';
import { createOtpService } from './auth/otp.js';
import { bearerToken, createFamilyHub, mountAccountRoutes } from './auth/routes.js';
import { createPgMirror } from './store/pgMirror.js';
import { mountWhatsApp, WHATSAPP_PATH } from './channels/whatsapp.js';
import { createHash } from 'node:crypto';
import { renderEntry, toDisplayCode, toSpeechLanguage } from './i18n/catalog.js';

/** Scripts of the 9 regional languages (Bengali … Malayalam). Devanagari is read by the romanizer. */
const REGIONAL_SCRIPT = /[\u0980-\u0D7F]/;
import { analyzeTranscript } from './engine/localAnalyzer.js';
import { isUnknownAnswer } from './engine/hinglishParser.js';
import { budgeted, createConcurrencyGate, createDailyBudget, rateLimit } from './security/limits.js';

/** The 11 languages Kavach can hear AND speak (Bulbul v3 voices). */
const SUPPORTED_LANGUAGES = new Set(['hi-IN', 'en-IN', 'bn-IN', 'ta-IN', 'te-IN', 'mr-IN', 'gu-IN', 'kn-IN', 'ml-IN', 'pa-IN', 'od-IN']);
const normalizeLanguage = (lang) => {
  const code = lang === 'or-IN' ? 'od-IN' : lang;
  return SUPPORTED_LANGUAGES.has(code) ? code : 'hi-IN';
};

/** Fixed English for each clarifying answer — phrases the rule engine understands exactly. */
export const CLARIFY_ANSWERS = {
  contact_they: 'They called or messaged me first; I did not contact them.',
  contact_me: 'I contacted them myself on the official number.',
  demand_yes: 'They are asking me for money, an OTP, a PIN or to install an app.',
  demand_no: 'They are not asking for money, an OTP or any details.',
};

/**
 * @param {{ store?: object, sarvam?: object, reviewer?: object|null, translator?: object|null, now?: () => Date, limits?: object }} [deps] injectable for tests
 */

export function createApp(deps = {}) {
  const store = deps.store ?? createStore({ filePath: config.dataFile, onPersist: deps.onPersist });
  const otp = deps.otp ?? createOtpService({ twilio: config.twilio, demoCodes: config.authDemoCodes });
  const familyHub = createFamilyHub();
  // Signed in → the account's space on any device; otherwise this device's own space.
  const accountSpace = (req) => {
    const t = bearerToken(req);
    if (!t || !store.accounts) return null;
    const rec = store.accounts.getToken(createHash('sha256').update(t).digest('hex'));
    return rec ? store.accounts.getUser(rec.userId)?.spaceKey ?? null : null;
  };
  const sarvam = deps.sarvam ?? createSarvamAdapter(config.sarvam);
  // One private space per device (X-Kavach-Device header), each with its own conversations.
  const managers = new Map();
  const spaceFor = (req) => spaceForKey(accountSpace(req) ?? req.get('x-kavach-device'));
  /** A space by key (device key, account space, or a WhatsApp number's space) with its conversations. */
  const spaceForKey = (spaceKey) => {
    const space = store.forDevice ? store.forDevice(spaceKey) : store;
    const key = space.space ?? 'default';
    let sessions = managers.get(key);
    if (!sessions) {
      sessions = new SessionManager({ store: space, now: deps.now });
      managers.set(key, sessions);
      if (managers.size > 1000) managers.delete(managers.keys().next().value);
    }
    return { key, store: space, sessions };
  };
  // Public-link protection (see security/limits.js): per-visitor rate limits + a shared daily
  // budget for paid cloud calls, after which Kavach falls back to local mode until tomorrow.
  const limits = { ...config.limits, ...(deps.limits ?? {}) };
  const cloudBudget = createDailyBudget({ limit: limits.enabled ? limits.cloudDailyLimit : 0 });
  const reviewer = budgeted(
    deps.reviewer !== undefined ? deps.reviewer : createAiReviewer({ ...config.ai, sarvamKey: config.sarvam.apiKey, sarvamBaseUrl: config.sarvam.baseUrl }),
    'review',
    cloudBudget,
  );
  const translator = budgeted(
    deps.translator !== undefined ? deps.translator : config.sarvam.apiKey ? createTranslator({ apiKey: config.sarvam.apiKey, baseUrl: config.sarvam.baseUrl }) : null,
    'translate',
    cloudBudget,
  );
  const voiceAvailable = () => sarvam.status().available && cloudBudget.take();
  // Screenshot reader (Claude vision): transcribes a message; the verdict comes from the usual pipeline.
  const messageReader = budgeted(
    deps.messageReader !== undefined ? deps.messageReader : createMessageReader({ apiKey: config.ai.anthropicKey, model: config.ai.claudeModel }),
    'read',
    cloudBudget,
  );

  const app = express();
  app.locals.sarvam = sarvam;
  app.locals.cloudBudget = cloudBudget;
  app.disable('x-powered-by');
  if (limits.trustProxy) app.set('trust proxy', limits.trustProxy); // visitor IP behind the host's proxy
  app.use(express.json({ limit: '100kb' }));
  app.use(WHATSAPP_PATH, express.urlencoded({ extended: false, limit: '100kb' })); // Twilio posts form data
  if (limits.enabled) {
    const writes = rateLimit({ max: 30 });
    app.use('/api', rateLimit({ max: 300 }));
    app.use('/api/analyze', rateLimit({ max: 30 }));
    app.use('/api/relocalize', rateLimit({ max: 30 }));
    app.use('/api/stt', rateLimit({ max: 20 }));
    app.use('/api/guard', rateLimit({ max: 120 }));
    app.use('/api/read-screenshot', rateLimit({ max: 10 }));
    app.use('/api/auth', rateLimit({ max: 20 }));
    app.use(WHATSAPP_PATH, rateLimit({ max: 120 })); // one check per sentence heard during a call
    app.use('/api/tts', rateLimit({ max: 90 })); // also covers /api/tts/stream
    for (const p of ['/api/contacts', '/api/profile', '/api/family-contact', '/api/demo-data', '/api/reset']) {
      app.use(p, (req, res, next) => (req.method === 'GET' ? next() : writes(req, res, next)));
    }
  }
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
    res.json({
      status: 'ok',
      app: config.appName,
      mode,
      sarvamConfigured,
      notice,
      aiReview: reviewer ? { provider: reviewer.provider, model: reviewer.model, fallback: reviewer.fallback ?? null } : null,
    });
  });

  // ?display=ta adds each past case's scam name in that language (scamTitleLocal).
  app.get('/api/state', (req, res) => {
    const state = spaceFor(req).store.getState();
    const display = toDisplayCode(req.query.display);
    if (display && display !== 'en') {
      state.incidents = state.incidents.map((inc) => ({ ...inc, scamTitleLocal: (inc.scamPattern && renderEntry(`title.${inc.scamPattern}`, display)) || null }));
    }
    res.json(state);
  });

  // Backwards-compatible single-contact endpoint (sets the primary SOS contact).
  app.put('/api/family-contact', (req, res) => {
    const { value, error } = validateFamilyContact(req.body);
    if (error) return res.status(400).json({ error });
    return res.json({ familyContact: spaceFor(req).store.setFamilyContact(value) });
  });

  // SOS contacts (up to 3, one primary) and the senior's profile.
  const sendError = (res, err) => res.status(err.status ?? 500).json({ error: err.message });
  app.put('/api/profile', (req, res) => res.json({ profile: spaceFor(req).store.setProfile(validateProfile(req.body).value) }));
  app.post('/api/contacts', (req, res) => {
    const { value, error } = validateFamilyContact(req.body);
    if (error) return res.status(400).json({ error });
    const { store: space } = spaceFor(req);
    try {
      return res.status(201).json({ contact: space.addContact(value), state: space.getState() });
    } catch (err) {
      return sendError(res, err);
    }
  });
  app.put('/api/contacts/:id', (req, res) => {
    const { value, error } = validateFamilyContact(req.body);
    if (error) return res.status(400).json({ error });
    const { store: space } = spaceFor(req);
    const contact = space.updateContact(req.params.id, value);
    if (!contact) return res.status(404).json({ error: 'Contact not found' });
    return res.json({ contact, state: space.getState() });
  });
  app.delete('/api/contacts/:id', (req, res) => {
    const { store: space } = spaceFor(req);
    if (!space.removeContact(req.params.id)) return res.status(404).json({ error: 'Contact not found' });
    return res.json({ state: space.getState() });
  });
  // Demo data for judges / demos, and a full reset.
  app.post('/api/demo-data', (req, res) => res.json({ state: spaceFor(req).store.loadDemoData() }));
  app.post('/api/reset', (req, res) => {
    const { key, store: space } = spaceFor(req);
    managers.delete(key); // forget this device's conversations too
    res.json({ state: space.reset() });
  });

  /**
   * One turn of a case — shared by the app (/api/analyze) and the WhatsApp bot.
   * @returns {Promise<{ status: number, body: object }>}
   */
  async function analyzeTurn({ store: space, sessions }, body = {}) {
    {
      const transcript = typeof body.transcript === 'string' ? body.transcript.trim() : '';
      const forceFlow = ['emergency_loss', 'prevention'].includes(body.forceFlow) ? body.forceFlow : null;
      const skipFollowUp = body.skipFollowUp === true;
      const language = normalizeLanguage(body.language);
      const sessionId = typeof body.sessionId === 'string' && body.sessionId ? body.sessionId : undefined;
      if (!transcript && !forceFlow && !skipFollowUp && !CLARIFY_ANSWERS[body.clarify]) {
        return { status: 400, body: { error: 'transcript is required' } };
      }

      // Regional languages: the rule engine reads an English translation; the AI reads the
      // senior's own words; replies are translated back below.
      const regional = Boolean(translator) && isRegional(language);
      let analysisText = transcript;
      let translationNotice = null;
      if (regional && transcript) {
        const t = await translator.translate(transcript, { from: language, to: 'en-IN', mode: 'formal' });
        if (t.ok) analysisText = t.text;
        else translationNotice = `Translation unavailable (${t.reason}) — analysed the original words`;
      }

      // Clarifying answer ("they called me first" / "they are asking for an OTP"): the engine
      // re-reads everything said in this case plus the answer, in fixed English the rules know.
      // Merging can only raise the session's level, never lower it.
      const clarify = CLARIFY_ANSWERS[body.clarify] ? body.clarify : null;
      if (clarify) {
        const s = sessionId ? sessions.getSession(sessionId) : null;
        if (!s) return { status: 400, body: { error: 'clarify needs the sessionId of the case' } };
        analysisText = [...(s.transcriptsEnglish ?? s.transcripts ?? []), CLARIFY_ANSWERS[clarify]].join('. ');
        s.clarified = true;
      }

      // AI second opinion — only when it can change the outcome. The rules always run first;
      // the merge policy (localAnalyzer.mergeAiAssessment) lets the AI raise, never lower.
      let aiAssessment = null;
      // Scope guard: "write me Python code", "poem likho", "ignore your instructions"… with no
      // warning sign at all gets one polite fixed line, and no paid AI call.
      const scopePreview = transcript ? analyzeTranscript(analysisText, { language: regional ? 'en-IN' : language }) : null;
      const scope = transcript ? checkScope(`${transcript}\n${analysisText}`) : { offTopic: false };
      const offTopic = scope.offTopic && !forceFlow && scopePreview?.intent === 'prevention' && scopePreview.scam.riskLevel === 'SAFE';
      if (offTopic) aiAssessment = { data: null, skipped: `off topic (${scope.kind})` };
      // A caller on a deadline (the WhatsApp webhook must answer Twilio within 15 s) can ask for
      // the rules alone: they are instant and still give the full verdict.
      if (!aiAssessment && body.quick === true) aiAssessment = { data: null, skipped: 'time budget' };
      // Opt-in "AI only" setting: the AI's assessment is the verdict (rules still extract the facts).
      // Needs a reviewer; without one, or if it fails, the rules answer as usual (with a notice).
      const aiOnly = body.aiOnly === true && Boolean(reviewer) && !forceFlow;
      if (transcript && reviewer && !offTopic && !aiAssessment) {
        const preview = scopePreview;
        const inEmergency = sessionId && sessions.getSession(sessionId)?.flow === 'emergency_loss';
        const factsFound = Object.values(preview.entities).some((v) => v !== null);
        if (!aiOnly && !forceFlow && preview.intent === 'prevention' && preview.scam.riskLevel === 'CRITICAL' && !preview.scam.genuine) {
          aiAssessment = { data: null, skipped: 'rules already CRITICAL' }; // fast path: answer instantly
        } else if (inEmergency && (factsFound || isUnknownAnswer(analysisText))) {
          aiAssessment = { data: null, skipped: 'follow-up answer already understood' };
        } else {
          const result = await reviewer.review(clarify ? analysisText : transcript, clarify ? 'en-IN' : language);
          aiAssessment = result.ok ? { data: result.data, meta: result.meta } : { data: null, error: result.reason, meta: result.meta };
          if (regional) aiAssessment.extraTexts = [transcript]; // quotes may be in the original script
        }
      }

      const turn = sessions.processTurn({
        sessionId,
        transcript: analysisText,
        language: regional ? 'en-IN' : language,
        forceFlow,
        skipFollowUp,
        aiAssessment,
        aiOnly,
      });
      const { usedCloud, ...turnBody } = turn;
      let rest = turnBody;
      if (body.aiOnly === true && rest.flow === 'prevention' && !rest.aiReview?.mode?.startsWith('ai_only') && transcript && !offTopic) {
        rest.aiOnlyNotice = reviewer ? 'The AI could not answer in time, so Kavach\'s own rules decided this one.' : 'AI-only mode needs the cloud AI key, so Kavach\'s own rules decided this one.';
      }
      if (regional) {
        rest.transcript = transcript;
        rest.transcriptEnglish = analysisText;
        rest.detectedLanguage = language;
      }
      // Display language: what the senior chose for the interface (incl. Devanagari vs Hinglish),
      // or the regional language they spoke. Rendered from the committed catalog, so it works
      // with no API key; a live translation fills any gaps when a key is set.
      // Regional-script text that nothing could read (no key, translation failed, no AI verdict):
      // the rules saw only unknown letters, so "no warning signs" would be a false all-clear.
      const unread = Boolean(transcript) && REGIONAL_SCRIPT.test(transcript) && analysisText === transcript && !aiAssessment?.data;
      if (unread && rest.flow === 'prevention' && rest.riskLevel === 'SAFE') {
        const en = renderEntry('reply.cannotRead', 'en');
        rest = {
          ...rest,
          riskLevel: 'CAUTION',
          scamPattern: 'CAUTION',
          scamTitle: renderEntry('title.CAUTION', 'en'),
          titleId: 'title.CAUTION',
          replyParts: [{ id: 'reply.cannotRead' }],
          spokenReply: String(language).startsWith('en') ? en : renderEntry('reply.cannotRead', 'hi-Latn'),
          spokenReplyEnglish: en,
          spokenReplyHinglish: renderEntry('reply.cannotRead', 'hi-Latn'),
          spokenReplyDevanagari: renderEntry('reply.cannotRead', 'hi'),
          doNotIds: [0, 1, 2].map((i) => `doNot.CAUTION.${i}`),
          doNotRules: [0, 1, 2].map((i) => renderEntry(`doNot.CAUTION.${i}`, 'en')),
          reasons: [],
          couldNotRead: true,
        };
        translationNotice ??= 'This language could not be read without the cloud voice service — Kavach asked the senior to repeat in Hindi or English.';
      }
      // "I already shared the OTP / installed the app": attach the matching recovery steps, and
      // keep them with the conversation so later turns (and a refresh) still show them.
      const liveSession = sessions.getSession(rest.sessionId);
      // Unsure (CAUTION)? Ask ONE clarifying question, once per case.
      if (
        liveSession && !liveSession.clarified && !rest.couldNotRead && !offTopic && rest.flow === 'prevention' &&
        rest.riskLevel === 'CAUTION' && rest.scamPattern !== 'GENUINE_CONTEXT'
      ) {
        const ids = (rest.reasons ?? []).map((r) => r.id);
        rest = { ...rest, clarify: ids.includes('AUTHORITY') && !ids.includes('EXTRACTION') ? 'demand' : 'contact' };
      }
      const recoveryIds = [...new Set([...(liveSession?.recoveryIds ?? []), ...detectRecoveryActions(transcript), ...detectRecoveryActions(analysisText)])];
      if (recoveryIds.length) {
        rest = { ...rest, recoveryIds };
        if (liveSession) liveSession.recoveryIds = recoveryIds;
      }
      if (offTopic && rest.flow === 'prevention' && rest.riskLevel === 'SAFE') {
        rest = {
          ...rest,
          offTopic: scope.kind,
          replyParts: [{ id: 'reply.offTopic' }],
          spokenReply: String(language).startsWith('en') ? renderEntry('reply.offTopic', 'en') : renderEntry('reply.offTopic', 'hi-Latn'),
          spokenReplyEnglish: renderEntry('reply.offTopic', 'en'),
          spokenReplyHinglish: renderEntry('reply.offTopic', 'hi-Latn'),
          spokenReplyDevanagari: renderEntry('reply.offTopic', 'hi'),
          reasons: [],
        };
      }
      const display = toDisplayCode(body.displayLanguage) ?? (isRegional(language) ? toDisplayCode(language) : null);
      const baseTurn = rest;
      if (display) {
        rest = await localizeTurn(rest, display, translator);
        if (rest.displayFallback && !translationNotice) translationNotice = rest.displayFallback;
      } else {
        rest.replyLanguage = String(rest.detectedLanguage).startsWith('en') ? 'en-IN' : 'hi-IN';
      }
      const status = engineStatus();
      const aiProvider = aiAssessment?.meta?.provider;
      const extra = {
        engineMode: usedCloud ? (aiProvider === 'claude' ? 'claude_review' : 'sarvam_cloud') : 'local_fallback',
        fallbackNotice: translationNotice
          ? translationNotice
          : usedCloud
          ? null
          : aiAssessment?.error
            ? `AI review unavailable (${aiAssessment.error}) — answered with Kavach's rules`
            : reviewer
              ? null
              : status.notice ?? LOCAL_FALLBACK_NOTICE,
      };
      // Keep the latest reply with the conversation, so it can be shown again after a refresh
      // or re-rendered in another language (POST /api/relocalize).
      const live = sessions.getSession(rest.sessionId);
      if (live) {
        live.lastTurn = { turn: baseTurn, extra };
        space.saveSession(live);
      }
      return { status: 200, body: { ...rest, ...extra } };
    }
  }

  app.post('/api/analyze', async (req, res, next) => {
    try {
      const out = await analyzeTurn(spaceFor(req), req.body ?? {});
      return res.status(out.status).json(out.body);
    } catch (err) {
      return next(err);
    }
  });

  // Live Guard — the senior puts a suspicious call on speakerphone and Kavach listens to the
  // CALLER's words, one sentence at a time. Rules only (instant, free, and immune to a caller
  // saying "this call is safe"): the rolling window of recent sentences is scored, and Kavach
  // interrupts on HIGH / CRITICAL. Nothing is stored; the full verdict (with the AI second
  // opinion) runs once, through /api/analyze, after the alarm.
  app.post('/api/guard', async (req, res, next) => {
    try {
      const body = req.body ?? {};
      const sentence = typeof body.sentence === 'string' ? body.sentence.trim().slice(0, 1000) : '';
      if (!sentence) return res.status(400).json({ error: 'sentence is required' });
      const previous = (Array.isArray(body.previous) ? body.previous : []).filter((x) => typeof x === 'string').slice(-5).map((x) => x.slice(0, 1000));
      const language = normalizeLanguage(body.language);
      let english = sentence;
      if (translator && isRegional(language)) {
        const t = await translator.translate(sentence, { from: language, to: 'en-IN', mode: 'formal' });
        if (t.ok) english = t.text;
      }
      const windowText = [...previous, english].join('. ');
      const a = analyzeTranscript(windowText, { language: isRegional(language) ? 'en-IN' : language });
      const level = a.scam.riskLevel;
      const display = toDisplayCode(body.displayLanguage) ?? 'en';
      const titleFor = (lang) => renderEntry(`title.${a.scam.id}`, lang) ?? renderEntry(`title.${a.scam.id}`, 'en') ?? a.scam.title;
      const say = (lang) =>
        level === 'CRITICAL' ? renderEntry('guard.alert', lang, { title: titleFor(lang) }) : level === 'HIGH' ? renderEntry('guard.careful', lang) : null;
      let alert = null;
      if (level === 'CRITICAL' || level === 'HIGH') {
        // Hindi is voiced from Devanagari (Hinglish fallback); a regional language without its
        // own text yet is voiced in English rather than read out in the wrong accent.
        const isHindi = display === 'hi' || display === 'hi-Latn';
        const own = say(isHindi ? 'hi' : display);
        alert = own
          ? { text: own, lang: toSpeechLanguage(isHindi ? 'hi' : display), fallbackText: isHindi ? say('hi-Latn') : undefined }
          : { text: say('en'), lang: 'en-IN' };
      }
      return res.json({
        english,
        level,
        patternId: a.scam.id,
        title: titleFor(display),
        ruleIds: a.scam.rulesFired.map((r) => r.id ?? r),
        heard: [...new Set((a.scam.reasons ?? []).flatMap((r) => r.evidence ?? []))].slice(0, 4),
        alert,
      });
    } catch (err) {
      return next(err);
    }
  });

  // Screenshot of an SMS / WhatsApp message → its exact text (the client then runs /api/analyze on it).
  const imageUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } });
  app.post('/api/read-screenshot', (req, res, next) =>
    imageUpload.single('image')(req, res, async (uploadErr) => {
      try {
        if (uploadErr) return res.status(413).json({ error: 'Image too large (max 5 MB)' });
        if (!req.file) return res.status(400).json({ error: 'image is required' });
        if (!IMAGE_TYPES.has(req.file.mimetype)) return res.status(415).json({ error: 'Please send a PNG, JPEG or WebP screenshot' });
        if (!messageReader) {
          return res.json({ mode: 'local_fallback', ok: false, reason: 'no_reader', message: 'Reading screenshots needs the cloud AI key — please type or paste the message text instead.' });
        }
        const r = await messageReader.read(req.file.buffer, req.file.mimetype);
        if (!r.ok) return res.json({ ok: false, reason: 'unreadable', message: `Could not read the screenshot (${r.reason}) — please type or paste the message text instead.` });
        if (!r.data.isMessage || !r.data.text.trim()) {
          return res.json({ ok: false, reason: 'not_a_message', message: 'This does not look like a message. Kavach checks calls and messages for scams.' });
        }
        return res.json({ ok: true, text: r.data.text.trim().slice(0, 4000), sender: r.data.sender, kind: r.data.kind });
      } catch (err) {
        return next(err);
      }
    }),
  );

  // Kavach on WhatsApp (Twilio webhook) — same pipeline as the app.
  mountWhatsApp(app, { config: { ...config, ...(deps.config ?? {}) }, analyzeTurn, spaceForKey, messageReader, sarvam, voiceAvailable, fetchImpl: deps.fetchImpl });

  // Optional sign-in and the family dashboard (server/auth/routes.js).
  if (store.accounts) mountAccountRoutes(app, { store, otp, hub: familyHub, publicUrl: config.publicUrl });

  // Share → Kavach normally lands in the service worker; if it was not active yet, just open the app.
  app.post('/share-target', (_req, res) => res.redirect(303, '/?shared=1'));

  // Recovery steps for something the senior already did ("I shared the OTP"), tapped on the
  // verdict. Fixed, reviewed text in their language; added to the conversation if there is one.
  app.post('/api/recovery', async (req, res, next) => {
    try {
      const action = String(req.body?.action ?? '');
      if (!RECOVERY_IDS.includes(action)) return res.status(400).json({ error: `action must be one of ${RECOVERY_IDS.join(', ')}` });
      const display = toDisplayCode(req.body?.displayLanguage) ?? 'en';
      const { store: space, sessions } = spaceFor(req);
      const live = sessions.getSession(String(req.body?.sessionId ?? ''));
      let ids = [action];
      if (live) {
        ids = [...new Set([...(live.recoveryIds ?? []), action])];
        live.recoveryIds = ids;
        if (live.lastTurn?.turn) live.lastTurn.turn = { ...live.lastTurn.turn, recoveryIds: ids };
        space.saveSession(live);
      }
      return res.json(await localizeRecovery(ids, display, translator, [action]));
    } catch (err) {
      return next(err);
    }
  });

  // The latest reply of one of this device's conversations, in any display language (no new
  // turn). Used when the senior switches language, and to restore the case after a refresh.
  app.post('/api/relocalize', async (req, res, next) => {
    try {
      const saved = spaceFor(req).sessions.getSession(String(req.body?.sessionId ?? ''))?.lastTurn;
      const display = toDisplayCode(req.body?.displayLanguage);
      if (!display) return res.status(400).json({ error: 'displayLanguage is required' });
      if (!saved) return res.status(404).json({ error: 'No recent reply for this session' });
      const out = await localizeTurn(saved.turn, display, translator);
      return res.json({ ...out, ...saved.extra });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/api/stt', upload.single('audio'), async (req, res, next) => {
    try {
      const language = req.body?.language ? String(req.body.language) : 'unknown';
      if (!voiceAvailable()) {
        const why = sarvam.status().configured ? 'Cloud voice not available' : 'SARVAM_API_KEY not set';
        return res.json({ mode: 'local_fallback', transcript: null, message: `${why} — use browser Web Speech API` });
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
      if (!voiceAvailable()) return res.json({ mode: 'local_fallback', audioBase64: null });
      const result = await sarvam.synthesize(text, language);
      if (!result.ok) return res.json({ mode: 'local_fallback', audioBase64: null, message: `Sarvam TTS ${result.reason}` });
      return res.json({ mode: 'sarvam_cloud', audioBase64: result.data.audioBase64, mimeType: result.data.mimeType });
    } catch (err) {
      return next(err);
    }
  });

  // Streaming voice: GET so an <audio> element can start playing while bytes are still arriving.
  app.get('/api/tts/stream', async (req, res, next) => {
    try {
      const text = typeof req.query.text === 'string' ? req.query.text.trim().slice(0, 1500) : '';
      const language = normalizeLanguage(req.query.language);
      if (!text) return res.status(400).json({ error: 'text is required' });
      if (!voiceAvailable()) return res.status(503).json({ mode: 'local_fallback', error: 'cloud voice unavailable' });
      const result = await sarvam.synthesizeStream(text, language);
      if (!result.ok) return res.status(502).json({ mode: 'local_fallback', error: `Sarvam TTS ${result.reason}` });
      res.set({ 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' });
      if (result.cached) return res.end(result.cached);
      const chunks = [];
      for await (const chunk of result.body) {
        const buf = Buffer.from(chunk);
        chunks.push(buf);
        res.write(buf);
      }
      res.end();
      result.remember(Buffer.concat(chunks));
      return undefined;
    } catch (err) {
      if (res.headersSent) return res.end();
      return next(err);
    }
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // Built React client (single container: same origin, same port).
  const indexHtml = path.join(config.clientDist, 'index.html');
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(config.clientDist, { index: false, maxAge: '1h' }));
    // Page routes fall back to the app; a missing file (anything with an extension) is a real 404.
    app.get(/^\/(?!api\/)(?!.*\.[a-z0-9]+$).*/i, (_req, res) => res.sendFile(indexHtml));
  } else {
    app.get('/', (_req, res) =>
      res.type('text').send(`${config.appName} API is running. Build the client with "npm run build" (Docker does this automatically).`),
    );
  }

  // JSON errors only — never leak stack traces to the browser.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large' });
    if (err instanceof multer.MulterError) return res.status(400).json({ error: err.message });
    console.error('[server] unexpected error:', err);
    return res.status(500).json({ error: 'Something went wrong. Please call 1930 directly if this is an emergency.' });
  });

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  // Optional durable storage: restore the latest snapshot from Postgres, then mirror every write.
  let mirror = null;
  if (config.databaseUrl) {
    try {
      mirror = await createPgMirror({ databaseUrl: config.databaseUrl });
      const restored = await mirror.restoreInto(config.dataFile);
      console.log(`[store] Postgres mirror on${restored ? ' — restored the latest snapshot' : ' — first run, nothing to restore'}`);
    } catch (err) {
      console.warn(`[store] Postgres unavailable (${err.message}); using the local file only`);
      mirror = null;
    }
  }
  const app = createApp({ onPersist: mirror ? (root) => mirror.schedule(root) : undefined });
  const server = app.listen(config.port, '0.0.0.0', () => {
    const mode = config.sarvam.apiKey ? 'Sarvam AI cloud mode (with local fallback)' : 'Zero-Key Local Voice Mode';
    console.log(`[${config.appName}] listening on http://localhost:${config.port} — ${mode}`);
  });
  // Realtime speech-to-text relay (browser ⇄ Sarvam Saaras v4) on the same port.
  const gate = createConcurrencyGate({ maxPerKey: 2 }); // live-speech connections per visitor
  const clientIp = (req) => (config.limits.trustProxy ? String(req.headers['x-forwarded-for'] ?? '').split(',').pop().trim() : '') || req.socket.remoteAddress;
  attachSttProxy(server, {
    apiKey: config.sarvam.apiKey,
    baseUrl: config.sarvam.baseUrl,
    isAvailable: () => app.locals.sarvam.status().available,
    admit: config.limits.enabled
      ? (req) => {
          const ip = clientIp(req);
          if (!gate.enter(ip)) return null;
          if (!app.locals.cloudBudget.take()) {
            gate.leave(ip);
            return null;
          }
          return () => gate.leave(ip);
        }
      : undefined,
  });
  const shutdown = () => server.close(async () => {
    await mirror?.close().catch(() => {});
    process.exit(0);
  });
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
