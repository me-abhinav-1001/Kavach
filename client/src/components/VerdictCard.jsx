import { AlertTriangle, Ban, IndianRupee, RotateCcw, ShieldAlert, ShieldCheck, ShieldQuestion, Volume2 } from 'lucide-react';
import FamilyAlerts from './FamilyAlerts.jsx';
import WhyPanel from './WhyPanel.jsx';
import { RecoveryChips } from './Recovery.jsx';
import LinkReport from './LinkReport.jsx';
import ClarifyBox from './Clarify.jsx';
import { useI18n } from '../i18n/index.jsx';
import { cx } from '../lib/ui.js';

// Same meaning as before (red / amber / blue / green), with a soft gradient and glow.
const STYLES = {
  CRITICAL: { band: 'bg-gradient-to-br from-red-700 via-red-700 to-rose-600 text-white', ring: 'border-red-700 bg-red-700 shadow-[0_18px_44px_-16px_rgba(185,28,28,0.55)]', icon: 'text-crimson', Icon: ShieldAlert },
  HIGH: { band: 'bg-gradient-to-br from-amber-700 to-orange-700 text-white', ring: 'border-amber-700 bg-amber-700 shadow-[0_18px_44px_-16px_rgba(180,83,9,0.5)]', icon: 'text-amberx', Icon: AlertTriangle },
  CAUTION: { band: 'bg-gradient-to-br from-blue-800 to-indigo-600 text-white', ring: 'border-blue-800 bg-blue-800 shadow-[0_18px_44px_-16px_rgba(30,64,175,0.45)]', icon: 'text-blue-800', Icon: ShieldQuestion },
  SAFE: { band: 'bg-gradient-to-br from-emerald-700 to-teal-700 text-white', ring: 'border-emerald-700 bg-emerald-700 shadow-[0_18px_44px_-16px_rgba(4,120,87,0.45)]', icon: 'text-emeraldx', Icon: ShieldCheck },
};

/** Flow A — the verdict: what to do first, then what not to do, then why. */
export default function VerdictCard({ result, onReplay, speaking, onEscalate, onReset, onRecover, onClarify, clarifyUnsure, busy }) {
  const { t } = useI18n();
  const style = result.offTopic ? STYLES.CAUTION : STYLES[result.riskLevel] ?? STYLES.HIGH;
  const { Icon } = style;
  const named = ['HIGH', 'CRITICAL'].includes(result.riskLevel);

  return (
    <article className={cx('animate-rise overflow-hidden rounded-3xl border-4', style.ring)} aria-labelledby="verdict-heading">
      <div className={cx('px-5 py-5 sm:px-7', style.band)}>
        <div className="flex items-start gap-3">
          <span className="grid h-14 w-14 shrink-0 animate-pop place-items-center rounded-2xl bg-white/15 ring-1 ring-white/30 [animation-delay:150ms]">
            <Icon aria-hidden className="h-9 w-9" />
          </span>
          <div>
            <h2 id="verdict-heading" className="text-3xl font-extrabold leading-tight">
              {result.offTopic ? t('verdict.offTopic') : t(`verdict.${result.riskLevel}`)}
            </h2>
            {named && <p className="mt-1 text-xl font-semibold opacity-95">{result.scamTitleLocal ?? result.scamTitle}</p>}
            {result.aiReview?.mode === 'ai_only' && (
              <p className="mt-2 inline-block rounded-full bg-white/20 px-3 py-1 text-sm font-semibold">{t('verdict.aiOnly', { level: t(`level.${result.aiReview.ruleLevel ?? 'SAFE'}`) })}</p>
            )}
            {result.aiOnlyNotice && <p className="mt-2 text-sm font-medium opacity-90">{result.aiOnlyNotice}</p>}
          </div>
        </div>
      </div>

      <div className="grid gap-6 bg-white px-5 py-5 sm:px-7 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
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
          {result.clarify && onClarify && <ClarifyBox kind={result.clarify} onAnswer={onClarify} busy={busy} unsureNote={clarifyUnsure} />}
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
          <LinkReport links={result.links} />
          {result.riskLevel !== 'SAFE' && onRecover && (
            <RecoveryChips onPick={onRecover} picked={result.recovery?.plans?.map((p) => p.id)} busy={busy} />
          )}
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
          <button type="button" onClick={onReset} className="min-h-[44px] flex items-center gap-2 text-base font-semibold text-blue-800 underline underline-offset-4">
            <RotateCcw aria-hidden className="h-4 w-4" />
            {t('verdict.newQuestion')}
          </button>
        </div>
      </div>
    </article>
  );
}
