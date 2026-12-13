import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ImageUp, Loader2, MessageSquareText, ScanSearch, Share2 } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';
import { api } from '../lib/api.js';

/** Home-screen entry. */
export function MessageEntry({ onOpen, busy }) {
  const { t } = useI18n();
  return (
    <button type="button" onClick={onOpen} disabled={busy} className="card lift flex w-full items-start gap-3 bg-gradient-to-br from-white/85 via-white/70 to-sky-50/80 p-4 text-left disabled:opacity-60">
      <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-sky-500 to-blue-700 text-white shadow-md shadow-blue-600/30">
        <MessageSquareText aria-hidden className="h-6 w-6" />
      </span>
      <span>
        <span className="block text-lg font-bold leading-snug">{t('msg.quickTitle')}</span>
        <span className="block text-base text-ink-muted">{t('msg.quickBody')}</span>
      </span>
    </button>
  );
}

/**
 * Paste a message, or choose a screenshot (read by the cloud AI, then checked like any message).
 * `initial` = { text?, image? } when the senior used Share → Kavach from another app.
 */
export function MessageCheckPanel({ onCheck, onClose, busy, initial }) {
  const { t } = useI18n();
  const [text, setText] = useState(initial?.text ?? '');
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState(null);
  const [preview, setPreview] = useState(null);
  const fileRef = useRef(null);

  const readImage = async (file) => {
    if (!file) return;
    setNote(null);
    setPreview(URL.createObjectURL(file));
    setReading(true);
    try {
      const form = new FormData();
      form.append('image', file);
      const res = await api.readScreenshot(form);
      if (res.ok) {
        setText(res.text);
        onCheck(res.text, { sender: res.sender, kind: res.kind });
      } else {
        setNote(t(res.reason === 'no_reader' ? 'msg.needsKey' : res.reason === 'not_a_message' ? 'msg.notMessage' : 'msg.unreadable'));
      }
    } catch (err) {
      setNote(t(err.status === 413 ? 'msg.tooLarge' : 'msg.unreadable'));
    } finally {
      setReading(false);
    }
  };

  // A shared screenshot or text starts straight away.
  useEffect(() => {
    if (initial?.image) readImage(initial.image);
    else if (initial?.text) onCheck(initial.text, {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section className="card animate-rise space-y-4 p-5 sm:p-7" aria-labelledby="msg-title">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full bg-white/90 ring-1 ring-slate-300" aria-label={t('msg.back')}>
          <ArrowLeft aria-hidden className="h-5 w-5" />
        </button>
        <h2 id="msg-title" className="text-2xl font-extrabold">
          {t('msg.title')}
        </h2>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) onCheck(text.trim(), {});
        }}
        className="space-y-3"
      >
        <label htmlFor="msg-text" className="block text-lg font-semibold">
          {t('msg.paste')}
        </label>
        <textarea
          id="msg-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          maxLength={4000}
          className="block w-full rounded-2xl border-2 border-slate-300 bg-white/90 px-4 py-3 text-lg focus:border-blue-700 focus:outline-none"
        />
        <button type="submit" disabled={!text.trim() || busy || reading} className="btn w-full bg-gradient-to-br from-blue-700 to-indigo-700 text-white">
          <ScanSearch aria-hidden className="h-5 w-5" />
          {t('msg.check')}
        </button>
      </form>
      <div className="flex items-center gap-3 text-base font-semibold text-ink-muted">
        <span className="h-px flex-1 bg-slate-300" />
        {t('msg.or')}
        <span className="h-px flex-1 bg-slate-300" />
      </div>
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => readImage(e.target.files?.[0])} />
      <button type="button" onClick={() => fileRef.current?.click()} disabled={busy || reading} className="btn-ghost w-full">
        {reading ? <Loader2 aria-hidden className="h-5 w-5 animate-spin" /> : <ImageUp aria-hidden className="h-5 w-5" />}
        {reading ? t('msg.reading') : t('msg.upload')}
      </button>
      {preview && <img src={preview} alt="" className="mx-auto max-h-64 rounded-2xl ring-1 ring-slate-200" />}
      {note && (
        <p role="alert" className="rounded-2xl bg-amber-50 px-4 py-3 text-lg text-amber-900 ring-1 ring-amber-200">
          {note}
        </p>
      )}
      <p className="flex items-start gap-2 text-base text-ink-muted">
        <Share2 aria-hidden className="mt-1 h-4 w-4 shrink-0" />
        {t('msg.shareTip')}
      </p>
    </section>
  );
}
