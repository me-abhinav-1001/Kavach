import { Languages, Menu, Phone, ShieldCheck } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';
import { ComfortButton } from './ComfortControls.jsx';

/** Compact header: brand, 1930 shortcut, language picker and the family/settings menu. */
export default function HeaderBar({ onOpenLanguage, onOpenMenu, onPreviewVoice }) {
  const { t, language } = useI18n();
  return (
    <header className="sticky top-0 z-30 border-b border-white/70 bg-white/70 shadow-[0_6px_24px_-18px_rgba(15,23,42,0.35)] backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center gap-1.5 px-3 py-2.5 min-[440px]:gap-2 min-[440px]:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-2xl min-[440px]:h-10 min-[440px]:w-10 bg-gradient-to-br from-rose-500 via-red-600 to-red-800 text-white shadow-md shadow-red-700/30">
            <ShieldCheck aria-hidden className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <p className="brand-name whitespace-nowrap text-lg font-extrabold leading-tight tracking-tight min-[440px]:text-xl">Kavach</p>
            <p className="hidden truncate text-sm text-ink-muted sm:block">{t('app.tagline')}</p>
          </div>
        </div>

        <a
          href="tel:1930"
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-br from-red-600 to-red-800 px-3 text-base min-[440px]:px-3.5 font-bold text-white shadow-md shadow-red-700/25 transition hover:brightness-110"
          aria-label={t('header.call1930')}
        >
          <Phone aria-hidden className="hidden h-4 w-4 min-[440px]:block" />
          1930
        </a>

        <button
          type="button"
          onClick={onOpenLanguage}
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-white/90 px-2.5 text-base font-semibold ring-1 ring-slate-300/80 transition hover:bg-white hover:ring-slate-400 min-[520px]:px-3"
          aria-label={`${t('header.language')} (${language.english})`}
        >
          <Languages aria-hidden className="h-5 w-5" />
          <span className="hidden max-w-[5.5rem] truncate min-[520px]:inline">{language.native}</span>
        </button>

        <ComfortButton onPreviewVoice={onPreviewVoice} />

        <button
          type="button"
          onClick={onOpenMenu}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/90 ring-1 ring-slate-300/80 transition hover:bg-white hover:ring-slate-400"
          aria-label={t('header.menu')}
        >
          <Menu aria-hidden className="h-5 w-5" />
        </button>
      </div>
    </header>
  );
}
