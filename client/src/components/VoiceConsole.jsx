import { useState } from 'react';
import { Keyboard, Loader2, Mic, Send, Square } from 'lucide-react';
import { LANGUAGE_NAMES, cx, pick } from '../lib/ui.js';

const BARS = [0.55, 0.85, 1, 0.7, 0.95, 0.6, 0.8];

/** Live waveform: real mic level when recording via MediaRecorder, gentle animation otherwise. */
function Waveform({ active, level }) {
  if (!active) return null;
  return (
    <div className="flex h-10 items-center justify-center gap-1.5" aria-hidden>
      {BARS.map((b, i) => (
        <span
          key={i}
          className={cx('w-2 rounded-full bg-crimson', level ? '' : 'animate-wave')}
          style={level ? { height: `${Math.max(14, level * b * 40)}px` } : { height: `${b * 40}px`, animationDelay: `${i * 0.11}s` }}
        />
      ))}
    </div>
  );
}

/**
 * The single giant microphone button plus a text box fallback
 * (no mic permission, Firefox, or dictation tools like Wispr Flow).
 */
export default function VoiceConsole({ lang, voice, busy, compact = false, followUp = false, onSubmitText, onMicPress }) {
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

  const heading = followUp
    ? pick(lang, 'Jawab bolne ke liye dabayein', 'Tap & answer by voice')
    : pick(lang, 'Darr lag raha hai? Bas bol do', 'Feeling unsure? Just speak');
  const sub = followUp
    ? pick(lang, 'Ek baar mein jitna yaad ho, boliye', 'Say whatever you remember')
    : pick(lang, 'Hindi, Hinglish ya English mein dabakar boliye', 'Tap & Speak in Hindi, Hinglish, or English');

  const status = listening
    ? heardSpeech
      ? pick(lang, 'Sun rahi hoon… aaram se boliye. Chup hone ke 3 second baad bhej doongi — ya abhi dabaiye.', 'Listening… take your time. I will send 3 seconds after you stop — or tap to finish now.')
      : pick(lang, 'Boliye, main sun rahi hoon…', 'Go ahead, I am listening…')
    : transcribing
      ? pick(lang, 'Awaaz samajh rahi hoon…', 'Understanding your voice…')
      : busy
        ? pick(lang, 'Jaanch rahi hoon…', 'Checking…')
        : null;

  return (
    <section className={cx('card px-5', compact ? 'py-5' : 'py-8')} aria-label={pick(lang, 'Awaaz se poochiye', 'Ask by voice')}>
      <div className="text-center">
        <h2 className={cx('font-extrabold text-ink', compact ? 'text-2xl' : 'text-3xl')}>{heading}</h2>
        <p className="mt-1 text-lg text-ink-muted">{sub}</p>
      </div>

      <div className={cx('relative mx-auto grid place-items-center', compact ? 'my-4 h-36 w-36' : 'my-6 h-40 w-40')}>
        {listening && (
          <>
            <span className="absolute h-28 w-28 animate-ring-pulse rounded-full bg-crimson/40" aria-hidden />
            <span className="absolute h-28 w-28 animate-ring-pulse rounded-full bg-crimson/30 [animation-delay:0.7s]" aria-hidden />
          </>
        )}
        <button
          type="button"
          onClick={onMicPress}
          disabled={working || sttEngine === 'none'}
          aria-pressed={listening}
          aria-label={listening ? pick(lang, 'Bolna khatam — bhejiye', 'Done speaking — send') : pick(lang, 'Bolne ke liye dabayein', 'Tap to speak')}
          className={cx(
            'relative z-10 grid h-28 w-28 place-items-center rounded-full text-white shadow-lg transition focus-visible:outline-offset-4 disabled:cursor-not-allowed',
            listening ? 'bg-crimson-dark' : 'bg-crimson hover:bg-crimson-dark',
            (working || sttEngine === 'none') && 'opacity-60',
          )}
        >
          {working ? <Loader2 aria-hidden className="h-12 w-12 animate-spin" /> : listening ? <Square aria-hidden className="h-11 w-11 fill-white" /> : <Mic aria-hidden className="h-14 w-14" />}
        </button>
      </div>

      {sttEngine === 'stream' && (
        <p className="mb-2 text-center text-base text-ink-muted">
          {detectedLanguage
            ? pick(lang, `Bhasha pehchaani: ${LANGUAGE_NAMES[detectedLanguage] ?? detectedLanguage}`, `Language detected: ${LANGUAGE_NAMES[detectedLanguage] ?? detectedLanguage}`)
            : pick(lang, 'Kisi bhi bhasha mein boliye — Kavach khud pehchaan lega', 'Speak in any of 11 Indian languages — Kavach detects it')}
        </p>
      )}
      <div className="text-center" aria-live="polite">
        <Waveform active={listening} level={level} />
        {status && <p className="text-lg font-semibold text-ink-soft">{status}</p>}
        {interim && (listening || transcribing) && <p className="mt-2 text-xl italic text-ink">“{interim}”</p>}
      </div>

      {error && (
        <p className="mt-3 rounded-2xl bg-amberx-soft px-4 py-3 text-base font-medium text-amberx ring-1 ring-amber-200" role="alert">
          {error}
        </p>
      )}
      {sttEngine === 'none' && (
        <p className="mt-3 rounded-2xl bg-slate-100 px-4 py-3 text-base text-ink-soft">
          {pick(
            lang,
            'Is browser mein awaaz pehchaan uplabdh nahi hai (Chrome ya Edge mein chalega). Neeche likhiye ya Demo scenario chalaiye.',
            'Voice input is not available in this browser (works in Chrome / Edge). Type below or run a demo scenario.',
          )}
        </p>
      )}

      <div className="mt-4">
        {!showText ? (
          <button type="button" onClick={() => setShowText(true)} className="mx-auto flex items-center gap-2 text-base font-semibold text-blue-800 underline underline-offset-4">
            <Keyboard aria-hidden className="h-5 w-5" />
            {pick(lang, 'Bol nahi pa rahe? Likh kar bhejiye', "Can't speak? Type instead")}
          </button>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="kavach-text" className="sr-only">
              {pick(lang, 'Apni baat likhiye', 'Type what happened')}
            </label>
            <textarea
              id="kavach-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) submit(e);
              }}
              rows={2}
              placeholder={followUp ? pick(lang, 'Jaise: 10 minute pehle, number 98765…', 'e.g. 10 minutes ago, number 98765…') : pick(lang, 'Likhiye ya Wispr Flow se boliye — kya hua?', 'Type or dictate (Wispr Flow works here) — what happened?')}
              className="min-h-[56px] flex-1 resize-none rounded-2xl border-2 border-slate-300 bg-white px-4 py-3 text-lg focus:border-blue-700 focus:outline-none"
            />
            <button type="submit" disabled={!text.trim() || working} className="btn bg-ink text-white hover:bg-slate-800">
              <Send aria-hidden className="h-5 w-5" />
              {pick(lang, 'Bhejein', 'Send')}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
