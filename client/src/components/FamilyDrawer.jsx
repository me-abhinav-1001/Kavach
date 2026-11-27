import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, History, Save, X } from 'lucide-react';
import { cx, formatINR, formatISTShort, pick } from '../lib/ui.js';

const STATUS = {
  blocked: { hi: 'Bachaav hua', en: 'Blocked', cls: 'bg-emerald-50 text-emeraldx ring-emerald-200' },
  resolved: { hi: 'Suljha', en: 'Resolved', cls: 'bg-emerald-50 text-emeraldx ring-emerald-200' },
  packet_generated: { hi: '1930 packet bana', en: '1930 packet ready', cls: 'bg-crimson-soft text-crimson-dark ring-red-200' },
  in_progress: { hi: 'Jaankari adhoori', en: 'In progress', cls: 'bg-amberx-soft text-amberx ring-amber-200' },
};

const displayPhone = (phone) => {
  const d = String(phone ?? '').replace(/\D/g, '');
  return d.length === 12 && d.startsWith('91') ? `+91 ${d.slice(2, 7)} ${d.slice(7)}` : phone;
};

/** Slide-over: configure the Son/Daughter emergency WhatsApp contact + view saved incidents. */
export default function FamilyDrawer({ open, onClose, lang, familyContact, incidents, onSave }) {
  const [form, setForm] = useState({ name: '', relation: '', phone: '' });
  const [status, setStatus] = useState({ kind: 'idle', message: '' });
  const firstInput = useRef(null);
  const latest = useRef({ familyContact, onClose });
  latest.current = { familyContact, onClose };

  // Reset the form only when the drawer opens — not on every parent re-render or after saving.
  useEffect(() => {
    if (!open) return undefined;
    const contact = latest.current.familyContact;
    setForm({ name: contact?.name ?? '', relation: contact?.relation ?? '', phone: displayPhone(contact?.phone ?? '') });
    setStatus({ kind: 'idle', message: '' });
    const t = setTimeout(() => firstInput.current?.focus(), 50);
    const onKey = (e) => e.key === 'Escape' && latest.current.onClose();
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!open) return null;

  const submit = async (e) => {
    e.preventDefault();
    setStatus({ kind: 'saving', message: '' });
    try {
      await onSave(form);
      setStatus({ kind: 'saved', message: pick(lang, 'Save ho gaya', 'Saved') });
    } catch (err) {
      setStatus({ kind: 'error', message: err.message });
    }
  };

  const field = (key, label, props = {}) => (
    <label className="block">
      <span className="text-base font-semibold">{label}</span>
      <input
        {...props}
        value={form[key]}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
        className="mt-1 block min-h-[52px] w-full rounded-2xl border-2 border-slate-300 bg-white px-4 text-lg focus:border-blue-700 focus:outline-none"
      />
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="family-title">
      <button type="button" className="absolute inset-0 bg-black/40" aria-label={pick(lang, 'Band karein', 'Close')} onClick={onClose} />
      <div className="relative flex h-full w-full max-w-md flex-col overflow-y-auto bg-calm-bg shadow-2xl">
        <div className="sticky top-0 flex items-center justify-between border-b border-slate-200 bg-calm-bg px-5 py-4">
          <h2 id="family-title" className="text-2xl font-extrabold">
            {pick(lang, 'Parivaar & purane mamle', 'Family & past cases')}
          </h2>
          <button type="button" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full ring-1 ring-slate-300 hover:bg-slate-100" aria-label={pick(lang, 'Band karein', 'Close')}>
            <X aria-hidden className="h-6 w-6" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-4 px-5 py-5">
          <p className="text-base text-ink-muted">
            {pick(lang, 'Musibat mein Kavach is vyakti ko WhatsApp par poori jaankari bhejega.', 'In an emergency Kavach sends this person the full incident report on WhatsApp.')}
          </p>
          {field('name', pick(lang, 'Naam', 'Name'), { ref: firstInput, required: true, maxLength: 60, autoComplete: 'name' })}
          {field('relation', pick(lang, 'Rishta (jaise Beta, Beti)', 'Relation (e.g. Son, Daughter)'), { maxLength: 40 })}
          {field('phone', pick(lang, 'WhatsApp number', 'WhatsApp number'), { required: true, inputMode: 'tel', autoComplete: 'tel', placeholder: '98XXX XXXXX' })}
          <button type="submit" disabled={status.kind === 'saving'} className="btn w-full bg-ink text-white hover:bg-slate-800">
            <Save aria-hidden className="h-5 w-5" />
            {pick(lang, 'Save karein', 'Save contact')}
          </button>
          {status.message && (
            <p role="status" className={cx('flex items-center gap-2 rounded-2xl px-4 py-3 text-base font-semibold', status.kind === 'error' ? 'bg-crimson-soft text-crimson-dark' : 'bg-emerald-50 text-emeraldx')}>
              {status.kind === 'saved' && <CheckCircle2 aria-hidden className="h-5 w-5" />}
              {status.message}
            </p>
          )}
        </form>

        <section className="border-t border-slate-200 px-5 py-5">
          <h3 className="flex items-center gap-2 text-xl font-bold">
            <History aria-hidden className="h-5 w-5" />
            {pick(lang, 'Saved mamle', 'Saved incidents')}
          </h3>
          {incidents?.length ? (
            <ul className="mt-3 space-y-3">
              {incidents.map((inc) => {
                const st = STATUS[inc.status] ?? STATUS.blocked;
                return (
                  <li key={inc.id} className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-lg font-semibold">{inc.scamTitle}</span>
                      <span className={cx('rounded-full px-2.5 py-0.5 text-sm font-bold ring-1', st.cls)}>{pick(lang, st.hi, st.en)}</span>
                    </div>
                    <p className="mt-1 text-base text-ink-muted">
                      {formatISTShort(inc.createdAt)} IST
                      {inc.amount ? ` · ${formatINR(inc.amount)}` : ''}
                      {inc.bank ? ` · ${inc.bank}` : ''}
                    </p>
                    {inc.outcome && <p className="mt-1 text-base">{inc.outcome}</p>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-base text-ink-muted">{pick(lang, 'Abhi koi mamla nahi.', 'No incidents yet.')}</p>
          )}
        </section>
      </div>
    </div>
  );
}
