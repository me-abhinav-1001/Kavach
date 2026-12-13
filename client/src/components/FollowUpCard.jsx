import { CheckCircle2, CircleHelp, FileWarning, Timer, Volume2 } from 'lucide-react';
import CorrectionBadge from './CorrectionBadge.jsx';
import { formatClock, useCountdown } from '../hooks/useCountdown.js';
import { useI18n } from '../i18n/index.jsx';
import { cx, formatAgo, formatINR } from '../lib/ui.js';

export const SLOTS = ['amount', 'bank', 'channel', 'timeElapsed', 'suspectContact'];
/** A fact for display. Time is rebuilt from the minute count so it reads in the interface language. */
export const formatSlot = (slot, value, { t, display, minutesAgo } = {}) => {
  if (slot === 'amount') return formatINR(value);
  if (slot === 'timeElapsed' && t && display !== 'en' && Number.isFinite(minutesAgo)) return formatAgo(minutesAgo, t);
  return value;
};

function SlotPill({ slot, value, asked, unknown, minutesAgo }) {
  const { t, display } = useI18n();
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
        <span className="font-semibold">{t(`slot.${slot}`)}:</span>{' '}
        {filled ? formatSlot(slot, value, { t, display, minutesAgo }) : unknown ? t('followup.notKnown') : asked ? t('followup.asking') : '—'}
      </span>
    </li>
  );
}

function MiniTimer({ endsAt }) {
  const { t } = useI18n();
  const ms = useCountdown(endsAt);
  return (
    <p className="flex items-center gap-2 text-lg font-bold text-crimson-dark">
      <Timer aria-hidden className="h-5 w-5" />
      {ms === null ? t('followup.timerUnknown') : (
        <>
          {t('followup.timerLeft')} <span className="tabular-nums">{formatClock(ms)}</span>
        </>
      )}
    </p>
  );
}

/** Flow B, mid-intake — what we already know + ONE calm question. */
export default function FollowUpCard({ result, onReplay, speaking, onSkip, onDontKnow, busy, children }) {
  const { t } = useI18n();
  const slots = result.extractedSlots;
  return (
    <article className="animate-rise overflow-hidden rounded-3xl border-4 border-amber-700 bg-amber-700 shadow-[0_18px_44px_-16px_rgba(180,83,9,0.5)]" aria-labelledby="followup-heading">
      <div className="bg-gradient-to-br from-amber-700 to-orange-700 px-5 py-4 text-white sm:px-7">
        <p className="text-base font-semibold uppercase tracking-wide opacity-90">{t('followup.badge', { n: result.followUpTurn, total: result.maxFollowUpTurns ?? 2 })}</p>
        <h2 id="followup-heading" className="mt-1 text-2xl font-extrabold leading-snug">
          {t('followup.title')}
        </h2>
      </div>
      <div className="grid gap-6 bg-white px-5 py-5 sm:px-7 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <MiniTimer endsAt={result.goldenHour?.goldenHourEndsAt} />
          <div>
            <p className="text-2xl font-semibold leading-relaxed text-ink" lang={result.replyLanguage}>
              {result.spokenReply}
            </p>
            <button type="button" onClick={onReplay} className="btn-ghost mt-3">
              <Volume2 aria-hidden className={cx('h-5 w-5', speaking && 'animate-pulse')} />
              {t('verdict.play')}
            </button>
          </div>
          {children}
        </div>
        <div className="space-y-5">
          <CorrectionBadge corrections={result.correctionsApplied} details={result.correctionDetails} />
          <div>
            <h3 className="text-lg font-bold">{t('followup.facts')}</h3>
            <ul className="mt-2 grid gap-2">
              {SLOTS.map((slot) => (
                <SlotPill key={slot} slot={slot} value={slots[slot]} minutesAgo={slots.minutesAgo} asked={result.askedSlots?.includes(slot)} unknown={result.unknownSlots?.includes(slot)} />
              ))}
            </ul>
          </div>
          <div className="grid gap-3">
            <button type="button" onClick={onDontKnow} disabled={busy} className="btn-ghost">
              <CircleHelp aria-hidden className="h-5 w-5" />
              {t('followup.dontKnow')}
            </button>
            <button type="button" onClick={onSkip} disabled={busy} className="btn bg-crimson text-white hover:bg-crimson-dark">
              <FileWarning aria-hidden className="h-5 w-5" />
              {t('followup.generate')}
            </button>
            <p className="text-center text-base text-ink-muted">{t('followup.generateNote')}</p>
          </div>
        </div>
      </div>
    </article>
  );
}
