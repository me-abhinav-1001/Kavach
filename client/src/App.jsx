import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, MessageSquareQuote, Undo2 } from 'lucide-react';
import HeaderBar from './components/HeaderBar.jsx';
import LanguageSheet from './components/LanguageSheet.jsx';
import VoiceConsole from './components/VoiceConsole.jsx';
import { HowItWorks, QuickActions, SetupCard, TrustStrip } from './components/HomeCards.jsx';
import DemoPresets from './components/DemoPresets.jsx';
import VerdictCard from './components/VerdictCard.jsx';
import FollowUpCard from './components/FollowUpCard.jsx';
import FreezePacket from './components/FreezePacket.jsx';
import ActionBar from './components/ActionBar.jsx';
import { RecoveryCard } from './components/Recovery.jsx';
import { MessageCheckPanel, MessageEntry } from './components/MessageCheck.jsx';
import { DrillEntry, DrillPanel } from './components/Drills.jsx';
import { readSharedItem } from './lib/share.js';
import SettingsDrawer from './components/SettingsDrawer.jsx';
import { useVoiceIO } from './hooks/useVoiceIO.js';
import { useLiveGuard } from './hooks/useLiveGuard.js';
import { GuardEntry, HangUpTakeover, LiveGuardPanel, playAlarm } from './components/LiveGuard.jsx';
import { api, onAuthChange } from './lib/api.js';
import { getPref } from './lib/prefs.js';

/**
 * The conversation currently on screen, so a refresh brings it back. A refresh (or back /
 * forward) always restores it; opening Kavach afresh restores it only if it was active in the
 * last 30 minutes — a senior opening the app days later should start at home, not at an old case.
 */
const CASE_KEY = 'kavach.case';
const RESTORE_WINDOW_MS = 30 * 60 * 1000;
const readCase = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(CASE_KEY) ?? 'null');
    if (!saved?.id) return null;
    const nav = performance.getEntriesByType?.('navigation')?.[0]?.type;
    const reopened = nav === 'reload' || nav === 'back_forward';
    return reopened || Date.now() - saved.at < RESTORE_WINDOW_MS ? saved.id : null;
  } catch {
    return null;
  }
};
const rememberCase = (sessionId) => {
  try {
    if (sessionId) localStorage.setItem(CASE_KEY, JSON.stringify({ id: sessionId, at: Date.now() }));
    else localStorage.removeItem(CASE_KEY);
  } catch {
    /* private mode: the case just won't survive a refresh */
  }
};
import { codeFromSpeech, languageByCode, speechLanguageForText, tFor, useI18n } from './i18n/index.jsx';

