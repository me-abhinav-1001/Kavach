import { Languages, Menu, Phone, ShieldCheck } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';

/** Compact header: brand, 1930 shortcut, language picker and the family/settings menu. */
export default function HeaderBar({ onOpenLanguage, onOpenMenu }) {
  const { t, language } = useI18n();
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-calm-bg/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-crimson text-white shadow-sm">
            <ShieldCheck aria-hidden className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <p className="text-xl font-extrabold leading-tight tracking-tight">Kavach</p>
            <p className="hidden truncate text-sm text-ink-muted sm:block">{t('app.tagline')}</p>
          </div>
        </div>

        <a
          href="tel:1930"
          className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full bg-crimson px-3.5 text-base font-bold text-white shadow-sm hover:bg-crimson-dark"
          aria-label={t('header.call1930')}
        >
          <Phone aria-hidden className="h-4 w-4" />
          1930
        </a>

        <button
          type="button"
          onClick={onOpenLanguage}
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-white px-2.5 text-base font-semibold ring-1 ring-slate-300 hover:bg-slate-50 min-[430px]:px-3"
          aria-label={`${t('header.language')} (${language.english})`}
        >
          <Languages aria-hidden className="h-5 w-5" />
          <span className="hidden max-w-[5.5rem] truncate min-[430px]:inline">{language.native}</span>
        </button>

        <button
          type="button"
          onClick={onOpenMenu}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white ring-1 ring-slate-300 hover:bg-slate-50"
          aria-label={t('header.menu')}
        >
          <Menu aria-hidden className="h-5 w-5" />
        </button>
      </div>
    </header>
  );
}
