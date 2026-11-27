import { useState } from 'react';
import { ChevronDown, PlayCircle, Sparkles } from 'lucide-react';
import { DEMO_PRESETS } from '../data/presets.js';
import { cx, pick } from '../lib/ui.js';

const TONES = {
  crimson: 'bg-crimson-soft text-crimson-dark ring-red-200',
  amber: 'bg-amberx-soft text-amberx ring-amber-200',
};

/**
 * Collapsible 1-click scenarios so anyone can test every flow without a microphone.
 * Scenario 4 continues the Flow B session started by scenario 3.
 */
export default function DemoPresets({ lang, onRun, busy, canContinue }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="demo-presets"
        className="flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-slate-50"
      >
        <Sparkles aria-hidden className="h-6 w-6 text-indigo-700" />
        <span className="flex-1">
          <span className="block text-lg font-bold">{pick(lang, 'Demo awaaz scenario chalaiye', 'Try Demo Voice Scenarios')}</span>
          <span className="block text-base text-ink-muted">{pick(lang, 'Bina mic ke, ek tap mein poora flow dekhiye', 'Test every flow in one tap — no microphone needed')}</span>
        </span>
        <ChevronDown aria-hidden className={cx('h-6 w-6 transition', open && 'rotate-180')} />
      </button>

      {open && (
        <ol id="demo-presets" className="space-y-3 border-t border-slate-200 px-5 py-4">
          {DEMO_PRESETS.map((preset, i) => {
            const disabled = busy || (preset.continuesSession && !canContinue);
            return (
              <li key={preset.id} className="rounded-2xl bg-calm-panel p-4 ring-1 ring-slate-200">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-ink text-sm font-bold text-white">{i + 1}</span>
                  <span className={cx('rounded-full px-2.5 py-0.5 text-sm font-bold ring-1', TONES[preset.tone])}>{pick(lang, preset.tag.hi, preset.tag.en)}</span>
                  <span className="text-lg font-semibold">{pick(lang, preset.title.hi, preset.title.en)}</span>
                </div>
                <p className="mt-2 text-base italic text-ink-soft">“{preset.text}”</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button type="button" disabled={disabled} onClick={() => onRun(preset)} className="btn min-h-[48px] bg-indigo-700 text-white hover:bg-indigo-800">
                    <PlayCircle aria-hidden className="h-5 w-5" />
                    {pick(lang, 'Chalaiye', 'Run')}
                  </button>
                  {preset.continuesSession && !canContinue && (
                    <span className="text-base text-ink-muted">{pick(lang, 'Pehle scenario 3 chalaiye', 'Run scenario 3 first')}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
