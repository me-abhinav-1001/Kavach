import { AppWindow, CreditCard, IdCard, KeyRound, Link2, MessageSquareLock, Phone, Volume2, Wrench } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';
import { cx } from '../lib/ui.js';

export const RECOVERY_ACTIONS = [
  { id: 'OTP_SHARED', Icon: MessageSquareLock },
  { id: 'PIN_SHARED', Icon: KeyRound },
  { id: 'CARD_SHARED', Icon: CreditCard },
  { id: 'APP_INSTALLED', Icon: AppWindow },
  { id: 'LINK_CLICKED', Icon: Link2 },
  { id: 'ID_SHARED', Icon: IdCard },
];

/** "Already did something?" — one tap per action, big targets, on the verdict. */
export function RecoveryChips({ onPick, picked = [], busy }) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="recovery-heading">
      <h3 id="recovery-heading" className="text-xl font-bold">
        {t('recovery.heading')}
      </h3>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {RECOVERY_ACTIONS.map(({ id, Icon }) => {
          const on = picked.includes(id);
          return (
            <button
              key={id}
              type="button"
              disabled={busy}
              aria-pressed={on}
              onClick={() => onPick(id)}
              className={cx(
                'flex min-h-[56px] items-center gap-3 rounded-2xl px-4 py-3 text-left text-lg font-semibold ring-2 transition',
                on ? 'bg-amber-50 text-amber-900 ring-amber-600' : 'bg-white text-ink ring-slate-300 hover:ring-amber-600',
              )}
            >
              <Icon aria-hidden className="h-6 w-6 shrink-0 text-amber-700" />
              <span>{t(`recovery.action.${id}`)}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Numbered recovery steps for what the senior already did, with 1930 always one tap away. */
export function RecoveryCard({ recovery, onPlay, speaking }) {
  const { t } = useI18n();
  if (!recovery?.plans?.length) return null;
  return (
    <article id="recovery-card" className="animate-rise scroll-mt-24 overflow-hidden rounded-3xl border-4 border-amber-600 bg-white shadow-[0_18px_44px_-16px_rgba(180,83,9,0.45)]" aria-labelledby="recovery-card-title">
      <div className="flex items-center gap-3 bg-gradient-to-br from-amber-600 to-orange-600 px-5 py-4 text-white sm:px-7">
        <Wrench aria-hidden className="h-8 w-8 shrink-0" />
        <div>
          <h2 id="recovery-card-title" className="text-2xl font-extrabold leading-tight">
            {t('recovery.cardTitle')}
          </h2>
          <p className="text-lg opacity-95">{recovery.intro}</p>
        </div>
      </div>
      <div className="space-y-5 px-5 py-5 sm:px-7">
        {recovery.plans.map((plan) => (
          <section key={plan.id}>
            <h3 className="text-xl font-bold text-amber-900">{plan.title}</h3>
            <ol className="mt-2 space-y-2">
              {plan.steps.map((step, i) => (
                <li key={step} className="flex items-start gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-lg ring-1 ring-amber-200">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-amber-700 text-base font-bold text-white">{i + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </section>
        ))}
        <p className="rounded-2xl bg-crimson-soft px-4 py-3 text-lg font-semibold text-crimson-dark ring-1 ring-red-200">{recovery.moneyGone}</p>
        <div className="flex flex-wrap gap-3">
          <a href="tel:1930" className="btn bg-crimson text-white">
            <Phone aria-hidden className="h-5 w-5" />
            {t('packet.call')}
          </a>
          {onPlay && (
            <button type="button" onClick={onPlay} className="btn-ghost">
              <Volume2 aria-hidden className={cx('h-5 w-5', speaking && 'animate-pulse')} />
              {t('recovery.play')}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
