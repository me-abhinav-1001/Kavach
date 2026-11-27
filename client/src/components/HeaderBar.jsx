import { Cloud, Cpu, Phone, ShieldCheck, Users } from 'lucide-react';
import { APP_NAME, APP_TAGLINE, HELPLINE } from '../config.js';
import { cx, pick } from '../lib/ui.js';

/** Branding, honest engine-mode badge, language toggle, 1930 shortcut and family drawer. */
export default function HeaderBar({ lang, onLangChange, health, onOpenFamily }) {
  const cloud = health?.mode === 'sarvam_cloud';
  const offline = health === undefined;
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-calm-bg/95 backdrop-blur">
      <div className="mx-auto flex max-w-2xl items-center gap-2 px-4 py-3 sm:gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-crimson text-white shadow-sm sm:h-11 sm:w-11">
            <ShieldCheck aria-hidden className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h1 className="text-xl font-extrabold leading-none tracking-tight sm:text-2xl">{APP_NAME}</h1>
            <p className="hidden truncate text-sm text-ink-muted sm:block">{pick(lang, APP_TAGLINE.hi, APP_TAGLINE.en)}</p>
          </div>
        </div>

        <a
          href={`tel:${HELPLINE}`}
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-full bg-crimson px-3 text-base font-bold text-white shadow-sm hover:bg-crimson-dark"
          aria-label={pick(lang, '1930 cyber helpline par call karein', 'Call the 1930 cyber crime helpline')}
        >
          <Phone aria-hidden className="h-4 w-4" />
          {HELPLINE}
        </a>

        <div role="group" aria-label={pick(lang, 'Bhasha chuniye', 'Choose language')} className="flex shrink-0 rounded-full bg-white p-1 ring-1 ring-slate-300">
          {[
            ['hi-IN', 'हिं'],
            ['en-IN', 'EN'],
          ].map(([code, label]) => (
            <button
              key={code}
              type="button"
              onClick={() => onLangChange(code)}
              aria-pressed={lang === code}
              className={cx('min-h-[36px] min-w-[36px] rounded-full px-2 text-base font-bold', lang === code ? 'bg-ink text-white' : 'text-ink-soft')}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onOpenFamily}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white ring-1 ring-slate-300 hover:bg-slate-50"
          aria-label={pick(lang, 'Parivaar contact aur purane mamle', 'Family contact and past incidents')}
        >
          <Users aria-hidden className="h-5 w-5" />
        </button>
      </div>

      <div className="mx-auto max-w-2xl px-4 pb-2">
        <p
          className={cx(
            'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium',
            offline ? 'bg-red-50 text-crimson-dark' : cloud ? 'bg-emerald-50 text-emeraldx' : 'bg-slate-100 text-ink-soft',
          )}
          role="status"
        >
          {cloud ? <Cloud aria-hidden className="h-4 w-4" /> : <Cpu aria-hidden className="h-4 w-4" />}
          {offline
            ? pick(lang, 'Server se sampark nahi — 1930 par seedha call karein', 'Server unreachable — call 1930 directly')
            : cloud
              ? pick(lang, 'Sarvam AI Cloud Voice chalu hai', 'Sarvam AI Cloud Voice active')
              : health?.notice ?? pick(lang, 'Local Voice Mode — Cloud AI key set nahi hai', 'Local Voice Mode — Cloud AI key not set')}
          {health?.aiReview && <span className="ml-1 opacity-80">· {pick(lang, 'AI jaanch', 'AI review')}: {health.aiReview.model}</span>}
        </p>
      </div>
    </header>
  );
}
