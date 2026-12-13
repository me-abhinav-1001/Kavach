import { BookOpen, HeartHandshake, IndianRupee, Languages, Lock, Phone, PhoneIncoming, Plug, ShieldCheck, Sparkles, UserPlus } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';

/** The two situations a frightened senior is in — one tap each. */
export function QuickActions({ onSuspicious, onMoneyLost, busy }) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="quick-title">
      <h2 id="quick-title" className="mb-2 px-1 text-xl font-bold">
        {t('quick.title')}
      </h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <button type="button" onClick={onSuspicious} disabled={busy} className="card lift flex items-start gap-3  p-4 text-left disabled:opacity-60">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-slate-100 text-slate-700">
            <PhoneIncoming aria-hidden className="h-6 w-6" />
          </span>
          <span>
            <span className="block text-lg font-bold leading-snug">{t('quick.callTitle')}</span>
            <span className="block text-base text-ink-muted">{t('quick.callBody')}</span>
          </span>
        </button>
        <button type="button" onClick={onMoneyLost} disabled={busy} className="card lift flex items-start gap-3  p-4 text-left disabled:opacity-60">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-red-50 text-red-700">
            <IndianRupee aria-hidden className="h-6 w-6" />
          </span>
          <span>
            <span className="block text-lg font-bold leading-snug">{t('quick.lostTitle')}</span>
            <span className="block text-base text-ink-muted">{t('quick.lostBody')}</span>
          </span>
        </button>
      </div>
    </section>
  );
}

/** Friendly, non-blocking prompt to add an SOS contact (with a demo shortcut for judges). */
export function SetupCard({ onAddContact, onLoadDemo }) {
  const { t } = useI18n();
  return (
    <section className="card p-5" aria-labelledby="setup-title">
      <div className="flex items-start gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-slate-100 text-slate-700">
          <HeartHandshake aria-hidden className="h-6 w-6" />
        </span>
        <div>
          <h2 id="setup-title" className="text-xl font-bold leading-snug">
            {t('setup.title')}
          </h2>
          <p className="mt-1 text-base text-ink-soft">{t('setup.body')}</p>
        </div>
      </div>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <button type="button" onClick={onAddContact} className="btn bg-slate-900 text-white hover:bg-slate-800">
          <UserPlus aria-hidden className="h-5 w-5" />
          {t('setup.add')}
        </button>
        <button type="button" onClick={onLoadDemo} className="min-h-[44px] px-2 py-2 text-base font-semibold text-ink-soft underline underline-offset-4">
          {t('setup.demo')}
        </button>
      </div>
    </section>
  );
}

/** What Kavach stands on, at a glance — for the senior's family, and for a room of judges. */
export function TrustStrip() {
  const { t } = useI18n();
  const items = [
    [Languages, t('trust.languages')],
    [ShieldCheck, t('trust.rules')],
    [Plug, t('trust.noKeys')],
    [Phone, t('trust.helpline')],
    [Lock, t('trust.private')],
  ];
  return (
    <ul className="card grid gap-x-6 gap-y-1 p-4 sm:grid-cols-2" aria-label={t('trust.label')}>
      {items.map(([Icon, text]) => (
        <li key={text} className="flex min-h-[44px] items-center gap-3 text-base font-semibold text-ink-soft">
          <Icon aria-hidden className="h-5 w-5 shrink-0 text-slate-500" />
          {text}
        </li>
      ))}
    </ul>
  );
}

export function HowItWorks() {
  const { t } = useI18n();
  const items = [
    [Languages, t('how.one'), 'bg-slate-100 text-slate-700'],
    [ShieldCheck, t('how.two'), 'bg-slate-100 text-slate-700'],
    [BookOpen, t('how.three'), 'bg-slate-100 text-slate-700'],
  ];
  return (
    <section className="card p-5" aria-labelledby="how-title">
      <h2 id="how-title" className="flex items-center gap-2 text-lg font-bold">
        <Sparkles aria-hidden className="h-5 w-5 text-slate-500" />
        {t('how.title')}
      </h2>
      <ul className="mt-3 space-y-2.5">
        {items.map(([Icon, text, tone]) => (
          <li key={text} className="flex items-center gap-3 text-base text-ink-soft">
            <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${tone}`}>
              <Icon aria-hidden className="h-5 w-5" />
            </span>
            {text}
          </li>
        ))}
      </ul>
    </section>
  );
}
