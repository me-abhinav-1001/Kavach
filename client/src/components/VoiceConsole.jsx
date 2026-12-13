import { useState } from 'react';
import { Keyboard, Loader2, Mic, Send, Square } from 'lucide-react';
import { languageByCode, codeFromSpeech, useI18n } from '../i18n/index.jsx';
import { cx } from '../lib/ui.js';

const BARS = [0.55, 0.85, 1, 0.7, 0.95, 0.6, 0.8];

/** Live waveform: real mic level when streaming, gentle animation otherwise. */
function Waveform({ active, level }) {
  if (!active) return null;
  return (
    <div className="flex h-10 items-center justify-center gap-1.5" aria-hidden>
      {BARS.map((b, i) => (
        <span
          key={i}
          className={cx('w-2 rounded-full bg-gradient-to-t from-red-700 to-rose-400', level ? '' : 'animate-wave')}
          style={level ? { height: `${Math.max(12, level * b * 40)}px` } : { height: `${b * 40}px`, animationDelay: `${i * 0.11}s` }}
        />
      ))}
    </div>
  );
}

/**
 * The giant microphone button, live status/captions, and a text box fallback
 * (no mic permission, unsupported browser, or a dictation app).
 */
export default function VoiceConsole({ voice, busy, compact = false, followUp = false, onSubmitText, onMicPress }) {
  const { t } = useI18n();
  const [text, setText] = useState('');
  const [showText, setShowText] = useState(voice.sttEngine === 'none');
  const { listening, heardSpeech, transcribing, interim, level, error, sttEngine, detectedLanguage } = voice;
  const working = busy || transcribing;

  const submit = (e) => {
    e.preventDefault();
    const value = text.trim();
    if (!value || working) return;
    onSubmitText(value);
    setText('');
  };

  const status = listening
    ? heardSpeech
      ? t('voice.listening')
      : t('voice.ready')
    : transcribing
      ? t('voice.understanding')
      : busy
        ? t('voice.checking')
        : null;
  const detected = detectedLanguage ? languageByCode(codeFromSpeech(detectedLanguage)) : null;

  return (
    <section className={cx('card sheen relative isolate overflow-hidden px-5', compact ? 'py-5' : 'py-7')} aria-label={t('voice.tapToSpeak')}>
      {/* Soft colour behind the microphone, so the main action stands out without noise. */}
      {!compact && (
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute -top-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-rose-200/50 blur-3xl" />
          <div className="absolute -bottom-20 -left-16 h-48 w-48 rounded-full bg-amber-200/40 blur-3xl" />
          <div className="absolute -bottom-24 -right-16 h-48 w-48 rounded-full bg-sky-200/40 blur-3xl" />
        </div>
      )}
      <div className="text-center">
        <h1 className={cx('font-extrabold leading-tight text-ink', compact ? 'text-2xl' : 'text-3xl')}>{followUp ? t('home.followupTitle') : t('home.title')}</h1>
        <p className="mt-1.5 text-lg text-ink-muted">{followUp ? t('home.followupSubtitle') : t('home.subtitle')}</p>
      </div>

      <div className={cx('relative mx-auto grid place-items-center', compact ? 'my-4 h-36 w-36' : 'my-6 h-40 w-40')}>
        {listening ? (
          <>
            <span className="absolute h-28 w-28 animate-ring-pulse rounded-full bg-crimson/40" aria-hidden />
            <span className="absolute h-28 w-28 animate-ring-pulse rounded-full bg-crimson/30 [animation-delay:0.7s]" aria-hidden />
          </>
        ) : (
          !working && sttEngine !== 'none' && <span className="absolute h-32 w-32 animate-breathe rounded-full bg-rose-400/40" aria-hidden />
        )}
        <button
          type="button"
          onClick={onMicPress}
          disabled={working || sttEngine === 'none'}
          aria-pressed={listening}
          aria-label={listening ? t('voice.tapToFinish') : t('voice.tapToSpeak')}
          className={cx(
            'relative z-10 grid h-28 w-28 place-items-center rounded-full text-white shadow-[0_14px_36px_-10px_rgba(185,28,28,0.65)] ring-4 ring-white/80 transition duration-200 hover:scale-[1.03] active:scale-95 focus-visible:outline-offset-4 disabled:cursor-not-allowed disabled:hover:scale-100',
            listening ? 'bg-gradient-to-br from-red-700 to-red-900' : 'bg-gradient-to-br from-rose-500 via-red-600 to-red-800',
            (working || sttEngine === 'none') && 'opacity-60',
          )}
        >
          {working ? <Loader2 aria-hidden className="h-12 w-12 animate-spin" /> : listening ? <Square aria-hidden className="h-11 w-11 fill-white" /> : <Mic aria-hidden className="h-14 w-14" />}
        </button>
      </div>

      {sttEngine === 'stream' && !listening && (
        <p className="mb-2 text-center text-base text-ink-muted">{detected ? t('voice.languageDetected', { language: detected.native }) : t('voice.anyLanguage')}</p>
      )}
      <div className="min-h-[2rem] text-center" aria-live="polite">
        <Waveform active={listening} level={level} />
        {status && <p className="text-lg font-semibold text-ink-soft">{status}</p>}
        {interim && (listening || transcribing) && <p className="mt-2 text-xl italic text-ink">“{interim}”</p>}
      </div>

      {error && (
        <p className="mt-3 rounded-2xl bg-amberx-soft px-4 py-3 text-base font-medium text-amberx ring-1 ring-amber-200" role="alert">
          {error}
        </p>
      )}
      {sttEngine === 'none' && <p className="mt-3 rounded-2xl bg-slate-100 px-4 py-3 text-base text-ink-soft">{t('voice.notSupported')}</p>}

      <div className="mt-4">
        {!showText ? (
          <button type="button" onClick={() => setShowText(true)} className="min-h-[44px] mx-auto flex items-center gap-2 text-base font-semibold text-blue-800 underline underline-offset-4">
            <Keyboard aria-hidden className="h-5 w-5" />
            {t('voice.typeInstead')}
          </button>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="kavach-text" className="sr-only">
              {t('voice.typeLabel')}
            </label>
            <textarea
              id="kavach-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) submit(e);
              }}
              rows={2}
              placeholder={followUp ? t('voice.typePlaceholderFollowup') : t('voice.typePlaceholder')}
              className="min-h-[56px] flex-1 resize-none rounded-2xl border-2 border-slate-300 bg-white/95 px-4 py-3 text-lg transition focus:border-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-100"
            />
            <button type="submit" disabled={!text.trim() || working} className="btn bg-gradient-to-br from-slate-800 to-slate-950 text-white shadow-md hover:brightness-125">
              <Send aria-hidden className="h-5 w-5" />
              {t('voice.send')}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
