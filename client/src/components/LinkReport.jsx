import { BadgeCheck, CircleHelp, Link2Off, TriangleAlert } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';
import { cx } from '../lib/ui.js';

const LOOK = {
  DANGEROUS: { chip: 'bg-red-700 text-white', box: 'bg-red-50 ring-red-200', Icon: Link2Off },
  SUSPICIOUS: { chip: 'bg-amber-600 text-white', box: 'bg-amber-50 ring-amber-200', Icon: TriangleAlert },
  OFFICIAL: { chip: 'bg-emerald-700 text-white', box: 'bg-emerald-50 ring-emerald-200', Icon: BadgeCheck },
  UNKNOWN: { chip: 'bg-slate-600 text-white', box: 'bg-slate-50 ring-slate-200', Icon: CircleHelp },
};

/** Every link in the message, with a plain-words verdict. Addresses are shown, never clickable. */
export default function LinkReport({ links }) {
  const { t } = useI18n();
  if (!links?.links?.length) return null;
  return (
    <section aria-labelledby="links-title">
      <h3 id="links-title" className="text-xl font-bold">
        {t('links.title')}
      </h3>
      <ul className="mt-2 space-y-2">
        {links.links.map((l) => {
          const look = LOOK[l.verdict] ?? LOOK.UNKNOWN;
          const { Icon } = look;
          return (
            <li key={l.url} className={cx('rounded-2xl px-4 py-3 ring-1', look.box)}>
              <div className="flex flex-wrap items-center gap-2">
                <span className={cx('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold', look.chip)}>
                  <Icon aria-hidden className="h-4 w-4" />
                  {t(`links.${l.verdict}`)}
                </span>
                <code className="break-all text-base font-semibold text-ink">{l.host ?? l.url}</code>
              </div>
              <ul className="mt-2 space-y-1 text-base text-ink-soft">
                {l.reasons.map((r) => (
                  <li key={r.id}>• {r.text ?? r.en}</li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
