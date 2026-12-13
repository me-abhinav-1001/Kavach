import { useState } from 'react';
import { ExternalLink, FileText, Landmark, Mail, MessageCircle, Phone, RotateCcw, Siren, Volume2 } from 'lucide-react';
import CopyButton from './CopyButton.jsx';
import CorrectionBadge from './CorrectionBadge.jsx';
import FamilyAlerts from './FamilyAlerts.jsx';
import { SLOTS, formatSlot } from './FollowUpCard.jsx';
import { formatClock, useCountdown } from '../hooks/useCountdown.js';
import { useI18n } from '../i18n/index.jsx';
import { cx, formatISTShort } from '../lib/ui.js';

function GoldenHourTimer({ packet }) {
  const { t, locale } = useI18n();
  const ms = useCountdown(packet.goldenHourEndsAt);
  const expired = ms === 0;
  const pct = ms === null ? 100 : Math.round((ms / 3600000) * 100);
  return (
    <div className="bg-gradient-to-br from-red-700 via-red-700 to-rose-600 px-5 py-5 text-white sm:px-7">
      <div className="flex items-center gap-2 text-base font-semibold uppercase tracking-wide opacity-90">
        <Siren aria-hidden className="h-5 w-5" />
        {t('packet.header')}
      </div>
      {expired ? (
        <p className="mt-2 text-2xl font-extrabold leading-snug">{t('packet.passed')}</p>
      ) : (
        <>
          <p className="mt-1 text-lg">{t('packet.timeLeft')}</p>
          <p className="text-6xl font-black tabular-nums leading-none" role="timer" aria-live="off">
            {formatClock(ms ?? packet.goldenHourRemainingMinutes * 60000)}
          </p>
          <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-white/25" aria-hidden>
            <div className="h-full rounded-full bg-white transition-[width] duration-1000" style={{ width: `${pct}%` }} />
          </div>
        </>
      )}
      <p className="mt-2 text-base opacity-90">
        {packet.goldenHourBasis === 'reported_time' ? t('packet.debitedAt', { time: formatISTShort(packet.incidentAt, locale) }) : t('packet.timeUnknown')}
      </p>
      <a href="tel:1930" className="btn mt-4 flex w-full bg-white py-4 text-2xl text-crimson-dark hover:bg-red-50">
        <Phone aria-hidden className="h-7 w-7" />
        {t('packet.callNow')}
      </a>
    </div>
  );
}

function Section({ step, icon: Icon, title, children }) {
  return (
    <section className="card animate-rise p-5 sm:p-6">
      <h3 className="flex min-w-0 items-center gap-3 text-xl font-bold [overflow-wrap:anywhere]">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-slate-700 to-slate-950 text-base font-bold text-white shadow-sm">{step}</span>
        <Icon aria-hidden className="h-6 w-6 shrink-0 text-ink-soft" />
        {title}
      </h3>
      <div className="mt-4 space-y-3">{children}</div>
    </section>
  );
}

