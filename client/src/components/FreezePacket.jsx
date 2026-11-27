import { useState } from 'react';
import { ExternalLink, FileText, Landmark, Mail, MessageCircle, Phone, RotateCcw, Siren, Volume2 } from 'lucide-react';
import CopyButton from './CopyButton.jsx';
import CorrectionBadge from './CorrectionBadge.jsx';
import { SLOT_META } from './FollowUpCard.jsx';
import { formatClock, useCountdown } from '../hooks/useCountdown.js';
import { HELPLINE, NCRP_URL } from '../config.js';
import { cx, formatISTShort, isEnglish, pick } from '../lib/ui.js';

function GoldenHourTimer({ packet, lang }) {
  const ms = useCountdown(packet.goldenHourEndsAt);
  const expired = ms === 0;
  const pct = ms === null ? 100 : Math.round((ms / 3600000) * 100);
  return (
    <div className="bg-crimson px-5 py-5 text-white">
      <div className="flex items-center gap-2 text-base font-semibold uppercase tracking-wide opacity-90">
        <Siren aria-hidden className="h-5 w-5" />
        {pick(lang, 'Golden Hour · 1930 Freeze Packet', 'Golden Hour · 1930 Freeze Packet')}
      </div>
      {expired ? (
        <p className="mt-2 text-2xl font-extrabold leading-snug">
          {pick(lang, 'Golden Hour nikal gaya — phir bhi ABHI 1930 par call karein', 'Golden Hour has passed — still call 1930 NOW')}
        </p>
      ) : (
        <>
          <p className="mt-1 text-lg">{pick(lang, 'Paisa rokne ke liye bacha samay', 'Time left to freeze the money')}</p>
          <p className="text-6xl font-black tabular-nums leading-none" role="timer" aria-live="off" aria-label={pick(lang, 'Golden Hour countdown', 'Golden Hour countdown')}>
            {formatClock(ms ?? packet.goldenHourRemainingMinutes * 60000)}
          </p>
          <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-white/25" aria-hidden>
            <div className="h-full rounded-full bg-white transition-[width] duration-1000" style={{ width: `${pct}%` }} />
          </div>
        </>
      )}
      <p className="mt-2 text-base opacity-90">
        {packet.goldenHourBasis === 'reported_time'
          ? pick(lang, `Paisa kata: ${formatISTShort(packet.incidentAt)} IST`, `Money debited: ${formatISTShort(packet.incidentAt)} IST`)
          : pick(lang, 'Samay pakka nahi — abhi se gina ja raha hai', 'Exact time not given — counting from now')}
      </p>
    </div>
  );
}

function Section({ step, icon: Icon, title, children }) {
  return (
    <section className="rounded-3xl bg-white p-5 ring-1 ring-slate-200">
      <h3 className="flex items-center gap-3 text-xl font-bold">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink text-base font-bold text-white">{step}</span>
        <Icon aria-hidden className="h-6 w-6 text-ink-soft" />
        {title}
      </h3>
      <div className="mt-4 space-y-3">{children}</div>
    </section>
  );
}

