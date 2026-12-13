import { useEffect, useRef, useState } from 'react';
import { Bot, CheckCircle2, Cpu, ExternalLink, History, Pencil, Star, Trash2, UserPlus, X } from 'lucide-react';
import { isMachineTranslated, useI18n } from '../i18n/index.jsx';
import { cx, formatINR, formatISTShort } from '../lib/ui.js';
import { ComfortControls } from './ComfortControls.jsx';
import { AccountSection } from './Account.jsx';
import { usePref } from '../lib/prefs.js';

const STATUS_STYLE = {
  blocked: 'bg-emerald-50 text-emeraldx ring-emerald-200',
  resolved: 'bg-emerald-50 text-emeraldx ring-emerald-200',
  packet_generated: 'bg-crimson-soft text-crimson-dark ring-red-200',
  in_progress: 'bg-amberx-soft text-amberx ring-amber-200',
};
const displayPhone = (phone) => {
  const d = String(phone ?? '').replace(/\D/g, '');
  return d.length === 12 && d.startsWith('91') ? `+91 ${d.slice(2, 7)} ${d.slice(7)}` : phone;
};

function ContactForm({ initial, onSave, onCancel }) {
  const { t } = useI18n();
  const [form, setForm] = useState({ name: initial?.name ?? '', relation: initial?.relation ?? '', phone: displayPhone(initial?.phone ?? '') });
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const firstRef = useRef(null);
  useEffect(() => firstRef.current?.focus(), []);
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
    <form
      className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200"
      onSubmit={async (e) => {
        e.preventDefault();
        setSaving(true);
        setError(null);
        try {
          await onSave(form);
        } catch (err) {
          setError(err.status ? err.message : t('error.server'));
          setSaving(false);
        }
      }}
    >
      {field('name', t('settings.name'), { ref: firstRef, required: true, maxLength: 60, autoComplete: 'name' })}
      {field('relation', t('settings.relation'), { maxLength: 40 })}
      {field('phone', t('settings.phone'), { required: true, inputMode: 'tel', autoComplete: 'tel', placeholder: '98XXX XXXXX' })}
      {error && (
        <p role="alert" className="rounded-xl bg-crimson-soft px-3 py-2 text-base font-semibold text-crimson-dark">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="btn flex-1 bg-ink text-white">
          {t('settings.save')}
        </button>
        <button type="button" onClick={onCancel} className="btn-ghost flex-1">
          {t('settings.cancel')}
        </button>
      </div>
    </form>
  );
}

/** Family & settings: name, SOS contacts (≤3, one main), past cases, demo data, about. */
export default function SettingsDrawer({ open, onClose, appState, health, actions, startWithAdd, onPreviewVoice }) {
  const { t, base, display, locale } = useI18n();
  const [editing, setEditing] = useState(null); // contact id | 'new' | null
  const [name, setName] = useState('');
  const [savedName, setSavedName] = useState(false);
  const closeRef = useRef(null);
  const latest = useRef({ onClose, appState });
  latest.current = { onClose, appState };

  useEffect(() => {
    if (!open) return undefined;
    setName(latest.current.appState.profile?.name ?? '');
    setSavedName(false);
    setEditing(startWithAdd ? 'new' : null);
    if (!startWithAdd) setTimeout(() => closeRef.current?.focus(), 50);
    const onKey = (e) => e.key === 'Escape' && latest.current.onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, startWithAdd]);

  if (!open) return null;
  const contacts = appState.contacts ?? [];

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <button type="button" className="absolute inset-0 bg-black/40" aria-label={t('settings.close')} onClick={onClose} />
      <div className="relative flex h-full w-full max-w-md flex-col overflow-y-auto bg-calm-bg shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-calm-bg px-5 py-4">
          <h2 id="settings-title" className="text-2xl font-extrabold">
            {t('settings.title')}
          </h2>
          <button ref={closeRef} type="button" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full ring-1 ring-slate-300 hover:bg-slate-100" aria-label={t('settings.close')}>
            <X aria-hidden className="h-6 w-6" />
          </button>
        </div>

        {/* Optional sign-in: family dashboard, same data on any device */}
        <section className="space-y-3 border-b border-slate-200 bg-gradient-to-br from-indigo-50/80 to-emerald-50/60 px-5 py-5">
          <h3 className="text-xl font-bold">{t('account.title')}</h3>
          <AccountSection />
        </section>

        {/* SOS contacts */}
        <section className="space-y-3 px-5 py-5">
          <h3 className="text-xl font-bold">{t('settings.contacts', { count: contacts.length })}</h3>
          <p className="text-base text-ink-muted">{t('settings.contactsHelp')}</p>
          {contacts.length === 0 && editing !== 'new' && <p className="text-base">{t('settings.noContacts')}</p>}
          <ul className="space-y-2">
            {contacts.map((c) =>
              editing === c.id ? (
                <li key={c.id}>
                  <ContactForm
                    initial={c}
                    onCancel={() => setEditing(null)}
                    onSave={async (form) => {
                      await actions.updateContact(c.id, { ...form, primary: c.primary });
                      setEditing(null);
                    }}
                  />
                </li>
              ) : (
                <li key={c.id} className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-lg font-bold">
                        {c.name} {c.relation && <span className="font-normal text-ink-muted">({c.relation})</span>}
                      </p>
                      <p className="text-base text-ink-soft">{displayPhone(c.phone)}</p>
                      {c.primary && (
                        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-sm font-bold text-emeraldx ring-1 ring-emerald-200">
                          <Star aria-hidden className="h-3.5 w-3.5 fill-current" /> {t('settings.primary')}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button type="button" onClick={() => setEditing(c.id)} className="grid h-11 w-11 place-items-center rounded-full ring-1 ring-slate-300" aria-label={`${t('settings.edit')} ${c.name}`}>
                        <Pencil aria-hidden className="h-5 w-5" />
                      </button>
                      <button type="button" onClick={() => actions.deleteContact(c.id)} className="grid h-11 w-11 place-items-center rounded-full text-crimson ring-1 ring-slate-300" aria-label={`${t('settings.delete')} ${c.name}`}>
                        <Trash2 aria-hidden className="h-5 w-5" />
                      </button>
                    </div>
                  </div>
                  {!c.primary && (
                    <button type="button" onClick={() => actions.updateContact(c.id, { ...c, primary: true })} className="min-h-[44px] mt-2 text-base font-semibold text-blue-800 underline underline-offset-4">
                      {t('settings.makePrimary')}
                    </button>
                  )}
                </li>
              ),
            )}
          </ul>
          {editing === 'new' ? (
            <ContactForm
              onCancel={() => setEditing(null)}
              onSave={async (form) => {
                await actions.addContact(form);
                setEditing(null);
              }}
            />
          ) : contacts.length < 3 ? (
            <button type="button" onClick={() => setEditing('new')} className="btn w-full bg-emerald-700 text-white hover:bg-emerald-800">
              <UserPlus aria-hidden className="h-5 w-5" />
              {t('settings.addContact')}
            </button>
          ) : (
            <p className="text-base text-ink-muted">{t('settings.maxReached')}</p>
          )}
        </section>

        {/* Text size and voice speed */}
        <section className="space-y-3 border-t border-slate-200 px-5 py-5">
          <h3 className="text-xl font-bold">{t('comfort.title')}</h3>
          <ComfortControls onPreviewVoice={onPreviewVoice} />
        </section>

        {/* Your name */}
        <section className="space-y-2 border-t border-slate-200 px-5 py-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await actions.saveProfile({ name });
              setSavedName(true);
            }}
          >
            <label className="block">
              <span className="text-xl font-bold">{t('settings.myName')}</span>
              <span className="block text-base text-ink-muted">{t('settings.myNameHelp')}</span>
              <input value={name} onChange={(e) => (setName(e.target.value), setSavedName(false))} maxLength={60} autoComplete="name" className="mt-2 block min-h-[52px] w-full rounded-2xl border-2 border-slate-300 bg-white px-4 text-lg focus:border-blue-700 focus:outline-none" />
            </label>
            <div className="mt-2 flex items-center gap-3">
              <button type="submit" className="btn bg-ink text-white">
                {t('settings.save')}
              </button>
              {savedName && (
                <span role="status" className="flex items-center gap-1 font-semibold text-emeraldx">
                  <CheckCircle2 aria-hidden className="h-5 w-5" /> {t('settings.saved')}
                </span>
              )}
            </div>
          </form>
        </section>

        {/* Past cases */}
        <section className="border-t border-slate-200 px-5 py-5">
          <h3 className="flex items-center gap-2 text-xl font-bold">
            <History aria-hidden className="h-5 w-5" />
            {t('settings.pastCases')}
          </h3>
          {appState.incidents?.length ? (
            <ul className="mt-3 space-y-3">
              {appState.incidents.map((inc) => (
                <li key={inc.id} className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-lg font-semibold">{inc.scamTitleLocal ?? inc.scamTitle}</span>
                    <span className={cx('rounded-full px-2.5 py-0.5 text-sm font-bold ring-1', STATUS_STYLE[inc.status] ?? STATUS_STYLE.blocked)}>{t(`status.${inc.status}`)}</span>
                  </div>
                  <p className="mt-1 text-base text-ink-muted">
                    {formatISTShort(inc.createdAt, locale)} IST{inc.amount ? ` · ${formatINR(inc.amount)}` : ''}
                    {inc.bank ? ` · ${inc.bank}` : ''}
                  </p>
                  {inc.outcome && display === 'en' && <p className="mt-1 text-base">{inc.outcome}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-base text-ink-muted">{t('settings.noCases')}</p>
          )}
        </section>

        {/* Demo data */}
        <section className="space-y-2 border-t border-slate-200 px-5 py-5">
          <h3 className="text-xl font-bold">{t('settings.demo')}</h3>
          <button type="button" onClick={actions.loadDemo} className="btn-ghost w-full">
            {t('settings.loadDemo')}
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm(t('settings.resetConfirm'))) actions.reset();
            }}
            className="btn w-full bg-white text-crimson ring-2 ring-crimson"
          >
            <Trash2 aria-hidden className="h-5 w-5" />
            {t('settings.reset')}
          </button>
        </section>

        {/* Experimental: the AI alone decides (rules skipped). Off by default; needs a cloud key. */}
        <AiOnlySetting health={health} />

        {/* About */}
        <section className="space-y-2 border-t border-slate-200 px-5 py-5 text-base text-ink-soft">
          <h3 className="flex items-center gap-2 text-xl font-bold text-ink">
            <Cpu aria-hidden className="h-5 w-5" />
            {t('about.title')}
          </h3>
          <p>{health?.mode === 'sarvam_cloud' ? t('about.voiceCloud') : t('about.voiceLocal')}</p>
          <p>{health?.aiReview ? t('about.ai', { model: health.aiReview.model }) : t('about.aiOff')}</p>
          {isMachineTranslated(base) && <p className="rounded-xl bg-amberx-soft px-3 py-2 text-amberx">{t('about.translations')}</p>}
          <a href="https://github.com/me-abhinav-1001/Kavach/blob/main/docs/DETECTION.md" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-blue-800 underline underline-offset-4">
            <ExternalLink aria-hidden className="h-4 w-4" />
            {t('about.howItDecides')}
          </a>
          <p className="text-sm">{t('about.disclaimer')}</p>
        </section>
      </div>
    </div>
  );
}

function AiOnlySetting({ health }) {
  const { t } = useI18n();
  const [aiOnly, setAiOnly] = usePref('aiOnly');
  const available = Boolean(health?.aiReview);
  const on = available && aiOnly === 'on';
  return (
    <section className="space-y-2 border-t border-slate-200 px-5 py-5" aria-labelledby="ai-only-title">
      <div className="flex items-start justify-between gap-4">
        <h3 id="ai-only-title" className="flex items-center gap-2 text-xl font-bold text-ink">
          <Bot aria-hidden className="h-5 w-5 shrink-0" />
          {t('settings.aiOnly.title')}
        </h3>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-labelledby="ai-only-title"
          disabled={!available}
          onClick={() => setAiOnly(on ? 'off' : 'on')}
          className={cx(
            'relative inline-flex h-11 w-[4.5rem] shrink-0 items-center rounded-full p-1 transition-colors disabled:opacity-50',
            on ? 'bg-indigo-600' : 'bg-slate-300',
          )}
        >
          <span className={cx('h-9 w-9 rounded-full bg-white shadow transition-transform', on ? 'translate-x-7' : 'translate-x-0')} />
        </button>
      </div>
      <p className="text-base text-ink-soft">{available ? t('settings.aiOnly.body', { model: health.aiReview.model }) : t('settings.aiOnly.off')}</p>
    </section>
  );
}
