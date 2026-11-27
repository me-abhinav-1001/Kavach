import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, MessageSquareQuote } from 'lucide-react';
import HeaderBar from './components/HeaderBar.jsx';
import VoiceConsole from './components/VoiceConsole.jsx';
import DemoPresets from './components/DemoPresets.jsx';
import VerdictCard from './components/VerdictCard.jsx';
import FollowUpCard from './components/FollowUpCard.jsx';
import FreezePacket from './components/FreezePacket.jsx';
import FamilyDrawer from './components/FamilyDrawer.jsx';
import { useVoiceIO } from './hooks/useVoiceIO.js';
import { api } from './lib/api.js';
import { pick } from './lib/ui.js';
import { HELPLINE } from './config.js';

const LANG_KEY = 'kavach.lang';
const readLang = () => {
  try {
    return localStorage.getItem(LANG_KEY) === 'en-IN' ? 'en-IN' : 'hi-IN';
  } catch {
    return 'hi-IN';
  }
};
const replyLang = (result, fallback) => (String(result?.detectedLanguage ?? fallback).startsWith('en') ? 'en-IN' : 'hi-IN');

export default function App() {
  const [lang, setLang] = useState(readLang);
  const [health, setHealth] = useState(null); // null = loading, undefined = unreachable
  const [appState, setAppState] = useState({ familyContact: null, incidents: [] });
  const [result, setResult] = useState(null);
  const [lastUtterance, setLastUtterance] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const resultRef = useRef(null);

  const voice = useVoiceIO({ cloudMode: health?.mode === 'sarvam_cloud', uiLang: lang });

  /** Hindi replies are voiced from Devanagari; the Hinglish caption is the fallback if no Hindi voice exists. */
  const speakReply = (res) => {
    const l = replyLang(res, lang);
    if (l === 'hi-IN' && res.spokenReplyDevanagari) voice.speak(res.spokenReplyDevanagari, 'hi-IN', { fallbackText: res.spokenReply });
    else voice.speak(res.spokenReply, l);
  };

  const refreshState = useCallback(() => api.state().then(setAppState).catch(() => {}), []);

  useEffect(() => {
    api.health().then(setHealth).catch(() => setHealth(undefined));
    refreshState();
  }, [refreshState]);

  useEffect(() => {
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* private mode */
    }
    document.documentElement.lang = lang.startsWith('en') ? 'en' : 'hi';
  }, [lang]);

  /** Single entry point for speech, typed text, presets, escalation and skip. */
  const analyze = useCallback(
    async ({ transcript = '', forceFlow = null, skipFollowUp = false, continueSession = false, newSession = false, language = lang }) => {
      setBusy(true);
      setError(null);
      voice.stopSpeaking();
      // Speech during a pending follow-up answers it; a fresh demo scenario always starts a new case.
      const sessionId = !newSession && (continueSession || result?.needsFollowUp) ? result?.sessionId : undefined;
      try {
        const res = await api.analyze({ sessionId, transcript, language, forceFlow, skipFollowUp });
        setResult(res);
        if (transcript) setLastUtterance(transcript);
        speakReply(res);
        refreshState();
        requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      } catch (err) {
        setError(
          pick(
            lang,
            `Kavach server se jud nahi paaye (${err.message}). Emergency ho toh seedha ${HELPLINE} par call karein.`,
            `Could not reach Kavach (${err.message}). In an emergency, call ${HELPLINE} directly.`,
          ),
        );
      } finally {
        setBusy(false);
      }
    },
    [lang, result, voice, refreshState],
  );

  const onMicPress = () => {
    if (voice.listening) return voice.stopListening();
    return voice.startListening(lang, (text) => analyze({ transcript: text }));
  };

  const reset = () => {
    voice.stopSpeaking();
    setResult(null);
    setLastUtterance('');
    setError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const runPreset = (preset) => {
    const continues = Boolean(preset.continuesSession);
    analyze({ transcript: preset.text, language: preset.language, continueSession: continues, newSession: !continues });
  };

  const escalate = () =>
    analyze({ transcript: pick(lang, 'Paise pehle hi kat gaye', 'I already sent the money'), forceFlow: 'emergency_loss', continueSession: true });
  const skip = () => analyze({ transcript: '', skipFollowUp: true, continueSession: true });
  const dontKnow = () => analyze({ transcript: pick(lang, 'Pata nahi', "I don't know"), continueSession: true });
  const replay = () => result && speakReply(result);

  const saveFamily = async (contact) => {
    const { familyContact } = await api.saveFamilyContact(contact);
    setAppState((s) => ({ ...s, familyContact }));
    return familyContact;
  };

  const followUp = result?.needsFollowUp;
  const isPacket = result?.flow === 'emergency_loss' && result?.actionPacket;
  const isVerdict = result && result.flow === 'prevention';
  const familyName = appState.familyContact?.name;

  const consoleProps = {
    lang,
    voice,
    busy,
    onMicPress,
    onSubmitText: (text) => analyze({ transcript: text }),
  };

  return (
    <div className="min-h-screen pb-16">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-xl focus:bg-white focus:px-4 focus:py-2">
        {pick(lang, 'Mukhya hisse par jaayein', 'Skip to main content')}
      </a>
      <HeaderBar lang={lang} onLangChange={setLang} health={health} onOpenFamily={() => setDrawerOpen(true)} />

      <main id="main" className="mx-auto max-w-2xl space-y-5 px-4 pt-5">
        {!result && <VoiceConsole {...consoleProps} />}

        {error && (
          <p role="alert" className="flex items-start gap-3 rounded-2xl bg-crimson-soft px-4 py-3 text-lg font-medium text-crimson-dark ring-1 ring-red-200">
            <AlertCircle aria-hidden className="mt-1 h-5 w-5 shrink-0" />
            {error}
          </p>
        )}

        {result && lastUtterance && (
          <figure className="flex items-start gap-3 rounded-2xl bg-white px-4 py-3 ring-1 ring-slate-200">
            <MessageSquareQuote aria-hidden className="mt-1 h-5 w-5 shrink-0 text-ink-muted" />
            <div>
              <figcaption className="text-sm font-semibold uppercase tracking-wide text-ink-muted">{pick(lang, 'Aapne kaha', 'You said')}</figcaption>
              <blockquote className="text-lg italic">“{lastUtterance}”</blockquote>
            </div>
          </figure>
        )}

        <div ref={resultRef} className="scroll-mt-36 space-y-5" aria-live="polite">
          {isVerdict && (
            <VerdictCard
              result={result}
              lang={lang}
              onReplay={replay}
              speaking={voice.speaking}
              onEscalate={escalate}
              onReset={reset}
              busy={busy}
              familyName={familyName}
            />
          )}

          {followUp && (
            <FollowUpCard result={result} lang={lang} onReplay={replay} speaking={voice.speaking} onSkip={skip} onDontKnow={dontKnow} busy={busy}>
              <VoiceConsole {...consoleProps} compact followUp />
            </FollowUpCard>
          )}

          {isPacket && !followUp && (
            <FreezePacket result={result} lang={lang} onSpeak={(text, l, opts) => voice.speak(text, l, opts)} speaking={voice.speaking} onReplay={replay} onReset={reset} />
          )}
        </div>

        <DemoPresets lang={lang} onRun={runPreset} busy={busy || voice.listening} canContinue={Boolean(followUp)} />

        <footer className="px-2 pt-2 text-center text-base text-ink-muted">
          <p>
            {pick(lang, 'Paisa kat gaya? Turant', 'Money lost? Immediately call')}{' '}
            <a href={`tel:${HELPLINE}`} className="font-bold text-crimson underline">
              {HELPLINE}
            </a>{' '}
            {pick(lang, 'par call karein ya', 'or report at')}{' '}
            <a href="https://cybercrime.gov.in" target="_blank" rel="noopener noreferrer" className="font-semibold underline">
              cybercrime.gov.in
            </a>
          </p>
          <p className="mt-1 text-sm">
            {pick(lang, 'Kavach ek sahayak hai — yeh police ya bank nahi hai.', 'Kavach is an assistant — not the police or your bank.')}
          </p>
        </footer>
      </main>

      <FamilyDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        lang={lang}
        familyContact={appState.familyContact}
        incidents={appState.incidents}
        onSave={saveFamily}
      />
    </div>
  );
}
