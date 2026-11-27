import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyText, cx, pick } from '../lib/ui.js';

/** One-tap copy with an unmistakable "Copied!" confirmation (visual + screen reader). */
export default function CopyButton({ text, lang, label, className }) {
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
    <button
      type="button"
      onClick={onCopy}
      className={cx(
        'btn',
        state === 'copied' ? 'bg-emeraldx text-white' : state === 'failed' ? 'bg-amberx text-white' : 'bg-ink text-white hover:bg-slate-800',
        className,
      )}
    >
      {state === 'copied' ? <Check aria-hidden className="h-5 w-5" /> : <Copy aria-hidden className="h-5 w-5" />}
      <span aria-live="polite">
        {state === 'copied' ? pick(lang, 'Copy ho gaya!', 'Copied!') : state === 'failed' ? pick(lang, 'Copy nahi hua — haath se chuniye', 'Copy failed — select manually') : label ?? pick(lang, 'Copy karein', 'Copy')}
      </span>
    </button>
  );
}
