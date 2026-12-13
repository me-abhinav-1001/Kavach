import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, BellRing, Clock, IndianRupee, LogOut, Phone, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';
import { api, getAuth, setAuth } from '../lib/api.js';
import { cx, formatINR, formatISTShort } from '../lib/ui.js';
import { SignInForm, useAuth } from './Account.jsx';
import { playAlarm } from './LiveGuard.jsx';

const LEVEL = {
  CRITICAL: 'bg-red-700 text-white',
  HIGH: 'bg-amber-600 text-white',
  CAUTION: 'bg-blue-700 text-white',
  SAFE: 'bg-emerald-700 text-white',
};

function Incident({ inc }) {
  const { t, locale } = useI18n();
  const lost = inc.flow === 'emergency_loss';
  return (
    <li className={cx('rounded-2xl px-4 py-3 ring-1', lost ? 'bg-red-50 ring-red-200' : 'bg-white/80 ring-slate-200')}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={cx('rounded-full px-3 py-1 text-sm font-bold', LEVEL[inc.riskLevel] ?? LEVEL.HIGH)}>{lost ? t('family.moneyLost') : t(`level.${inc.riskLevel}`)}</span>
        <span className="text-lg font-bold">{inc.scamTitle}</span>
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-base text-ink-soft">
        <span className="inline-flex items-center gap-1">
          <Clock aria-hidden className="h-4 w-4" />
          {formatISTShort(inc.updatedAt ?? inc.createdAt, locale)}
        </span>
        {inc.amount ? (
          <span className="inline-flex items-center gap-1">
            <IndianRupee aria-hidden className="h-4 w-4" />
            {formatINR(inc.amount)}
            {inc.bank ? ` · ${inc.bank}` : ''}
          </span>
        ) : null}
      </p>
      {inc.outcome && <p className="mt-1 text-base">{inc.outcome}</p>}
    </li>
  );
}

/**
 * /family — what a son or daughter sees: every linked parent's alerts and cases, with a live
 * alert (sound, vibration, notification) the moment Kavach warns them. ?invite=CODE links first.
 */
