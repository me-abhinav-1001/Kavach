import { AlertTriangle, Ban, IndianRupee, MessageCircle, RotateCcw, ShieldAlert, ShieldCheck, Volume2 } from 'lucide-react';
import { cx, pick } from '../lib/ui.js';

const STYLES = {
  CRITICAL: {
    band: 'bg-crimson text-white',
    ring: 'ring-crimson',
    Icon: ShieldAlert,
    heading: ['RUKIYE! Yeh DHOKHA hai', 'STOP! This is a SCAM'],
  },
  HIGH: {
    band: 'bg-amberx text-white',
    ring: 'ring-amberx',
    Icon: AlertTriangle,
    heading: ['SAAVDHAAN! Yeh shaq wali baat hai', 'CAREFUL! This looks suspicious'],
  },
  SAFE: {
    band: 'bg-emeraldx text-white',
    ring: 'ring-emeraldx',
    Icon: ShieldCheck,
    heading: ['Koi jaana-pehchaana dhokha nahi dikha', 'No known scam pattern found'],
  },
};

/** Flow A — RED / AMBER / GREEN verdict with Do-NOT rules, family alert and escalation. */
export default function VerdictCard({ result, lang, onReplay, speaking, onEscalate, onReset, busy, familyName }) {
  const style = STYLES[result.riskLevel] ?? STYLES.HIGH;
  const { Icon } = style;
  const showScamTitle = result.riskLevel !== 'SAFE';

  return (
    <article className={cx('overflow-hidden rounded-3xl bg-white shadow-md ring-4', style.ring)} aria-labelledby="verdict-heading">
      <div className={cx('px-5 py-5', style.band)}>
        <div className="flex items-start gap-3">
          <Icon aria-hidden className="h-12 w-12 shrink-0" />
          <div>
            <h2 id="verdict-heading" className="text-3xl font-extrabold leading-tight">
              {pick(lang, style.heading[0], style.heading[1])}
            </h2>
            {showScamTitle && <p className="mt-1 text-xl font-semibold opacity-95">{pick(lang, result.scamTitleHi ?? result.scamTitle, result.scamTitle)}</p>}
          </div>
        </div>
      </div>

      <div className="space-y-5 px-5 py-5">
        <div>
          <p className="text-xl font-medium leading-relaxed text-ink" lang={result.detectedLanguage}>
            {result.spokenReply}
          </p>
          <button type="button" onClick={onReplay} className="btn-ghost mt-3">
            <Volume2 aria-hidden className={cx('h-5 w-5', speaking && 'animate-pulse')} />
            {pick(lang, 'Sunne ke liye dabayein', 'Play Audio Again')}
          </button>
        </div>

        <div>
          <h3 className="text-xl font-bold">{pick(lang, 'Yeh bilkul mat kijiye', 'Do NOT do this')}</h3>
          <ul className="mt-2 space-y-2">
            {result.doNotRules.map((rule) => (
              <li key={rule} className="flex items-start gap-3 rounded-2xl bg-calm-panel px-4 py-3 text-lg ring-1 ring-slate-200">
                <Ban aria-hidden className={cx('mt-1 h-5 w-5 shrink-0', result.riskLevel === 'SAFE' ? 'text-emeraldx' : 'text-crimson')} />
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        </div>

        {result.matchedSignals?.length > 0 && (
          <div>
            <h3 className="text-base font-semibold text-ink-muted">{pick(lang, 'Humne yeh nishaan pakde:', 'Warning signs we caught:')}</h3>
            <ul className="mt-2 flex flex-wrap gap-2">
              {result.matchedSignals.slice(0, 8).map((s) => (
                <li key={s} className="rounded-full bg-slate-100 px-3 py-1 text-base text-ink-soft ring-1 ring-slate-200">
                  {s}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          {result.familyAlert?.url && (
            <a href={result.familyAlert.url} target="_blank" rel="noopener noreferrer" className="btn bg-emerald-700 text-white hover:bg-emerald-800">
              <MessageCircle aria-hidden className="h-5 w-5" />
              {familyName ? pick(lang, `${familyName} ko WhatsApp karein`, `Alert ${familyName} on WhatsApp`) : pick(lang, 'Parivaar ko WhatsApp karein', 'Alert Family on WhatsApp')}
            </a>
          )}
          <button type="button" onClick={onEscalate} disabled={busy} className="btn bg-white text-crimson ring-2 ring-crimson hover:bg-crimson-soft">
            <IndianRupee aria-hidden className="h-5 w-5" />
            {pick(lang, 'Paise pehle hi kat gaye', 'I Already Sent Money')}
          </button>
        </div>

        <button type="button" onClick={onReset} className="mx-auto flex items-center gap-2 text-base font-semibold text-blue-800 underline underline-offset-4">
          <RotateCcw aria-hidden className="h-4 w-4" />
          {pick(lang, 'Naya sawaal poochiye', 'Ask about something else')}
        </button>
      </div>
    </article>
  );
}
