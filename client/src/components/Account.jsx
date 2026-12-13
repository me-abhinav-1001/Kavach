import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, KeyRound, LayoutDashboard, LogOut, MessageCircle, ShieldCheck, Smartphone, UserMinus, Users } from 'lucide-react';
import { useI18n } from '../i18n/index.jsx';
import { api, getAuth, onAuthChange, setAuth } from '../lib/api.js';

export function useAuth() {
  const [auth, setLocal] = useState(() => getAuth());
  useEffect(() => onAuthChange(setLocal), []);
  return auth;
}

const ERRORS = { wait: 'account.errWait', too_many: 'account.errTooMany', invalid: 'account.errInvalid', expired: 'account.errExpired', sms_failed: 'account.errSms', disabled: 'account.errDisabled' };

/** Phone → 6-digit code. In demo mode (no SMS service) the code is shown, clearly labelled. */
export function SignInForm({ onDone, askName = true }) {
  const { t } = useI18n();
  const [step, setStep] = useState('phone');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [demoCode, setDemoCode] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const fail = (err) => setError(t(ERRORS[err?.data?.error] ?? 'account.errGeneric', { s: err?.data?.retryAfterS ?? 30 }));
  const start = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.authStart(phone);
      setDemoCode(r.demoCode ?? null);
      setStep('code');
    } catch (err) {
      if (err.status === 400) setError(t('account.errPhone'));
      else fail(err);
    } finally {
      setBusy(false);
    }
  };
  const verify = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.authVerify(phone, code, name);
      setAuth({ token: r.token, user: r.user });
      onDone?.(r.user);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  };

  const input = 'mt-1 block min-h-[52px] w-full rounded-2xl border-2 border-slate-300 bg-white px-4 text-lg focus:border-blue-700 focus:outline-none';
  return step === 'phone' ? (
    <form onSubmit={start} className="space-y-3">
      <label className="block">
        <span className="text-lg font-semibold">{t('account.phone')}</span>
        <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="98765 43210" className={input} />
      </label>
      {askName && (
        <label className="block">
          <span className="text-lg font-semibold">{t('account.name')}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} className={input} />
        </label>
      )}
      {error && <p role="alert" className="rounded-xl bg-crimson-soft px-3 py-2 text-base text-crimson-dark">{error}</p>}
      <button type="submit" disabled={busy || phone.replace(/\D/g, '').length < 10} className="btn w-full bg-gradient-to-br from-blue-700 to-indigo-700 text-white">
        <Smartphone aria-hidden className="h-5 w-5" />
        {t('account.sendCode')}
      </button>
    </form>
  ) : (
    <form onSubmit={verify} className="space-y-3">
      {demoCode && (
        <p className="rounded-2xl bg-amber-50 px-4 py-3 text-base text-amber-900 ring-1 ring-amber-200">
          {t('account.demoNote')} <strong className="ml-1 font-mono text-xl tracking-widest">{demoCode}</strong>
        </p>
      )}
      <label className="block">
        <span className="text-lg font-semibold">{t('account.code')}</span>
        <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} className={`${input} font-mono text-2xl tracking-[0.4em]`} />
      </label>
      <p className="text-base text-ink-muted">{t('account.codeSafety')}</p>
      {error && <p role="alert" className="rounded-xl bg-crimson-soft px-3 py-2 text-base text-crimson-dark">{error}</p>}
      <button type="submit" disabled={busy || code.replace(/\D/g, '').length !== 6} className="btn w-full bg-gradient-to-br from-blue-700 to-indigo-700 text-white">
        <KeyRound aria-hidden className="h-5 w-5" />
        {t('account.verify')}
      </button>
      <button type="button" onClick={() => setStep('phone')} className="min-h-[44px] w-full text-base font-semibold text-blue-800 underline underline-offset-4">
        {t('account.changeNumber')}
      </button>
    </form>
  );
}

/** Settings section: why sign in, sign in, then invite family / see who is linked / sign out. */
export function AccountSection({ onSignedIn }) {
  const { t } = useI18n();
  const auth = useAuth();
  const [invite, setInvite] = useState(null);
  const [dash, setDash] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (auth?.token) api.familyDashboard().then(setDash).catch(() => {});
    else setDash(null);
  }, [auth?.token]);

  if (!auth?.token) {
    return (
      <div className="space-y-3">
        <p className="text-base text-ink-soft">{t('account.why')}</p>
        <ul className="space-y-1 text-base">
          {['account.perk1', 'account.perk2', 'account.perk3'].map((k) => (
            <li key={k} className="flex items-start gap-2">
              <CheckCircle2 aria-hidden className="mt-1 h-4 w-4 shrink-0 text-emerald-700" />
              {t(k)}
            </li>
          ))}
        </ul>
        <SignInForm onDone={onSignedIn} />
      </div>
    );
  }

  const makeInvite = async () => setInvite(await api.familyInvite());
  return (
    <div className="space-y-4">
      <p className="flex items-center gap-2 text-lg">
        <ShieldCheck aria-hidden className="h-5 w-5 text-emerald-700" />
        <span>
          {t('account.signedInAs')} <strong>{auth.user?.name || auth.user?.phone}</strong> <span className="text-ink-muted">{auth.user?.phone}</span>
        </span>
      </p>
      <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
        <h4 className="flex items-center gap-2 text-lg font-bold">
          <Users aria-hidden className="h-5 w-5" />
          {t('account.familyTitle')}
        </h4>
        <p className="mt-1 text-base text-ink-muted">{t('account.familyHelp')}</p>
        {(dash?.family ?? []).length > 0 && (
          <ul className="mt-2 space-y-1">
            {dash.family.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-2 text-base">
                <span>
                  {f.name} <span className="text-ink-muted">{f.phone}</span>
                </span>
                <button type="button" onClick={() => api.familyUnlink(f.id).then(() => api.familyDashboard().then(setDash))} className="grid h-10 w-10 place-items-center rounded-full ring-1 ring-slate-300" aria-label={t('account.remove')}>
                  <UserMinus aria-hidden className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {!invite ? (
          <button type="button" onClick={makeInvite} className="btn mt-3 w-full bg-gradient-to-br from-emerald-600 to-teal-700 text-white">
            <Users aria-hidden className="h-5 w-5" />
            {t('account.invite')}
          </button>
        ) : (
          <div className="mt-3 space-y-2">
            <a href={invite.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn w-full bg-emerald-700 text-white">
              <MessageCircle aria-hidden className="h-5 w-5" />
              {t('account.inviteWhatsApp')}
            </a>
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(invite.url).then(() => setCopied(true))}
              className="btn-ghost w-full"
            >
              <Copy aria-hidden className="h-5 w-5" />
              {copied ? t('account.copied') : t('account.copyLink')}
            </button>
            <p className="text-center font-mono text-lg tracking-widest text-ink-soft">{invite.code}</p>
          </div>
        )}
      </div>
      {(auth.user?.watching ?? 0) > 0 || (dash?.seniors ?? []).length > 0 ? (
        <a href="/family" className="btn-ghost w-full">
          <LayoutDashboard aria-hidden className="h-5 w-5" />
          {t('account.openDashboard')}
        </a>
      ) : null}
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
    </div>
  );
}
