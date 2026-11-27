import { Sparkles } from 'lucide-react';
import { pick } from '../lib/ui.js';

/** Shows that a spoken self-correction ("18,500… nahi nahi 18,000") was understood. */
export default function CorrectionBadge({ corrections, lang }) {
  if (!corrections?.length) return null;
  return (
    <div className="flex flex-wrap items-start gap-2 rounded-2xl bg-indigo-50 px-4 py-3 text-base text-indigo-900 ring-1 ring-indigo-200" role="status">
      <Sparkles aria-hidden className="mt-0.5 h-5 w-5 shrink-0" />
      <div>
        <p className="font-semibold">{pick(lang, 'Aapka sudhaar samajh liya', 'Voice correction understood')}</p>
        <ul className="mt-0.5">
          {corrections.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
