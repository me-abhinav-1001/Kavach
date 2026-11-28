import { useState } from 'react';
import { ChevronDown, PlayCircle, Sparkles } from 'lucide-react';
import { DEMO_PRESETS } from '../data/presets.js';
import { useI18n } from '../i18n/index.jsx';
import { cx } from '../lib/ui.js';

const LEVEL_TAGS = { CRITICAL: true, HIGH: true, CAUTION: true, SAFE: true };

const TONES = { crimson: 'bg-crimson-soft text-crimson-dark ring-red-200', amber: 'bg-amberx-soft text-amberx ring-amber-200' };

/** Collapsible one-tap scenarios so anyone can test every flow without a microphone. */
export default function DemoPresets({ onRun, busy, canContinue }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <section className="card overflow-hidden">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="demo-presets" className="flex w-full items-center gap-3 px-5 py-4 text-left transition hover:bg-indigo-50/50">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-white shadow-md shadow-indigo-500/30">
          <Sparkles aria-hidden className="h-6 w-6" />
        </span>
        <span className="flex-1">
          <span className="block text-lg font-bold">{t('demo.toggle')}</span>
          <span className="block text-base text-ink-muted">{t('demo.toggleSub')}</span>
        </span>
        <ChevronDown aria-hidden className={cx('h-6 w-6 shrink-0 transition', open && 'rotate-180')} />
      </button>
      {open && (
        <ol id="demo-presets" className="space-y-3 border-t border-slate-200 px-5 py-4">
          {DEMO_PRESETS.map((preset, i) => {
            const disabled = busy || (preset.continuesSession && !canContinue);
            return (
              <li key={preset.id} className="rounded-2xl bg-calm-panel p-4 ring-1 ring-slate-200">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-ink text-sm font-bold text-white">{i + 1}</span>
                  <span className={cx('rounded-full px-2.5 py-0.5 text-sm font-bold ring-1', TONES[preset.tone])}>{preset.tag in LEVEL_TAGS ? t(`level.${preset.tag}`) : preset.tag}</span>
                  <span className="text-lg font-semibold">{t(preset.titleKey)}</span>
                </div>
                <p className="mt-2 text-base italic text-ink-soft" lang="hi-Latn">
                  “{preset.text}”
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button type="button" disabled={disabled} onClick={() => onRun(preset)} className="btn min-h-[48px] bg-indigo-700 text-white hover:bg-indigo-800" data-preset={preset.id}>
                    <PlayCircle aria-hidden className="h-5 w-5" />
                    {t('demo.run')}
                  </button>
                  {preset.continuesSession && !canContinue && <span className="text-base text-ink-muted">{t('demo.runFirst')}</span>}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
