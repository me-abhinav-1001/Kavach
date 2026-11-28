import { ExternalLink } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';

/** "Why Kavach said this": each reason in the senior's language, the words heard, and the official source. */
export default function WhyPanel({ reasons = [] }) {
  const { t } = useI18n();
  if (!reasons.length) return null;
  return (
    <section aria-labelledby="why-heading">
      <h3 id="why-heading" className="text-xl font-bold">
        {t('verdict.why')}
      </h3>
      <ul className="mt-2 space-y-2">
        {reasons.slice(0, 5).map((r) => (
          <li key={r.id} className="rounded-2xl bg-calm-panel px-4 py-3 ring-1 ring-slate-200">
            {r.id === 'AI_REVIEW' && (
              <span className="mb-1 inline-block rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-indigo-900">{t('verdict.aiBadge')}</span>
            )}
            <p className="text-lg font-semibold">{r.text ?? r.en}</p>
            {r.why && <p className="text-base text-ink-soft">{r.why}</p>}
            {r.evidence?.length > 0 && (
              <p className="text-base text-ink-soft">
                {t('verdict.heard')}: {r.evidence.map((e) => `“${e}”`).join(', ')}
              </p>
            )}
            {r.source?.url && (
              <a href={r.source.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-start gap-1 text-sm font-medium text-blue-800 underline underline-offset-2">
                <ExternalLink aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {t('verdict.source')}: {r.source.label}
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
