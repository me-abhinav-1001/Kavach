import { useEffect, useRef, useState } from 'react';
import { Gauge, Type } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';
import { usePref } from '../lib/prefs.js';
import { cx } from '../lib/ui.js';

function Segmented({ label, Icon, value, options, onChange }) {
  return (
    <fieldset>
      <legend className="mb-2 flex items-center gap-2 text-lg font-bold">
        <Icon aria-hidden className="h-5 w-5" />
        {label}
      </legend>
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-slate-900/5 p-1 ring-1 ring-slate-900/10">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={cx(
              'min-h-[48px] rounded-xl px-2 font-semibold transition',
              value === o.value ? 'bg-white text-ink shadow-md ring-1 ring-slate-900/10' : 'text-ink-soft hover:bg-white/60',
            )}
          >
            <span className={o.className}>{o.label}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** Text size and voice speed — the two things that differ most between seniors. */
export function ComfortControls({ onPreviewVoice }) {
  const { t } = useI18n();
  const [textScale, setTextScale] = usePref('textScale');
  const [voiceSpeed, setVoiceSpeed] = usePref('voiceSpeed');
  return (
    <div className="space-y-4">
      <Segmented
        label={t('comfort.textSize')}
        Icon={Type}
        value={textScale}
        onChange={setTextScale}
        options={[
          { value: 'md', label: 'A', className: 'text-base' },
          { value: 'lg', label: 'A+', className: 'text-lg' },
          { value: 'xl', label: 'A++', className: 'text-xl' },
        ]}
      />
      <Segmented
        label={t('comfort.voiceSpeed')}
        Icon={Gauge}
        value={voiceSpeed}
        onChange={(v) => {
          setVoiceSpeed(v);
          onPreviewVoice?.();
        }}
        options={[
          { value: 'slow', label: t('comfort.slow') },
          { value: 'normal', label: t('comfort.normal') },
          { value: 'fast', label: t('comfort.fast') },
        ]}
      />
    </div>
  );
}

/** Header "Aa" button with a small glass popover. */
export function ComfortButton({ onPreviewVoice }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={t('comfort.title')}
        className="grid h-11 w-11 place-items-center rounded-full bg-white/90 text-base font-extrabold ring-1 ring-slate-300/80 transition hover:bg-white hover:ring-slate-400"
      >
        <span aria-hidden>
          A<span className="text-xs">a</span>
        </span>
      </button>
      {open && (
        <div className="glass-strong fixed right-3 top-[4.25rem] z-50 max-h-[calc(100vh-5rem)] w-[min(22rem,calc(100vw-1.5rem))] animate-rise overflow-y-auto rounded-3xl !bg-white/95 p-4">
          <p className="mb-3 text-xl font-bold">{t('comfort.title')}</p>
          <ComfortControls onPreviewVoice={onPreviewVoice} />
        </div>
      )}
    </div>
  );
}