export default function FamilyDashboard() {
  const { t, locale } = useI18n();
  const auth = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [live, setLive] = useState(null); // latest live alert
  const [connected, setConnected] = useState(false);
  const inviteRef = useRef(new URLSearchParams(window.location.search).get('invite'));

  const load = useCallback(() => api.familyDashboard().then(setData).catch((e) => setError(e.status ? e.message : t('error.server'))), []);

  // Accept an invite once signed in.
  useEffect(() => {
    if (!auth?.token) return;
    const code = inviteRef.current;
    if (code) {
      inviteRef.current = null;
      window.history.replaceState(null, '', '/family');
      api.familyAccept(code).then(load).catch((e) => setError(e.status ? e.message : t('error.server')));
    } else load();
  }, [auth?.token, load]);

  // Live alerts.
  useEffect(() => {
    const token = getAuth()?.token;
    if (!token || typeof EventSource === 'undefined') return undefined;
    const es = new EventSource(`/api/family/events?token=${encodeURIComponent(token)}`);
    es.addEventListener('ready', () => setConnected(true));
    es.addEventListener('alert', (ev) => {
      const a = JSON.parse(ev.data);
      setLive(a);
      playAlarm();
      load();
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(`Kavach: ${a.senior.name}`, { body: `${a.incident.scamTitle} — ${a.incident.flow === 'emergency_loss' ? t('family.moneyLost') : t(`level.${a.incident.riskLevel}`)}`, icon: '/icon-192.png' });
      }
    });
    es.onerror = () => setConnected(false);
    return () => es.close();
  }, [auth?.token, load, t]);

  return (
    <main className="mx-auto max-w-4xl space-y-5 px-4 py-6">
      <div className="flex items-center gap-3">
        <a href="/" className="grid h-11 w-11 place-items-center rounded-full bg-white/90 ring-1 ring-slate-300" aria-label={t('msg.back')}>
          <ArrowLeft aria-hidden className="h-5 w-5" />
        </a>
        <div className="flex-1">
          <h1 className="text-3xl font-extrabold">{t('family.title')}</h1>
          <p className="text-base text-ink-muted">{t('family.subtitle')}</p>
        </div>
        {auth?.token && (
          <span className={cx('inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold', connected ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600')}>
            <span className={cx('h-2.5 w-2.5 rounded-full', connected ? 'animate-pulse bg-emerald-600' : 'bg-slate-400')} />
            {connected ? t('family.live') : t('family.offline')}
          </span>
        )}
      </div>

      {!auth?.token ? (
        <section className="card space-y-3 p-5">
          <h2 className="text-xl font-bold">{inviteRef.current ? t('family.signInToAccept') : t('family.signIn')}</h2>
          <SignInForm />
        </section>
      ) : (
        <>
          {live && (
            <section role="alert" className="alarm-pulse rounded-3xl p-5 text-white">
              <p className="flex items-center gap-2 text-2xl font-extrabold">
                <BellRing aria-hidden className="h-7 w-7" />
                {t('family.alertNow', { name: live.senior.name })}
              </p>
              <p className="mt-1 text-xl font-semibold">
                {live.incident.scamTitle} · {formatISTShort(live.incident.updatedAt ?? live.incident.createdAt, locale)}
              </p>
              <p className="mt-2 text-lg">{live.incident.flow === 'emergency_loss' ? t('family.alertLostAdvice') : t('family.alertAdvice')}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {live.incident.flow === 'emergency_loss' && (
                  <a href="tel:1930" className="btn bg-white text-red-800">
                    <Phone aria-hidden className="h-5 w-5" />
                    1930
                  </a>
                )}
                <button type="button" onClick={() => setLive(null)} className="btn bg-white/15 text-white ring-1 ring-white/50">
                  {t('family.dismiss')}
                </button>
              </div>
            </section>
          )}
          {'Notification' in window && Notification.permission === 'default' && (
            <button type="button" onClick={() => Notification.requestPermission()} className="btn-ghost w-full">
              <BellRing aria-hidden className="h-5 w-5" />
              {t('family.enableNotifications')}
            </button>
          )}
          {error && <p role="alert" className="rounded-2xl bg-crimson-soft px-4 py-3 text-lg text-crimson-dark">{error}</p>}
          {data && data.seniors.length === 0 && (
            <section className="card space-y-2 p-5">
              <h2 className="flex items-center gap-2 text-xl font-bold">
                <Users aria-hidden className="h-5 w-5" />
                {t('family.emptyTitle')}
              </h2>
              <p className="text-lg text-ink-soft">{t('family.emptyBody')}</p>
            </section>
          )}
          {data?.seniors.map((s) => {
            const latest = s.incidents[0];
            const danger = latest && (latest.flow === 'emergency_loss' || latest.riskLevel === 'CRITICAL');
            return (
              <section key={s.id} className="card space-y-3 p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className={cx('grid h-12 w-12 place-items-center rounded-2xl text-white', danger ? 'bg-red-700' : 'bg-emerald-700')}>
                    {danger ? <ShieldAlert aria-hidden className="h-6 w-6" /> : <ShieldCheck aria-hidden className="h-6 w-6" />}
                  </span>
                  <div className="flex-1">
                    <h2 className="text-2xl font-bold">{s.name}</h2>
                    <p className="text-base text-ink-muted">
                      {s.phone} · {t('family.lastActive')} {s.lastSeen ? formatISTShort(s.lastSeen, locale) : '—'}
                    </p>
                  </div>
                  <span className="rounded-full bg-white px-3 py-1 text-base font-semibold ring-1 ring-slate-200">
                    {t('family.caseCount', { count: s.incidents.length })}
                  </span>
                </div>
                {s.incidents.length ? (
                  <ul className="space-y-2">
                    {s.incidents.map((inc) => (
                      <Incident key={inc.id} inc={inc} />
                    ))}
                  </ul>
                ) : (
                  <p className="text-lg text-ink-soft">{t('family.noCases')}</p>
                )}
              </section>
            );
          })}
          <button
            type="button"
            onClick={async () => {
              await api.logout().catch(() => {});
              setAuth(null);
            }}
            className="min-h-[44px] flex items-center gap-2 text-base font-semibold text-ink-soft underline underline-offset-4"
          >
            <LogOut aria-hidden className="h-4 w-4" />
            {t('account.signOut')}
          </button>
        </>
      )}
    </main>
  );
}
