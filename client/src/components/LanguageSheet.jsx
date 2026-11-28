import { useEffect, useRef } from 'react';
import { Check, X } from 'lucide-react';
import { LANGUAGES, useI18n } from '../i18n/index.jsx';
import { cx } from '../lib/ui.js';

/** Bottom sheet (phone) / dialog (laptop) to choose one of 11 languages and the Hindi script. */
export default function LanguageSheet({ open, onClose }) {
  const { t, base, hindiScript, setLanguage, setHindiScript } = useI18n();
  const closeRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="lang-title">
      <button type="button" className="absolute inset-0 bg-black/40" aria-label={t('settings.close')} onClick={onClose} />
      <div className="relative w-full max-w-lg rounded-t-3xl bg-calm-bg p-5 shadow-2xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="lang-title" className="text-2xl font-extrabold">
            {t('language.title')}
          </h2>
          <button ref={closeRef} type="button" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full ring-1 ring-slate-300" aria-label={t('settings.close')}>
            <X aria-hidden className="h-6 w-6" />
          </button>
        </div>

        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {LANGUAGES.map((l) => (
            <li key={l.code}>
              <button
                type="button"
                lang={l.code === 'od' ? 'or' : l.code}
                onClick={() => {
                  setLanguage(l.code);
                  if (l.code !== 'hi') onClose();
                }}
                aria-pressed={base === l.code}
                className={cx(
                  'flex min-h-[64px] w-full items-center justify-between gap-2 rounded-2xl px-4 py-2 text-left ring-2 transition',
                  base === l.code ? 'bg-ink text-white ring-ink' : 'bg-white ring-slate-200 hover:ring-slate-400',
                )}
              >
                <span>
                  <span className="block text-xl font-bold leading-tight">{l.native}</span>
                  <span className={cx('block text-sm', base === l.code ? 'text-white/80' : 'text-ink-muted')}>{l.english}</span>
                </span>
                {base === l.code && <Check aria-hidden className="h-5 w-5 shrink-0" />}
              </button>
            </li>
          ))}
        </ul>

        {base === 'hi' && (
          <fieldset className="mt-5">
            <legend className="mb-2 text-lg font-bold">{t('language.hindiScript')}</legend>
            <div className="grid grid-cols-2 gap-2">
              {[
                ['deva', t('language.devanagari'), 'डर लग रहा है? बस बोल दीजिए'],
                ['latn', t('language.hinglish'), 'Darr lag raha hai? Bas bol do'],
              ].map(([value, label, sample]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setHindiScript(value);
                    onClose();
                  }}
                  aria-pressed={hindiScript === value}
                  className={cx('rounded-2xl px-4 py-3 text-left ring-2', hindiScript === value ? 'bg-ink text-white ring-ink' : 'bg-white ring-slate-200')}
                >
                  <span className="block text-lg font-bold">{label}</span>
                  <span className={cx('block text-sm', hindiScript === value ? 'text-white/80' : 'text-ink-muted')}>{sample}</span>
                </button>
              ))}
            </div>
          </fieldset>
        )}
      </div>
    </div>
  );
}