export default function App() {
  const i18n = useI18n();
  const { t, base, display, setLanguage } = i18n;
  const [health, setHealth] = useState(null); // null = loading, undefined = unreachable
  const [appState, setAppState] = useState({ profile: {}, contacts: [], incidents: [], setupComplete: true });
  const [result, setResult] = useState(null);
  const [lastUtterance, setLastUtterance] = useState(null); // { text, language }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [drawer, setDrawer] = useState({ open: false, startWithAdd: false });
  const [langSheet, setLangSheet] = useState(false);
  const [toast, setToast] = useState(null);
  const [recoverySpeech, setRecoverySpeech] = useState(null); // voice for the latest tapped recovery plan
  const resultRef = useRef(null);

  const voice = useVoiceIO({ cloudMode: health?.mode === 'sarvam_cloud', t });
  const guard = useLiveGuard({ cloudMode: health?.mode === 'sarvam_cloud' });
  const [guardView, setGuardView] = useState(null);
  const [takeover, setTakeover] = useState(null);
  const [clarifyUnsure, setClarifyUnsure] = useState(false);
  const [messageView, setMessageView] = useState(null);
  const [drillOpen, setDrillOpen] = useState(false); // { initial } while "Check a message" is open // { title } — full-screen "HANG UP NOW" // { level, heard: [{id, text, english, level}] } while Live Guard is open
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  const latestResult = useRef(null);
  latestResult.current = result;
  const i18nRef = useRef(i18n);
  i18nRef.current = i18n;

  const refreshState = useCallback(() => api.state(i18nRef.current.display).then(setAppState).catch(() => {}), []);
  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth(undefined));
  }, []);
  // Reload saved state when the language changes, so past cases are named in that language.
  useEffect(() => {
    refreshState();
  }, [refreshState, i18n.display]);

  useEffect(() => {
    if (!toast) return undefined;
    const id = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(id);
  }, [toast]);

  /** Speaks a reply exactly as the server rendered it for the senior's language. */
  const speakReply = (res) => {
    const v = voiceRef.current;
    if (res.speech?.text) return v.speak(res.speech.text, res.speech.lang, { fallbackText: res.speech.fallbackText });
    return v.speak(res.spokenReply, String(res.detectedLanguage).startsWith('en') ? 'en-IN' : 'hi-IN');
  };

  /** Display code for a reply: the language spoken (Hindi in the chosen script), else the UI language. */
  const displayFor = (speech) => {
    const code = codeFromSpeech(speech);
    if (!code) return i18nRef.current.display;
    if (code === 'hi') return i18nRef.current.display === 'hi-Latn' ? 'hi-Latn' : 'hi';
    return code;
  };

  const listenFor = (sessionId) =>
    voiceRef.current.startListening(i18nRef.current.speech, (text, meta) =>
      analyzeRef.current({ transcript: text, language: meta?.language, sessionId, fromVoice: true }),
    );

  /** Single entry point for speech, typed text, quick actions, presets, escalation and skip. */
  const analyze = useCallback(
    async ({ transcript = '', shownText, forceFlow = null, skipFollowUp = false, continueSession = false, newSession = false, language, sessionId: explicitSession, fromVoice = false, heardOnCall = false, fromMessage = false, clarify = null }) => {
      setBusy(true);
      setError(null);
      voice.stopSpeaking();
      const speechLang = language ?? (transcript ? speechLanguageForText(transcript, base) : i18n.speech);
      // Typed text in a regional script switches the interface just like speech does.
      const typedRegional = !fromVoice && Boolean(transcript) && !['hi', 'en'].includes(codeFromSpeech(speechLang));
      const followsSpeech = fromVoice || typedRegional;
      const displayLanguage = followsSpeech ? displayFor(speechLang) : display;
      const sessionId = explicitSession ?? (!newSession && (continueSession || result?.needsFollowUp) ? result?.sessionId : undefined);

      // Speaking in another language switches the interface too (with an undo).
      const spokenCode = followsSpeech ? codeFromSpeech(speechLang) : null;
      if (spokenCode && spokenCode !== base) {
        setToast({ type: 'language', code: spokenCode, undo: base });
        setLanguage(spokenCode);
      }

      // If the AI review takes a moment, say so in the senior's language instead of a silent gap.
      const fillerCode = displayLanguage === 'hi-Latn' ? 'hi' : displayLanguage;
      const fillerTimer = fromVoice
        ? setTimeout(() => voiceRef.current.speak(tFor(fillerCode, 'voice.filler'), languageByCode(fillerCode === 'hi-Latn' ? 'hi' : fillerCode).speech, { fallbackText: tFor('hi-Latn', 'voice.filler') }), 1300)
        : null;
      try {
        const res = await api.analyze({ sessionId, transcript, language: speechLang, displayLanguage, forceFlow, skipFollowUp, clarify, aiOnly: getPref('aiOnly') === 'on' });
        clearTimeout(fillerTimer);
        setRecoverySpeech(null);
        setClarifyUnsure(false);
        setResult(res);
        if (transcript && !clarify) setLastUtterance({ text: shownText ?? transcript, language: res.detectedLanguage, heardOnCall, fromMessage });
        const spoken = speakReply(res);
        // Hands-free follow-up: after Kavach asks its question aloud, listen for the answer.
        if (fromVoice && res.needsFollowUp && voiceRef.current.sttEngine !== 'none') {
          Promise.resolve(spoken).then(() => {
            const latest = latestResult.current;
            if (latest?.sessionId === res.sessionId && latest.needsFollowUp && !voiceRef.current.listening) listenFor(res.sessionId);
          });
        }
        refreshState();
        requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      } catch (err) {
        setError(err.status === 429 ? err.message : t('error.server'));
      } finally {
        clearTimeout(fillerTimer);
        setBusy(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, display, i18n.speech, result, voice, refreshState, t, setLanguage],
  );
  const analyzeRef = useRef(analyze);
  analyzeRef.current = analyze;

  // The case on screen survives a refresh: remember its conversation, and on load ask the
  // server for its latest reply (in the current language). Silent — nothing is spoken again.
  useEffect(() => {
    if (result?.sessionId) rememberCase(result.sessionId);
  }, [result]);
  useEffect(() => {
    const saved = readCase();
    if (!saved) return;
    api
      .relocalize(saved, i18nRef.current.display)
      .then((res) => {
        if (latestResult.current) return; // the senior already started something new
        setResult(res);
        if (res.transcript) setLastUtterance({ text: res.transcript, language: res.detectedLanguage });
      })
      .catch(() => rememberCase(null)); // gone (e.g. data removed) → start fresh
  }, []);

  // Signing in or out switches to the account's (or this device's) space: reload what is shown.
  useEffect(() => onAuthChange(() => refreshState()), [refreshState]);

  // Share → Kavach from WhatsApp / Messages (installed app): open the message check with it.
  useEffect(() => {
    readSharedItem().then((shared) => shared && setMessageView({ initial: shared }));
  }, []);

  // Switching language with a result on screen re-renders that reply in the new language.
  useEffect(() => {
    const current = latestResult.current;
    if (!current?.sessionId || busy || current.replyLanguage === display) return;
    let cancelled = false;
    api
      .relocalize(current.sessionId, display)
      .then((res) => {
        // Only if nothing newer arrived meanwhile.
        if (!cancelled && latestResult.current === current) setResult(res);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [display]);

  const onMicPress = () => {
    if (voice.listening) return voice.stopListening();
    return listenFor(result?.needsFollowUp ? result.sessionId : undefined);
  };

  const reset = () => {
    setRecoverySpeech(null);
    voice.stopSpeaking();
    voice.stopListening();
    voice.resetLanguage(); // a new case starts with automatic language detection again
    rememberCase(null);
    setResult(null);
    setLastUtterance(null);
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const runPreset = (preset) => {
    const continues = Boolean(preset.continuesSession);
    analyze({ transcript: preset.text, language: preset.language, continueSession: continues, newSession: !continues });
  };
  const moneyLost = () => analyze({ transcript: t('quick.lostUtterance'), language: i18n.speech, forceFlow: 'emergency_loss', newSession: true });
  const escalate = () => analyze({ transcript: t('quick.lostUtterance'), language: i18n.speech, forceFlow: 'emergency_loss', continueSession: true });
  const skip = () => analyze({ transcript: '', skipFollowUp: true, continueSession: true });
  // Sends a phrase the engine always understands; the senior sees the label in their language.
  const dontKnow = () => analyze({ transcript: tFor('en', 'followup.dontKnow'), shownText: t('followup.dontKnow'), language: 'en-IN', continueSession: true });
  const replay = () => result && speakReply(result);
  /** The answer to Kavach's one clarifying question; "not sure" means: treat it as unsafe. */
  const answerClarify = (id) => {
    if (id === 'unsure') {
      setClarifyUnsure(true);
      const code = i18nRef.current.display === 'hi-Latn' ? 'hi' : i18nRef.current.display;
      voiceRef.current.speak(tFor(code, 'clarify.unsureNote'), languageByCode(code).speech, { fallbackText: tFor('hi-Latn', 'clarify.unsureNote') });
      return;
    }
    analyze({ transcript: t(`clarify.answer.${id}`), clarify: id, continueSession: true, language: i18n.speech });
  };
  /** Lets the senior hear the new voice speed straight away. */
  const previewVoice = () => {
    const code = i18nRef.current.display === 'hi-Latn' ? 'hi' : i18nRef.current.display;
    voiceRef.current.speak(tFor(code, 'comfort.preview'), languageByCode(code).speech, { fallbackText: tFor('hi-Latn', 'comfort.preview') });
  };

  // ---------------------------------------------------------------------------
  // Live Guard: listen to the caller on speakerphone, warn the moment a scam shows.
  // ---------------------------------------------------------------------------
  const guardRef = useRef({ heard: [], level: 'SAFE', alerted: 'SAFE', ending: false });
  const RANK = { SAFE: 0, CAUTION: 1, HIGH: 2, CRITICAL: 3 };
  const onGuardSentence = async (text, meta) => {
    const g = guardRef.current;
    if (g.ending) return;
    const entry = { id: `${Date.now()}-${g.heard.length}`, text, english: text, level: 'SAFE' };
    g.heard = [...g.heard, entry];
    setGuardView({ level: g.level, heard: g.heard });
    let res;
    try {
      res = await api.guard({ sentence: text, previous: g.heard.slice(0, -1).slice(-5).map((h) => h.english), language: meta?.language, displayLanguage: i18nRef.current.display });
    } catch {
      return; // a missed check is retried with the next sentence (the window carries it)
    }
    entry.english = res.english;
    entry.level = res.level;
    if (RANK[res.level] > RANK[g.level]) g.level = res.level;
    setGuardView({ level: g.level, heard: [...g.heard] });
    if (!res.alert || RANK[res.level] <= RANK[g.alerted]) return;
    g.alerted = res.level;
    playAlarm();
    guard.mutedRef.current = true; // don't hear our own warning
    const critical = res.level === 'CRITICAL';
    if (critical) {
      setTakeover({ title: res.title });
      setTimeout(() => setTakeover(null), 6000);
      g.ending = true;
      demoTimers.current.forEach(clearTimeout);
      guard.stop();
    }
    await voiceRef.current.speak(res.alert.text, res.alert.lang, { fallbackText: res.alert.fallbackText });
    guard.mutedRef.current = false;
    if (critical) {
      // The full verdict (AI second opinion, family WhatsApp, recovery steps) on everything heard.
      const heardText = g.heard.map((h) => h.text).join('. ');
      setGuardView(null);
      analyzeRef.current({ transcript: heardText, language: meta?.language, newSession: true, heardOnCall: true });
    }
  };
  const startGuard = () => {
    voice.stopSpeaking();
    voice.stopListening();
    guardRef.current = { heard: [], level: 'SAFE', alerted: 'SAFE', ending: false };
    setResult(null);
    setGuardView({ level: 'SAFE', heard: [] });
    guard.start(i18n.speech, (text, meta) => onGuardSentence(text, meta));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  /** A scripted "Mumbai Police" call, one sentence every few seconds, through the same checks. */
  const GUARD_DEMO = [
    'Namaste, main Mumbai Police cyber cell se Inspector Sharma bol raha hoon.',
    'Aapke Aadhaar card se ek parcel book hua hai jismein drugs mile hain.',
    'Aapke naam par arrest warrant hai. Yeh call disconnect mat kijiye aur kisi ko mat bataiye.',
    'Verification ke liye 50,000 rupaye is account mein transfer kariye.',
  ];
  const demoTimers = useRef([]);
  const startGuardDemo = () => {
    voice.stopSpeaking();
    guardRef.current = { heard: [], level: 'SAFE', alerted: 'SAFE', ending: false, demo: true };
    setResult(null);
    setGuardView({ level: 'SAFE', heard: [] });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    demoTimers.current.forEach(clearTimeout);
    demoTimers.current = GUARD_DEMO.map((line, i) => setTimeout(() => onGuardSentence(line, { language: 'hi-IN' }), 1500 + i * 3500));
  };
  const stopGuard = () => {
    demoTimers.current.forEach(clearTimeout);
    guard.stop();
    const g = guardRef.current;
    setGuardView(null);
    // Something worth a look was heard: show the full verdict on it.
    if (g.heard.length && RANK[g.level] >= RANK.CAUTION) analyzeRef.current({ transcript: g.heard.map((h) => h.text).join('. '), newSession: true, heardOnCall: true });
  };

  /** "I already shared the OTP": fixed recovery steps in the senior's language, spoken aloud. */
  const recover = async (action) => {
    setBusy(true);
    setError(null);
    voice.stopSpeaking();
    try {
      const res = await api.recovery({ sessionId: result?.sessionId, action, displayLanguage: display });
      setResult((r) => (r ? { ...r, recovery: res.recovery } : r));
      setRecoverySpeech(res.speech);
      voiceRef.current.speak(res.speech.text, res.speech.lang, { fallbackText: res.speech.fallbackText });
      requestAnimationFrame(() => document.getElementById('recovery-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (err) {
      setError(err.status === 429 ? err.message : t('error.server'));
    } finally {
      setBusy(false);
    }
  };
  const replayRecovery = () => {
    const s = recoverySpeech;
    if (s) voiceRef.current.speak(s.text, s.lang, { fallbackText: s.fallbackText });
    else if (result?.recovery) voiceRef.current.speak([result.recovery.intro, ...result.recovery.plans.flatMap((p) => p.steps), result.recovery.moneyGone].join(' '), i18nRef.current.speech);
  };

  const withState = (fn) => async (...args) => {
    const res = await fn(...args);
    if (res?.state) setAppState(res.state);
    else refreshState();
    return res;
  };
  const actions = {
    addContact: withState((c) => api.addContact(c)),
    updateContact: withState((id, c) => api.updateContact(id, c)),
    deleteContact: withState((id) => api.deleteContact(id)),
    saveProfile: withState((p) => api.saveProfile(p)),
    loadDemo: withState(async () => {
      const res = await api.loadDemoData();
      setToast({ type: 'text', text: t('setup.demoLoaded') });
      return res;
    }),
    reset: withState(async () => {
      const res = await api.reset();
      reset(); // the case on screen belonged to the data just removed
      return res;
    }),
  };

  const followUp = result?.needsFollowUp;
  const isPacket = result?.flow === 'emergency_loss' && result?.actionPacket;
  const isVerdict = result && result.flow === 'prevention';
  const showActionBar = Boolean(result) && (followUp || isPacket || (isVerdict && result.riskLevel !== 'SAFE'));
  const consoleProps = { voice, busy, onMicPress, onSubmitText: (text) => analyze({ transcript: text }) };

  return (
    <div className={showActionBar ? 'min-h-screen pb-28 lg:pb-12' : 'min-h-screen pb-12'}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-xl focus:bg-white focus:px-4 focus:py-2">
        {t('skip')}
      </a>
      <HeaderBar onOpenLanguage={() => setLangSheet(true)} onOpenMenu={() => setDrawer({ open: true, startWithAdd: false })} onPreviewVoice={previewVoice} />
      {takeover && <HangUpTakeover title={takeover.title} onDismiss={() => setTakeover(null)} />}

      <main id="main" className="mx-auto max-w-6xl space-y-5 px-4 pt-5">
        {health === undefined && (
          <p role="alert" className="flex items-start gap-3 rounded-2xl bg-crimson-soft px-4 py-3 text-lg font-medium text-crimson-dark ring-1 ring-red-200">
            <AlertCircle aria-hidden className="mt-1 h-5 w-5 shrink-0" />
            {t('error.server')}
          </p>
        )}

        {guardView && <LiveGuardPanel guard={guard} level={guardView.level} heard={guardView.heard} onStop={stopGuard} />}

        {messageView && !result && (
          <MessageCheckPanel
            initial={messageView.initial}
            busy={busy}
            onClose={() => setMessageView(null)}
            onCheck={(text) => {
              setMessageView(null);
              analyze({ transcript: text, newSession: true, fromMessage: true });
            }}
          />
        )}

        {drillOpen && !result && <DrillPanel voice={voice} onClose={() => setDrillOpen(false)} />}

        {!result && !guardView && !messageView && !drillOpen && (
          <div className="stagger grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start">
            {/* On wide screens the explainer cards sit under the mic so both columns end together;
                on phones they keep their place at the end of the page. */}
            <div className="space-y-5">
              <VoiceConsole {...consoleProps} />
              <div className="hidden space-y-5 lg:block">
                <HowItWorks titleId="how-title-wide" />
                <TrustStrip />
              </div>
            </div>
            <div className="stagger space-y-5">
              <GuardEntry onStart={startGuard} onDemo={startGuardDemo} busy={busy || voice.listening} />
              <MessageEntry onOpen={() => setMessageView({ initial: null })} busy={busy || voice.listening} />
              {!appState.setupComplete && <SetupCard onAddContact={() => setDrawer({ open: true, startWithAdd: true })} onLoadDemo={actions.loadDemo} />}
              <QuickActions onSuspicious={onMicPress} onMoneyLost={moneyLost} busy={busy || voice.listening} />
              <DrillEntry onOpen={() => setDrillOpen(true)} busy={busy || voice.listening} />
              <div className="lg:hidden">
                <HowItWorks />
              </div>
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="flex items-start gap-3 rounded-2xl bg-crimson-soft px-4 py-3 text-lg font-medium text-crimson-dark ring-1 ring-red-200">
            <AlertCircle aria-hidden className="mt-1 h-5 w-5 shrink-0" />
            {error}
          </p>
        )}

        {result && lastUtterance && (
          <figure className="card flex animate-rise items-start gap-3 rounded-2xl px-4 py-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-indigo-100 text-indigo-700">
              <MessageSquareQuote aria-hidden className="h-5 w-5" />
            </span>
            <div>
              <figcaption className="text-sm font-semibold uppercase tracking-wide text-ink-muted">
                {lastUtterance.heardOnCall ? t('result.heardOnCall') : lastUtterance.fromMessage ? t('result.messageChecked') : t('result.youSaid')}
                {codeFromSpeech(lastUtterance.language) && ` · ${languageByCode(codeFromSpeech(lastUtterance.language)).native}`}
              </figcaption>
              <blockquote className="text-lg italic">“{lastUtterance.text}”</blockquote>
            </div>
          </figure>
        )}

        <div ref={resultRef} className="scroll-mt-24 space-y-5" aria-live="polite">
          {isVerdict && <VerdictCard result={result} onReplay={replay} speaking={voice.speaking} onEscalate={escalate} onReset={reset} onRecover={recover} onClarify={answerClarify} clarifyUnsure={clarifyUnsure} busy={busy} />}
          {result?.recovery && isVerdict && <RecoveryCard recovery={result.recovery} onPlay={replayRecovery} speaking={voice.speaking} />}
          {followUp && (
            <FollowUpCard result={result} onReplay={replay} speaking={voice.speaking} onSkip={skip} onDontKnow={dontKnow} busy={busy}>
              <VoiceConsole {...consoleProps} compact followUp />
            </FollowUpCard>
          )}
          {result?.recovery && !isVerdict && <RecoveryCard recovery={result.recovery} onPlay={replayRecovery} speaking={voice.speaking} />}
          {isPacket && !followUp && <FreezePacket result={result} onSpeak={(text, l, opts) => voice.speak(text, l, opts)} speaking={voice.speaking} onReplay={replay} onReset={reset} />}
          {result?.displayFallback && <p className="text-center text-sm text-ink-muted">{result.displayFallback}</p>}
        </div>

        {!result && !guardView && !messageView && !drillOpen && (
          <div className="lg:hidden">
            <TrustStrip />
          </div>
        )}

        <DemoPresets onRun={runPreset} busy={busy || voice.listening} canContinue={Boolean(followUp)} />

        <footer className="px-2 pt-2 text-center text-base text-ink-muted">
          <p>{t('footer.moneyLost')}</p>
          <p className="mt-1 text-sm">{t('about.disclaimer')}</p>
        </footer>
      </main>

      {showActionBar && <ActionBar result={result} onEscalate={escalate} onSkip={skip} busy={busy} />}

      {toast && (
        <div role="status" className="fixed inset-x-0 top-20 z-50 mx-auto flex w-fit max-w-[92vw] animate-rise items-center gap-3 rounded-full bg-gradient-to-br from-slate-800 to-slate-950 px-5 py-3 text-base font-semibold text-white shadow-xl">
          {toast.type === 'language' ? t('language.switched', { language: languageByCode(toast.code).native }) : toast.text}
          {toast.type === 'language' && (
            <button
              type="button"
              onClick={() => {
                setLanguage(toast.undo);
                setToast(null);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 hover:bg-white/25"
            >
              <Undo2 aria-hidden className="h-4 w-4" />
              {t('language.undo')}
            </button>
          )}
        </div>
      )}

      <LanguageSheet open={langSheet} onClose={() => setLangSheet(false)} />
      <SettingsDrawer
        open={drawer.open}
        startWithAdd={drawer.startWithAdd}
        onClose={() => setDrawer({ open: false, startWithAdd: false })}
        appState={appState}
        health={health}
        actions={actions}
        onPreviewVoice={previewVoice}
      />
    </div>
  );
}
