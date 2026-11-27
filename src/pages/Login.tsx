import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { useI18n, type MsgKey } from '../lib/i18n';
import { codeLooksOk, emailLooksOk, normalizeCode, type AuthOutcome } from '../lib/password';

type Mode =
  | { name: 'login' }
  | { name: 'forgot' }                                   // email per il codice di recupero
  | { name: 'code'; type: 'invite' | 'recovery' };       // email + codice

/** Secondi da attendere prima di chiedere un altro codice (Supabase: uno al minuto per indirizzo). */
const RESEND_AFTER = 60;

export function authErrorKey(out: AuthOutcome, ctx: 'login' | 'code' | 'recover'): MsgKey {
  if (out === 'invalid_code') return ctx === 'code' ? 'auth.err.code' : 'auth.err.generic';
  if (out === 'credentials') return 'login.error.credentials';
  if (out === 'network') return ctx === 'login' ? 'login.error.network' : 'auth.err.network';
  if (out === 'rate') return ctx === 'recover' ? 'auth.err.rateMail' : 'auth.err.rate';
  return 'auth.err.generic';
}

export function Login() {
  const { signIn, verifyCode, requestRecovery } = useAuth();
  const { t } = useI18n();
  const [mode, setMode] = useState<Mode>({ name: 'login' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MsgKey | null>(null);
  const [info, setInfo] = useState<MsgKey | null>(null);
  const [wait, setWait] = useState(0); // secondi prima di poter rinviare il codice

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  function go(m: Mode) {
    setMode(m);
    setError(null);
    setInfo(null);
    setCode('');
  }

  async function onLogin(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const out = await signIn(email, password);
    if (out !== 'ok') setError(authErrorKey(out, 'login'));
    setBusy(false);
  }

  async function sendRecovery() {
    if (!emailLooksOk(email.trim())) { setError('auth.err.email'); return; }
    setBusy(true);
    setError(null);
    const out = await requestRecovery(email);
    setBusy(false);
    if (out === 'ok') {
      // stessa risposta per chiunque: la schermata non rivela chi usa Quadra
      setMode({ name: 'code', type: 'recovery' });
      setCode('');
      setInfo('auth.sent');
      setWait(RESEND_AFTER);
    } else setError(authErrorKey(out, 'recover'));
  }

  async function onCode(e: FormEvent) {
    e.preventDefault();
    if (mode.name !== 'code') return;
    const clean = normalizeCode(code);
    if (!emailLooksOk(email.trim())) { setError('auth.err.email'); return; }
    if (!codeLooksOk(clean)) { setError('auth.err.codeFormat'); return; }
    setBusy(true);
    setError(null);
    const out = await verifyCode(email, clean, mode.type);
    // con 'ok' la sessione è aperta: l'app passa da sola a "Scegli la tua password"
    if (out !== 'ok') { setError(authErrorKey(out, 'code')); setBusy(false); }
  }

  const emailField = (autoFocus = false) => (
    <label>
      <span>{t('login.email')}</span>
      <input type="email" autoComplete="username" inputMode="email" autoCapitalize="none" required autoFocus={autoFocus}
        value={email} onChange={(e) => setEmail(e.target.value)} />
    </label>
  );
  const messages = (
    <>
      {info && <p className="muted small" role="status">{t(info)}</p>}
      {error && <p className="error" role="alert">{t(error)}</p>}
    </>
  );

  return (
    <main className="login">
      <div className="brand">
        <img src="/icons/favicon.svg" alt="" width="56" height="56" />
        <h1>Quadra</h1>
        <p className="muted">{t('app.tagline')}</p>
      </div>

      {mode.name === 'login' && (
        <>
          <form onSubmit={onLogin} className="card form">
            {emailField()}
            <label>
              <span>{t('login.password')}</span>
              <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            {messages}
            <button type="submit" className="primary" disabled={busy}>
              {busy ? t('login.busy') : t('login.submit')}
            </button>
          </form>
          <div className="ac-links">
            <button type="button" className="ghost" onClick={() => go({ name: 'forgot' })}>{t('auth.forgot')}</button>
            <button type="button" className="ghost" onClick={() => go({ name: 'code', type: 'invite' })}>{t('auth.haveInvite')}</button>
          </div>
          <p className="muted small center">{t('login.invite')}</p>
        </>
      )}

      {mode.name === 'forgot' && (
        <form className="card form" onSubmit={(e) => { e.preventDefault(); void sendRecovery(); }}>
          <h2>{t('auth.forgot.title')}</h2>
          <p className="muted small">{t('auth.forgot.hint')}</p>
          {emailField(true)}
          {messages}
          <button type="submit" className="primary" disabled={busy}>{busy ? t('auth.sending') : t('auth.send')}</button>
          <button type="button" className="ghost" onClick={() => go({ name: 'login' })}>{t('auth.backToLogin')}</button>
        </form>
      )}

      {mode.name === 'code' && (
        <form className="card form" onSubmit={onCode}>
          <h2>{t(mode.type === 'invite' ? 'auth.invite.title' : 'auth.code.title')}</h2>
          <p className="muted small">{t(mode.type === 'invite' ? 'auth.invite.hint' : 'auth.code.hint')}</p>
          {emailField(mode.type === 'invite')}
          <label>
            <span>{t('auth.code')}</span>
            <input className="ac-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={12} required
              autoFocus={mode.type === 'recovery'} placeholder="123456" value={code} onChange={(e) => setCode(e.target.value)} />
          </label>
          {messages}
          <button type="submit" className="primary" disabled={busy}>{busy ? t('auth.checking') : t('auth.continue')}</button>
          {mode.type === 'recovery' && (
            <button type="button" className="ghost" disabled={busy || wait > 0} onClick={() => void sendRecovery()}>
              {wait > 0 ? t('auth.resendIn', { n: wait }) : t('auth.resend')}
            </button>
          )}
          <button type="button" className="ghost" onClick={() => go({ name: 'login' })}>{t('auth.backToLogin')}</button>
        </form>
      )}
    </main>
  );
}