/** Flow B complete — the four Golden-Hour artifacts, each one tap away. */
export default function FreezePacket({ result, onSpeak, speaking, onReplay, onReset }) {
  const { t, display } = useI18n();
  const packet = result.actionPacket;
  const [scriptLang, setScriptLang] = useState(display === 'en' ? 'en' : display === 'hi-Latn' ? 'hi' : 'dev');
  const LINES = { dev: packet.call1930LinesDevanagari ?? packet.call1930LinesHindi, hi: packet.call1930LinesHindi, en: packet.call1930Lines };
  const lines = LINES[scriptLang];
  const slots = result.extractedSlots;
  const readAloud = () =>
    scriptLang === 'en' ? onSpeak(packet.call1930Lines.join(' '), 'en-IN') : onSpeak(LINES.dev.join(' '), 'hi-IN', { fallbackText: packet.call1930LinesHindi.join(' ') });

  return (
    <article className="space-y-4" aria-labelledby="packet-heading">
      <h2 id="packet-heading" className="sr-only">
        {t('packet.header')}
      </h2>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="animate-rise overflow-hidden rounded-3xl border-4 border-red-700 bg-red-700 shadow-[0_18px_44px_-16px_rgba(185,28,28,0.55)]">
          <GoldenHourTimer packet={packet} />
          <div className="space-y-4 bg-white px-5 py-5 sm:px-7">
            <p className="text-xl font-medium leading-relaxed" lang={result.replyLanguage}>
              {result.spokenReply}
            </p>
            <button type="button" onClick={onReplay} className="btn-ghost">
              <Volume2 aria-hidden className={cx('h-5 w-5', speaking && 'animate-pulse')} />
              {t('verdict.play')}
            </button>
            <CorrectionBadge corrections={result.correctionsApplied} details={result.correctionDetails} />
            <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {SLOTS.map((slot) => (
                <div key={slot} className="rounded-2xl bg-calm-panel px-4 py-2 ring-1 ring-slate-200">
                  <dt className="text-sm font-semibold uppercase tracking-wide text-ink-muted">{t(`slot.${slot}`)}</dt>
                  <dd className="text-lg font-semibold">{slots[slot] !== null && slots[slot] !== undefined ? formatSlot(slot, slots[slot], { t, display, minutesAgo: slots.minutesAgo }) : t('packet.notKnown')}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        <div className="space-y-4">
          <Section step={1} icon={Phone} title={t('packet.step1')}>
            <div role="group" aria-label={t('header.language')} className="flex w-full rounded-full bg-slate-100 p-1 sm:inline-flex sm:w-auto">
              {[
                ['dev', 'हिंदी'],
                ['hi', 'Hinglish'],
                ['en', 'English'],
              ].map(([code, label]) => (
                <button key={code} type="button" onClick={() => setScriptLang(code)} aria-pressed={scriptLang === code} className={cx('min-h-[44px] flex-1 rounded-full px-2 text-base sm:flex-none sm:px-4 font-bold', scriptLang === code ? 'bg-ink text-white' : 'text-ink-soft')}>
                  {label}
                </button>
              ))}
            </div>
            <ol className="space-y-3">
              {lines.map((line, i) => (
                <li key={i} lang={scriptLang === 'en' ? 'en' : 'hi'} className="flex gap-3 rounded-2xl bg-amberx-soft px-4 py-3 text-2xl font-semibold leading-snug text-ink ring-1 ring-amber-200">
                  <span className="text-amberx">{i + 1}.</span>
                  <span>{line}</span>
                </li>
              ))}
            </ol>
            <div className="grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={readAloud} className="btn-ghost">
                <Volume2 aria-hidden className="h-5 w-5" />
                {t('packet.readAloud')}
              </button>
              <CopyButton text={lines.join('\n')} />
            </div>
          </Section>

          <Section step={2} icon={MessageCircle} title={t('packet.step4')}>
            <FamilyAlerts alerts={packet.familyAlerts} labelKey="packet.whatsappNamed" familyKey="packet.whatsappFamily" />
            <CopyButton text={packet.familyWhatsAppText} />
          </Section>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Section step={3} icon={FileText} title={t('packet.step2')}>
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] rounded-2xl bg-calm-panel p-4 font-sans text-base leading-relaxed ring-1 ring-slate-200">{packet.ncrpSummary}</pre>
          <div className="grid gap-3 sm:grid-cols-2">
            <CopyButton text={packet.ncrpSummary} label={t('packet.copySummary')} />
            <a href="https://cybercrime.gov.in" target="_blank" rel="noopener noreferrer" className="btn-ghost">
              <ExternalLink aria-hidden className="h-5 w-5" />
              {t('packet.openPortal')}
            </a>
          </div>
        </Section>

        <Section step={4} icon={Landmark} title={t('packet.step3')}>
          <p className="rounded-2xl bg-calm-panel px-4 py-3 text-base font-semibold ring-1 ring-slate-200 [overflow-wrap:anywhere]">{packet.bankDisputeSubject}</p>
          <details className="rounded-2xl bg-calm-panel ring-1 ring-slate-200">
            <summary className="cursor-pointer px-4 py-3 text-base font-semibold">{t('packet.viewEmail')}</summary>
            <pre className="whitespace-pre-wrap [overflow-wrap:anywhere] px-4 pb-4 font-sans text-base leading-relaxed">{packet.bankDisputeBody}</pre>
          </details>
          <div className="grid gap-3 sm:grid-cols-2">
            <a href={packet.bankDisputeMailto} className="btn bg-blue-800 text-white hover:bg-blue-900">
              <Mail aria-hidden className="h-5 w-5" />
              {t('packet.openEmail')}
            </a>
            <CopyButton text={`Subject: ${packet.bankDisputeSubject}\n\n${packet.bankDisputeBody}`} label={t('packet.copyEmail')} />
          </div>
          <p className="text-base text-ink-muted">{t('packet.emailNote')}</p>
        </Section>
      </div>

      <section className="rounded-3xl bg-white p-5 ring-1 ring-slate-200">
        <h3 className="text-lg font-bold">{t('packet.doNotNow')}</h3>
        <ul className="mt-2 list-disc space-y-1 pl-6 text-lg">
          {result.doNotRules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </section>

      <button type="button" onClick={onReset} className="min-h-[44px] mx-auto flex items-center gap-2 py-2 text-base font-semibold text-blue-800 underline underline-offset-4">
        <RotateCcw aria-hidden className="h-4 w-4" />
        {t('packet.newCase')}
      </button>
    </article>
  );
}
