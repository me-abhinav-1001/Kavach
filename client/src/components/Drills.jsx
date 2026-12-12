import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, Dumbbell, HelpCircle, Mic, PhoneIncoming, RotateCcw, Send, ShieldAlert, Star, Volume2 } from 'lucide-react';
import { languageByCode, useI18n } from '../i18n/index.jsx';
import { cx } from '../lib/ui.js';
import { looksLikeRealCode, scoreDrillAnswer } from '../lib/drillScore.js';

export const DRILLS = ['DIGITAL_ARREST', 'KYC_OTP', 'OLX_QR', 'RELATIVE'];
const LINES = 3;

/** Home-screen entry. */
export function DrillEntry({ onOpen, busy }) {
  const { t } = useI18n();
  return (
    <button type="button" onClick={onOpen} disabled={busy} className="card lift flex w-full items-start gap-3 bg-gradient-to-br from-white/85 via-white/70 to-violet-50/80 p-4 text-left disabled:opacity-60">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-500 to-fuchsia-700 text-white shadow-md shadow-violet-600/30">
        <Dumbbell aria-hidden className="h-6 w-6" />
      </span>
      <span>
        <span className="block text-lg font-bold leading-snug">{t('drill.entryTitle')}</span>
        <span className="block text-base text-ink-muted">{t('drill.entryBody')}</span>
      </span>
    </button>
  );
}

const FEEDBACK = {
  safe: { box: 'bg-emerald-50 ring-emerald-300 text-emerald-950', Icon: CheckCircle2, key: 'drill.safe' },
  unsafe: { box: 'bg-red-50 ring-red-300 text-red-950', Icon: ShieldAlert, key: 'drill.unsafe' },
  unclear: { box: 'bg-blue-50 ring-blue-300 text-blue-950', Icon: HelpCircle, key: 'drill.unclear' },
};

/**
 * A practice call: Kavach speaks each "scammer" line, the senior answers (voice, typing or a
 * quick button), and gets instant, kind feedback with the trick explained. Nothing is stored.
 */
