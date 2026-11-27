import { AlertTriangle, Ban, ExternalLink, IndianRupee, MessageCircle, RotateCcw, ShieldAlert, ShieldCheck, ShieldQuestion, Volume2 } from 'lucide-react';
import { cx, isRegionalLanguage, pick } from '../lib/ui.js';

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
  CAUTION: {
    band: 'bg-blue-800 text-white',
    ring: 'ring-blue-800',
    Icon: ShieldQuestion,
    heading: ['Thoda rukiye — pehle pakka kijiye', 'Pause — check before you act'],
  },
  SAFE: {
    band: 'bg-emeraldx text-white',
    ring: 'ring-emeraldx',
    Icon: ShieldCheck,
    heading: ['Koi jaana-pehchaana khatra nahi dikha', 'No known warning signs'],
  },
};

/** Flow A — RED / AMBER / GREEN verdict with Do-NOT rules, family alert and escalation. */
export default function VerdictCard({ result, lang, onReplay, speaking, onEscalate, onReset, busy, familyName }) {
  const style = STYLES[result.riskLevel] ?? STYLES.HIGH;
  const { Icon } = style;
  const showScamTitle = ['HIGH', 'CRITICAL'].includes(result.riskLevel);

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
                <Ban aria-hidden className={cx('mt-1 h-5 w-5 shrink-0', { SAFE: 'text-emeraldx', CAUTION: 'text-blue-800' }[result.riskLevel] ?? 'text-crimson')} />
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        </div>

        {result.riskLevel !== 'SAFE' && result.reasons?.length > 0 && (
          <section aria-labelledby="why-heading">
            <h3 id="why-heading" className="text-xl font-bold">
              {pick(lang, 'Kavach ne yeh kyun kaha?', 'Why Kavach flagged this')}
            </h3>
            <ul className="mt-2 space-y-2">
              {result.reasons.slice(0, 5).map((r) => (
                <li key={r.id} className="rounded-2xl bg-calm-panel px-4 py-3 ring-1 ring-slate-200">
                  {r.id === 'AI_REVIEW' && (
                    <span className="mb-1 inline-block rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-indigo-900">
                      {pick(lang, 'AI dusri raay', 'AI second opinion')}
                    </span>
                  )}
                  <p className="text-lg font-semibold">{isRegionalLanguage(result.replyLanguage) && r.native ? r.native : pick(lang, r.hi, r.en)}</p>
                  {r.evidence?.length > 0 && (
                    <p className="text-base text-ink-soft">
                      {pick(lang, 'Suna gaya', 'Heard')}: {r.evidence.map((e) => `“${e}”`).join(', ')}
                    </p>
                  )}
                  {(r.whyHi || r.whyEn) && (
                    <p className="text-base text-ink-soft">{isRegionalLanguage(result.replyLanguage) && r.whyNative ? r.whyNative : pick(lang, r.whyHi, r.whyEn)}</p>
                  )}
                  {r.source?.url && (
                    <a
                      href={r.source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-blue-800 underline underline-offset-2"
                    >
                      <ExternalLink aria-hidden className="h-3.5 w-3.5" />
                      {pick(lang, 'Srot', 'Source')}: {r.source.label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </section>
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
