import { CheckCircle2, CircleHelp, FileWarning, Timer, Volume2 } from 'lucide-react';
import CorrectionBadge from './CorrectionBadge.jsx';
import { formatClock, useCountdown } from '../hooks/useCountdown.js';
import { cx, formatINR, pick } from '../lib/ui.js';

export const SLOT_META = {
  amount: { hi: 'Rakam', en: 'Amount', format: formatINR },
  bank: { hi: 'Bank', en: 'Bank' },
  channel: { hi: 'Kaise gaya', en: 'Payment mode' },
  timeElapsed: { hi: 'Kab', en: 'When' },
  suspectContact: { hi: 'Scammer ka number / UPI', en: 'Scammer number / UPI' },
};

function SlotPill({ slot, value, asked, unknown, lang }) {
  const meta = SLOT_META[slot];
  const filled = value !== null && value !== undefined;
  return (
    <li
      className={cx(
        'flex items-center gap-2 rounded-2xl px-3 py-2 text-base',
        filled ? 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200' : asked ? 'bg-amberx-soft text-amberx ring-2 ring-amberx' : 'border-2 border-dashed border-slate-300 text-ink-muted',
      )}
    >
      {filled ? <CheckCircle2 aria-hidden className="h-5 w-5 shrink-0" /> : <CircleHelp aria-hidden className={cx('h-5 w-5 shrink-0', asked && 'animate-pulse')} />}
      <span>
        <span className="font-semibold">{pick(lang, meta.hi, meta.en)}:</span>{' '}
        {filled ? (meta.format ? meta.format(value) : value) : unknown ? pick(lang, 'pata nahi', 'not known') : asked ? pick(lang, 'poochh rahe hain', 'asking now') : '—'}
      </span>
    </li>
  );
}

/** Mini Golden-Hour timer shown while we are still collecting facts. */
function MiniTimer({ endsAt, lang }) {
  const ms = useCountdown(endsAt);
  if (ms === null) {
    return (
      <p className="flex items-center gap-2 text-base font-semibold text-crimson-dark">
        <Timer aria-hidden className="h-5 w-5" />
        {pick(lang, 'Golden Hour: har minute keemti hai', 'Golden Hour: every minute counts')}
      </p>
    );
  }
  return (
    <p className="flex items-center gap-2 text-lg font-bold text-crimson-dark" aria-live="off">
      <Timer aria-hidden className="h-5 w-5" />
      {pick(lang, 'Golden Hour bacha:', 'Golden Hour left:')} <span className="tabular-nums">{formatClock(ms)}</span>
    </p>
  );
}

/** Flow B, mid-intake — what we already know + ONE calm question. */
export default function FollowUpCard({ result, lang, onReplay, speaking, onSkip, onDontKnow, busy, children }) {
  const slots = result.extractedSlots;
  return (
    <article className="overflow-hidden rounded-3xl bg-white shadow-md ring-4 ring-amberx" aria-labelledby="followup-heading">
      <div className="bg-amberx px-5 py-4 text-white">
        <p className="text-base font-semibold uppercase tracking-wide opacity-90">
          {pick(lang, `1930 Freeze Request · Sawaal ${result.followUpTurn} / ${result.maxFollowUpTurns ?? 2}`, `1930 Freeze Request · Question ${result.followUpTurn} of ${result.maxFollowUpTurns ?? 2}`)}
        </p>
        <h2 id="followup-heading" className="mt-1 text-2xl font-extrabold leading-snug">
          {pick(lang, 'Ghabraiye mat — hum saath hain', "Don't worry — we're with you")}
        </h2>
      </div>

      <div className="space-y-5 px-5 py-5">
        <MiniTimer endsAt={result.goldenHour?.goldenHourEndsAt} lang={lang} />

        <div>
          <p className="text-2xl font-semibold leading-relaxed text-ink" lang={result.detectedLanguage}>
            {result.spokenReply}
          </p>
          <button type="button" onClick={onReplay} className="btn-ghost mt-3">
            <Volume2 aria-hidden className={cx('h-5 w-5', speaking && 'animate-pulse')} />
            {pick(lang, 'Sunne ke liye dabayein', 'Play Audio Again')}
          </button>
        </div>

        <CorrectionBadge corrections={result.correctionsApplied} lang={lang} />

        <div>
          <h3 className="text-lg font-bold">{pick(lang, '1930 ke liye zaroori baatein', 'Facts the 1930 operator needs')}</h3>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {Object.keys(SLOT_META).map((slot) => (
              <SlotPill key={slot} slot={slot} value={slots[slot]} asked={result.askedSlots?.includes(slot)} unknown={result.unknownSlots?.includes(slot)} lang={lang} />
            ))}
          </ul>
        </div>

        {children}

        <div className="grid gap-3 sm:grid-cols-2">
          <button type="button" onClick={onDontKnow} disabled={busy} className="btn-ghost">
            <CircleHelp aria-hidden className="h-5 w-5" />
            {pick(lang, 'Yaad nahi / Pata nahi', "I don't know")}
          </button>
          <button type="button" onClick={onSkip} disabled={busy} className="btn bg-crimson text-white hover:bg-crimson-dark">
            <FileWarning aria-hidden className="h-5 w-5" />
            {pick(lang, 'Abhi packet banaiye', 'Generate Packet Now')}
          </button>
        </div>
        <p className="text-center text-base text-ink-muted">
          {pick(lang, 'Jitni jaankari hai, utne se hi 1930 packet ban jayega.', 'The 1930 packet will be built with whatever is available.')}
        </p>
      </div>
    </article>
  );
}