export function DrillPanel({ voice, onClose }) {
  const { t, display } = useI18n();
  const [drill, setDrill] = useState(null);
  const [step, setStep] = useState(0); // line index
  const [answer, setAnswer] = useState(null); // { text, score }
  const [results, setResults] = useState([]);
  const [text, setText] = useState('');
  const [warnCode, setWarnCode] = useState(false);
  const code = display === 'hi-Latn' ? 'hi' : display;
  const speech = languageByCode(code).speech;
  const say = (key) => voice.speak(t(key), speech);
  const mounted = useRef(true);
  useEffect(() => () => (mounted.current = false), []);

  // Speak each new scammer line.
  useEffect(() => {
    if (drill && step < LINES && !answer) say(`drill.${drill}.line${step + 1}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drill, step]);

  const submit = (reply) => {
    const r = String(reply ?? '').trim();
    if (!r || answer) return;
    voice.stopSpeaking();
    const score = scoreDrillAnswer(r);
    setWarnCode(looksLikeRealCode(r));
    setAnswer({ text: r, score });
    setResults((x) => [...x, score]);
    setText('');
    voice.speak(t(FEEDBACK[score].key), speech);
  };
  const listen = () => voice.startListening(speech, (heard) => mounted.current && submit(heard));
  const next = () => {
    setAnswer(null);
    setWarnCode(false);
    setStep((s) => s + 1);
  };
  const restart = () => {
    setDrill(null);
    setStep(0);
    setAnswer(null);
    setResults([]);
  };

  const header = (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <button type="button" onClick={drill ? restart : onClose} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/90 ring-1 ring-slate-300" aria-label={t('drill.back')}>
          <ArrowLeft aria-hidden className="h-5 w-5" />
        </button>
        <h2 className="flex-1 text-2xl font-extrabold">{drill ? t(`drill.${drill}.title`) : t('drill.pick')}</h2>
      </div>
      {drill && <span className="inline-block rounded-full bg-violet-100 px-3 py-1 text-sm font-bold text-violet-800">{t('drill.practiceBadge')}</span>}
    </div>
  );

  if (!drill) {
    return (
      <section className="card animate-rise space-y-4 p-5 sm:p-7">
        {header}
        <div className="grid gap-3 sm:grid-cols-2">
          {DRILLS.map((id) => (
            <button key={id} type="button" onClick={() => setDrill(id)} className="card lift flex items-center gap-3 p-4 text-left">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-violet-100 text-violet-700">
                <PhoneIncoming aria-hidden className="h-5 w-5" />
              </span>
              <span className="text-lg font-bold">{t(`drill.${id}.title`)}</span>
            </button>
          ))}
        </div>
      </section>
    );
  }

  if (step >= LINES) {
    const n = results.filter((r) => r === 'safe').length;
    return (
      <section className="card animate-rise space-y-4 p-5 text-center sm:p-7">
        {header}
        <div className="flex justify-center gap-1" aria-hidden>
          {Array.from({ length: LINES }, (_, i) => (
            <Star key={i} className={cx('h-12 w-12', i < n ? 'fill-amber-400 text-amber-500' : 'text-slate-300')} />
          ))}
        </div>
        <p className="text-2xl font-extrabold">{t('drill.score', { n, total: LINES })}</p>
        <p className="text-lg text-ink-soft">{n === LINES ? t('drill.great') : t('drill.ok')}</p>
        <button type="button" onClick={restart} className="btn mx-auto bg-gradient-to-br from-violet-600 to-fuchsia-700 text-white">
          <RotateCcw aria-hidden className="h-5 w-5" />
          {t('drill.again')}
        </button>
      </section>
    );
  }

  const fb = answer && FEEDBACK[answer.score];
  return (
    <section className="card animate-rise space-y-4 p-5 sm:p-7">
      {header}
      <div className="flex gap-1" aria-hidden>
        {Array.from({ length: LINES }, (_, i) => (
          <span key={i} className={cx('h-2 flex-1 rounded-full', i < step ? 'bg-violet-600' : i === step ? 'bg-violet-300' : 'bg-slate-200')} />
        ))}
      </div>
      <div className="rounded-3xl bg-slate-900 p-5 text-white">
        <p className="text-sm font-semibold uppercase tracking-wide text-slate-300">{t('drill.scammerSays')}</p>
        <p className="mt-2 text-xl font-semibold leading-relaxed">“{t(`drill.${drill}.line${step + 1}`)}”</p>
        <button type="button" onClick={() => say(`drill.${drill}.line${step + 1}`)} className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1.5 text-base ring-1 ring-white/30">
          <Volume2 aria-hidden className={cx('h-4 w-4', voice.speaking && 'animate-pulse')} />
          {t('verdict.play')}
        </button>
      </div>

      {!answer ? (
        <div className="space-y-3">
          <p className="text-xl font-bold">{t('drill.yourTurn')}</p>
          {voice.sttEngine !== 'none' && (
            <button type="button" onClick={voice.listening ? voice.stopListening : listen} className={cx('btn w-full text-white', voice.listening ? 'bg-red-700' : 'bg-gradient-to-br from-violet-600 to-fuchsia-700')}>
              <Mic aria-hidden className={cx('h-5 w-5', voice.listening && 'animate-pulse')} />
              {voice.listening ? voice.interim || '…' : t('drill.speak')}
            </button>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" onClick={() => submit(t('drill.quickSafe'))} className="btn-ghost">
              {t('drill.quickSafe')}
            </button>
            <button type="button" onClick={() => submit(t('drill.quickUnsafe'))} className="btn-ghost">
              {t('drill.quickUnsafe')}
            </button>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit(text);
            }}
            className="flex gap-2"
          >
            <label htmlFor="drill-text" className="sr-only">
              {t('drill.type')}
            </label>
            <input id="drill-text" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('drill.type')} maxLength={300} className="min-h-[52px] flex-1 rounded-2xl border-2 border-slate-300 bg-white px-4 text-lg focus:border-violet-700 focus:outline-none" />
            <button type="submit" disabled={!text.trim()} className="btn bg-slate-900 text-white" aria-label={t('drill.send')}>
              <Send aria-hidden className="h-5 w-5" />
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-lg italic text-ink-soft">“{answer.text}”</p>
          <div className={cx('rounded-2xl p-4 ring-2', fb.box)}>
            <p className="flex items-center gap-2 text-xl font-extrabold">
              <fb.Icon aria-hidden className="h-6 w-6" />
              {t(fb.key)}
            </p>
            {warnCode && <p className="mt-2 text-lg font-bold">{t('drill.realCode')}</p>}
            <p className="mt-2 text-lg">
              <strong>{t('drill.trick')}</strong> {t(`drill.${drill}.trick${step + 1}`)}
            </p>
            {answer.score !== 'safe' && (
              <p className="mt-1 text-lg">
                <strong>{t('drill.better')}</strong> “{t(`drill.${drill}.safe`)}”
              </p>
            )}
          </div>
          <button type="button" onClick={next} className="btn w-full bg-gradient-to-br from-violet-600 to-fuchsia-700 text-white">
            {step + 1 < LINES ? t('drill.next') : t('drill.finish')}
          </button>
        </div>
      )}
    </section>
  );
}
