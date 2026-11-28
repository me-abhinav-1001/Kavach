import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';
import { copyText, cx } from '../lib/ui.js';

/** One-tap copy with an unmistakable "Copied!" confirmation (visual + screen reader). */
export default function CopyButton({ text, label, className }) {
  const { t } = useI18n();
  const [state, setState] = useState('idle');
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const onCopy = async () => {
    const ok = await copyText(text);
    setState(ok ? 'copied' : 'failed');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2200);
  };
  return (
    <button type="button" onClick={onCopy} className={cx('btn', state === 'copied' ? 'bg-emeraldx text-white' : state === 'failed' ? 'bg-amberx text-white' : 'bg-ink text-white hover:bg-slate-800', className)}>
      {state === 'copied' ? <Check aria-hidden className="h-5 w-5" /> : <Copy aria-hidden className="h-5 w-5" />}
      <span aria-live="polite">{state === 'copied' ? t('packet.copied') : state === 'failed' ? t('packet.copyFailed') : label ?? t('packet.copy')}</span>
    </button>
  );
}