/** Flow B complete — the four Golden-Hour artifacts, each one tap away. */
export default function FreezePacket({ result, lang, onSpeak, speaking, onReplay, onReset }) {
  const packet = result.actionPacket;
  const [scriptLang, setScriptLang] = useState(isEnglish(lang) ? 'en' : 'dev');
  const LINES = { dev: packet.call1930LinesDevanagari ?? packet.call1930LinesHindi, hi: packet.call1930LinesHindi, en: packet.call1930Lines };
  const lines = LINES[scriptLang];
  // Hindi (either script) is voiced from Devanagari; the Hinglish lines are the no-Hindi-voice fallback.
  const readAloud = () =>
    scriptLang === 'en'
      ? onSpeak(packet.call1930Lines.join(' '), 'en-IN')
      : onSpeak(LINES.dev.join(' '), 'hi-IN', { fallbackText: packet.call1930LinesHindi.join(' ') });
  const slots = result.extractedSlots;

  return (
    <article className="space-y-4" aria-labelledby="packet-heading">
      <div className="overflow-hidden rounded-3xl shadow-md ring-4 ring-crimson">
        <GoldenHourTimer packet={packet} lang={lang} />
        <div className="space-y-4 bg-white px-5 py-5">
          <h2 id="packet-heading" className="sr-only">
            {pick(lang, '1930 Freeze Packet taiyaar hai', '1930 Freeze Packet ready')}
          </h2>
          <p className="text-xl font-medium leading-relaxed" lang={result.detectedLanguage}>
            {result.spokenReply}
          </p>
          <button type="button" onClick={onReplay} className="btn-ghost">
            <Volume2 aria-hidden className={cx('h-5 w-5', speaking && 'animate-pulse')} />
            {pick(lang, 'Sunne ke liye dabayein', 'Play Audio Again')}
          </button>
          <a href={`tel:${HELPLINE}`} className="btn flex w-full bg-crimson py-4 text-2xl text-white hover:bg-crimson-dark">
            <Phone aria-hidden className="h-7 w-7" />
            {pick(lang, 'Abhi 1930 par call karein', 'Call 1930 Now')}
          </a>
          <CorrectionBadge corrections={result.correctionsApplied} lang={lang} />
          <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {Object.entries(SLOT_META).map(([slot, meta]) => (
              <div key={slot} className="rounded-2xl bg-calm-panel px-4 py-2 ring-1 ring-slate-200">
                <dt className="text-sm font-semibold uppercase tracking-wide text-ink-muted">{pick(lang, meta.hi, meta.en)}</dt>
                <dd className="text-lg font-semibold">{slots[slot] !== null && slots[slot] !== undefined ? (meta.format ? meta.format(slots[slot]) : slots[slot]) : pick(lang, 'Pata nahi', 'Not known')}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <Section step={1} icon={Phone} title={pick(lang, '1930 par yeh 3 line padhiye', 'Read these 3 lines to 1930')}>
        <div role="group" aria-label={pick(lang, 'Script ki bhasha', 'Script language')} className="inline-flex rounded-full bg-slate-100 p-1">
          {[
            ['dev', 'हिंदी'],
            ['hi', 'Hinglish'],
            ['en', 'English'],
          ].map(([code, label]) => (
            <button key={code} type="button" onClick={() => setScriptLang(code)} aria-pressed={scriptLang === code} className={cx('min-h-[40px] rounded-full px-4 text-base font-bold', scriptLang === code ? 'bg-ink text-white' : 'text-ink-soft')}>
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
        <div className="grid gap-3 sm:grid-cols-3">
          <button type="button" onClick={readAloud} className="btn-ghost">
            <Volume2 aria-hidden className="h-5 w-5" />
            {pick(lang, 'Padh kar sunaiye', 'Read Aloud')}
          </button>
          <CopyButton text={lines.join('\n')} lang={lang} />
          <a href={`tel:${HELPLINE}`} className="btn bg-crimson text-white hover:bg-crimson-dark">
            <Phone aria-hidden className="h-5 w-5" />
            {pick(lang, '1930 call', 'Call 1930')}
          </a>
        </div>
      </Section>

      <Section step={2} icon={FileText} title={pick(lang, 'cybercrime.gov.in shikayat ka saar', 'NCRP case summary (cybercrime.gov.in)')}>
        <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-2xl bg-calm-panel p-4 font-sans text-base leading-relaxed ring-1 ring-slate-200">{packet.ncrpSummary}</pre>
        <div className="grid gap-3 sm:grid-cols-2">
          <CopyButton text={packet.ncrpSummary} lang={lang} label={pick(lang, 'Summary copy karein', 'Copy Summary')} />
          <a href={NCRP_URL} target="_blank" rel="noopener noreferrer" className="btn-ghost">
            <ExternalLink aria-hidden className="h-5 w-5" />
            {pick(lang, 'cybercrime.gov.in kholein', 'Open cybercrime.gov.in')}
          </a>
        </div>
      </Section>

      <Section step={3} icon={Landmark} title={pick(lang, 'Bank ko RBI dispute email', 'RBI Zero-Liability bank dispute email')}>
        <p className="rounded-2xl bg-calm-panel px-4 py-3 text-base font-semibold ring-1 ring-slate-200">{packet.bankDisputeSubject}</p>
        <details className="rounded-2xl bg-calm-panel ring-1 ring-slate-200">
          <summary className="cursor-pointer px-4 py-3 text-base font-semibold">{pick(lang, 'Poora email dekhiye', 'View full email')}</summary>
          <pre className="whitespace-pre-wrap px-4 pb-4 font-sans text-base leading-relaxed">{packet.bankDisputeBody}</pre>
        </details>
        <div className="grid gap-3 sm:grid-cols-2">
          <a href={packet.bankDisputeMailto} className="btn bg-blue-800 text-white hover:bg-blue-900">
            <Mail aria-hidden className="h-5 w-5" />
            {pick(lang, 'Email mein kholein', 'Open in Email')}
          </a>
          <CopyButton text={`Subject: ${packet.bankDisputeSubject}\n\n${packet.bankDisputeBody}`} lang={lang} label={pick(lang, 'Email copy karein', 'Copy Email')} />
        </div>
        <p className="text-base text-ink-muted">{pick(lang, 'Apne bank ka customer care email "To" mein daaliye.', "Add your bank's customer-care email in the To field.")}</p>
      </Section>

      <Section step={4} icon={MessageCircle} title={pick(lang, 'Parivaar ko turant SOS', 'Instant family SOS')}>
        <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-2xl bg-emerald-50 p-4 font-sans text-base leading-relaxed ring-1 ring-emerald-200">{packet.familyWhatsAppText}</pre>
        <div className="grid gap-3 sm:grid-cols-2">
          <a href={packet.familyWhatsAppUrl} target="_blank" rel="noopener noreferrer" className="btn bg-emerald-700 text-white hover:bg-emerald-800">
            <MessageCircle aria-hidden className="h-5 w-5" />
            {packet.familyContactName ? pick(lang, `${packet.familyContactName} ko WhatsApp`, `WhatsApp ${packet.familyContactName}`) : pick(lang, 'Parivaar ko WhatsApp', 'WhatsApp Family')}
          </a>
          <CopyButton text={packet.familyWhatsAppText} lang={lang} />
        </div>
      </Section>

      <section className="rounded-3xl bg-white p-5 ring-1 ring-slate-200">
        <h3 className="text-lg font-bold">{pick(lang, 'Ab yeh mat kijiye', 'Do NOT do this now')}</h3>
        <ul className="mt-2 list-disc space-y-1 pl-6 text-lg">
          {result.doNotRules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      </section>

      <button type="button" onClick={onReset} className="mx-auto flex items-center gap-2 py-2 text-base font-semibold text-blue-800 underline underline-offset-4">
        <RotateCcw aria-hidden className="h-4 w-4" />
        {pick(lang, 'Naya mamla shuru karein', 'Start a new case')}
      </button>
    </article>
  );
}
