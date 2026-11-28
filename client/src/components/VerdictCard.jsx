import { AlertTriangle, Ban, IndianRupee, RotateCcw, ShieldAlert, ShieldCheck, ShieldQuestion, Volume2 } from 'lucide-react';
import FamilyAlerts from './FamilyAlerts.jsx';
import WhyPanel from './WhyPanel.jsx';
import { useI18n } from '../i18n/index.jsx';
import { cx } from '../lib/ui.js';

const STYLES = {
  CRITICAL: { band: 'bg-crimson text-white', ring: 'ring-crimson', icon: 'text-crimson', Icon: ShieldAlert },
  HIGH: { band: 'bg-amberx text-white', ring: 'ring-amberx', icon: 'text-amberx', Icon: AlertTriangle },
  CAUTION: { band: 'bg-blue-800 text-white', ring: 'ring-blue-800', icon: 'text-blue-800', Icon: ShieldQuestion },
  SAFE: { band: 'bg-emeraldx text-white', ring: 'ring-emeraldx', icon: 'text-emeraldx', Icon: ShieldCheck },
};

/** Flow A — the verdict: what to do first, then what not to do, then why. */
export default function VerdictCard({ result, onReplay, speaking, onEscalate, onReset, busy }) {
  const { t } = useI18n();
  const style = STYLES[result.riskLevel] ?? STYLES.HIGH;
  const { Icon } = style;
  const named = ['HIGH', 'CRITICAL'].includes(result.riskLevel);

  return (
    <article className={cx('overflow-hidden rounded-3xl bg-white shadow-md ring-4', style.ring)} aria-labelledby="verdict-heading">
      <div className={cx('px-5 py-5 sm:px-7', style.band)}>
        <div className="flex items-start gap-3">
          <Icon aria-hidden className="h-12 w-12 shrink-0" />
          <div>
            <h2 id="verdict-heading" className="text-3xl font-extrabold leading-tight">
              {t(`verdict.${result.riskLevel}`)}
            </h2>
            {named && <p className="mt-1 text-xl font-semibold opacity-95">{result.scamTitleLocal ?? result.scamTitle}</p>}
          </div>
        </div>
      </div>

      <div className="grid gap-6 px-5 py-5 sm:px-7 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <div>
            <p className="text-xl font-medium leading-relaxed text-ink" lang={result.replyLanguage}>
              {result.spokenReply}
            </p>
            <button type="button" onClick={onReplay} className="btn-ghost mt-3">
              <Volume2 aria-hidden className={cx('h-5 w-5', speaking && 'animate-pulse')} />
              {t('verdict.play')}
            </button>
          </div>
          <section>
            <h3 className="text-xl font-bold">{t('verdict.doNot')}</h3>
            <ul className="mt-2 space-y-2">
              {result.doNotRules.map((rule) => (
                <li key={rule} className="flex items-start gap-3 rounded-2xl bg-calm-panel px-4 py-3 text-lg ring-1 ring-slate-200">
                  <Ban aria-hidden className={cx('mt-1 h-5 w-5 shrink-0', style.icon)} />
                  <span>{rule}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <div className="space-y-5">
          <div className="hidden space-y-2 lg:grid">
            <FamilyAlerts alerts={result.familyAlert?.alerts} />
            <button type="button" onClick={onEscalate} disabled={busy} className="btn bg-white text-crimson ring-2 ring-crimson hover:bg-crimson-soft">
              <IndianRupee aria-hidden className="h-5 w-5" />
              {t('verdict.alreadySent')}
            </button>
          </div>
          {result.riskLevel !== 'SAFE' && <WhyPanel reasons={result.reasons} />}
          <button type="button" onClick={onReset} className="flex items-center gap-2 text-base font-semibold text-blue-800 underline underline-offset-4">
            <RotateCcw aria-hidden className="h-4 w-4" />
            {t('verdict.newQuestion')}
          </button>
        </div>
      </div>
    </article>
  );
}
