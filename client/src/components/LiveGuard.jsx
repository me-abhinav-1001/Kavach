import { Ear, Lock, PhoneOff, ShieldAlert, ShieldCheck, ShieldQuestion, Square, AlertTriangle } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';
import { cx } from '../lib/ui.js';

const LOOK = {
  SAFE: { ring: 'ring-emerald-500', band: 'from-emerald-600 to-teal-700', Icon: ShieldCheck },
  CAUTION: { ring: 'ring-blue-600', band: 'from-blue-700 to-indigo-600', Icon: ShieldQuestion },
  HIGH: { ring: 'ring-amber-600', band: 'from-amber-600 to-orange-700', Icon: AlertTriangle },
  CRITICAL: { ring: 'ring-red-700', band: 'from-red-700 to-rose-600', Icon: ShieldAlert },
};

/** Loud, unmistakable two-tone alarm (Web Audio) — the call may be noisy. */
let alarmCtx = null;
export function playAlarm() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    alarmCtx = alarmCtx ?? new Ctx();
    const ctx = alarmCtx;
    for (let i = 0; i < 6; i += 1) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime + i * 0.22;
      osc.type = 'square';
      osc.frequency.value = i % 2 ? 660 : 880;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.21);
    }
  } catch {
    /* the spoken warning still plays */
  }
  navigator.vibrate?.([400, 150, 400, 150, 800]);
}

/** Home-screen entry: start Live Guard. */
export function GuardEntry({ onStart, onDemo, busy }) {
  const { t } = useI18n();
  return (
    <div>
    <button
      type="button"
      onClick={onStart}
      disabled={busy}
      className="card lift sheen flex w-full items-start gap-3 bg-gradient-to-br from-white/85 via-white/70 to-emerald-50/80 p-4 text-left ring-2 ring-emerald-600/60 disabled:opacity-60"
    >
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-md shadow-emerald-600/30">
        <Ear aria-hidden className="h-6 w-6" />
      </span>
      <span>
        <span className="block text-lg font-bold leading-snug">{t('guard.quickTitle')}</span>
        <span className="block text-base text-ink-muted">{t('guard.quickBody')}</span>
        {/* Phones don't let any app hear a live call on the same phone: point one-phone users to the flow that works. */}
        <span className="mt-1 block text-sm font-semibold text-ink-soft">{t('guard.onePhone')}</span>
      </span>
    </button>
    {onDemo && (
      <button type="button" onClick={onDemo} disabled={busy} className="min-h-[44px] mt-2 px-1 text-base font-semibold text-emerald-800 underline underline-offset-4 disabled:opacity-60">
        {t('guard.demo')}
      </button>
    )}
    </div>
  );
}

/** The listening screen: live status, what was heard, one big Stop button. */
export function LiveGuardPanel({ guard, level = 'SAFE', heard = [], onStop }) {
  const { t } = useI18n();
  const look = LOOK[level] ?? LOOK.SAFE;
  const { Icon } = look;
  const pulse = Math.min(1, guard.level * 4);
  return (
    <section className={cx('animate-rise overflow-hidden rounded-3xl bg-white ring-4', look.ring)} aria-labelledby="guard-title" aria-live="assertive">
      <div className={cx('flex items-center gap-4 bg-gradient-to-br px-5 py-5 text-white sm:px-7', look.band)}>
        <span className="relative grid h-16 w-16 shrink-0 place-items-center rounded-full bg-white/15 ring-1 ring-white/40">
          {guard.active && (
            <span aria-hidden className="absolute inset-0 rounded-full bg-white/25" style={{ transform: `scale(${1 + pulse * 0.6})`, transition: 'transform 120ms linear' }} />
          )}
          <Icon aria-hidden className="relative h-9 w-9" />
        </span>
        <div>
          <h2 id="guard-title" className="text-2xl font-extrabold leading-tight">
            {t('guard.title')}
          </h2>
          <p className="text-xl font-semibold opacity-95">{t(`guard.status.${level}`)}</p>
        </div>
      </div>
      <div className="space-y-4 px-5 py-5 sm:px-7">
        {!guard.supported ? (
          <p className="rounded-2xl bg-amber-50 px-4 py-3 text-lg text-amber-900 ring-1 ring-amber-200">{t('guard.unsupported')}</p>
        ) : (
          <p className="text-lg text-ink">{t('guard.howto')}</p>
        )}
        {guard.error && <p className="rounded-2xl bg-crimson-soft px-4 py-3 text-lg text-crimson-dark ring-1 ring-red-200">{t('guard.micError')}</p>}
        <div>
          <h3 className="text-base font-semibold uppercase tracking-wide text-ink-muted">{t('guard.heard')}</h3>
          <ul className="mt-2 space-y-2">
            {heard.slice(-4).map((h) => (
              <li key={h.id} className={cx('rounded-2xl px-4 py-2 text-lg ring-1', h.level === 'CRITICAL' ? 'bg-red-50 ring-red-200' : h.level === 'HIGH' ? 'bg-amber-50 ring-amber-200' : 'bg-calm-panel ring-slate-200')}>
                “{h.text}”
              </li>
            ))}
            {guard.interim && <li className="px-4 text-lg italic text-ink-muted">“{guard.interim}”</li>}
            {!heard.length && !guard.interim && <li className="px-4 text-lg italic text-ink-muted">…</li>}
          </ul>
        </div>
        <button type="button" onClick={onStop} className="btn w-full bg-gradient-to-br from-slate-800 to-slate-950 text-white">
          <Square aria-hidden className="h-5 w-5" />
          {t('guard.stop')}
        </button>
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <Lock aria-hidden className="h-4 w-4" />
          {t('guard.privacy')}
        </p>
      </div>
    </section>
  );
}

/** Full-screen "HANG UP NOW" — shown the instant Live Guard hears a scam. Tap (or wait) to continue. */
export function HangUpTakeover({ title, onDismiss }) {
  const { t } = useI18n();
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="takeover-title"
      onClick={onDismiss}
      className="alarm-pulse fixed inset-0 z-[70] flex cursor-pointer flex-col items-center justify-center gap-6 px-6 text-center text-white"
    >
      <span className="grid h-28 w-28 animate-pop place-items-center rounded-full bg-white/15 ring-4 ring-white/60">
        <PhoneOff aria-hidden className="h-16 w-16" />
      </span>
      <h2 id="takeover-title" className="text-5xl font-black leading-tight tracking-tight sm:text-7xl">
        {t('takeover.hangUp')}
      </h2>
      {title && <p className="rounded-full bg-white/15 px-5 py-2 text-2xl font-bold ring-1 ring-white/40">{title}</p>}
      <p className="max-w-xl text-2xl font-semibold opacity-95">{t('takeover.sub')}</p>
      <button type="button" onClick={onDismiss} className="btn mt-2 bg-white text-red-800">
        {t('takeover.tap')}
      </button>
    </div>
  );
}
