import { HelpCircle } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';

const OPTIONS = {
  contact: ['contact_they', 'contact_me', 'unsure'],
  demand: ['demand_yes', 'demand_no', 'unsure'],
};

/** One calm question when Kavach is unsure, with big one-tap answers. */
export default function ClarifyBox({ kind, onAnswer, busy, unsureNote }) {
  const { t } = useI18n();
  if (!OPTIONS[kind]) return null;
  return (
    <section className="rounded-2xl bg-blue-50 p-4 ring-2 ring-blue-200" aria-labelledby="clarify-q">
      <h3 id="clarify-q" className="flex items-start gap-2 text-xl font-bold text-blue-950">
        <HelpCircle aria-hidden className="mt-1 h-5 w-5 shrink-0" />
        {t(`clarify.${kind}.q`)}
      </h3>
      {unsureNote ? (
        <p className="mt-3 text-lg font-semibold text-blue-950">{t('clarify.unsureNote')}</p>
      ) : (
        <div className="mt-3 grid gap-2">
          {OPTIONS[kind].map((id) => (
            <button key={id} type="button" disabled={busy} onClick={() => onAnswer(id)} className="btn-ghost justify-start text-left">
              {t(`clarify.answer.${id}`)}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
