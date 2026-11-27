import { useState, type FormEvent } from 'react';
import { useAuth } from '../auth/AuthProvider';
import { useI18n, type MsgKey } from '../lib/i18n';
import { checkPassword, MIN_PASSWORD, type AuthOutcome, type SetReason } from '../lib/password';

/** Schermata comune "Scegli la tua password" (invito, recupero, password provvisoria)
 *  e, con mode 'change', "Cambia password" dalle Impostazioni. */
export function PasswordForm({ mode, email, onDone, onBack }: {
  mode: SetReason | 'change';
  email: string;
  onDone: () => void;
  onBack?: () => void; // solo per 'change': la schermata comune non si salta
}) {
  const { setPassword, changePassword, signOut } = useAuth();
  const { t } = useI18n();
  const [current, setCurrent] = useState('');
  const [pw, setPw] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MsgKey | null>(null);
  const check = checkPassword(pw, confirm);
  const change = mode === 'change';

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!check.ok || (change && !current)) return;
    setBusy(true);
    setError(null);
    const out: AuthOutcome = change ? await changePassword(email, current, pw) : await setPassword(pw);
    setBusy(false);
    if (out === 'ok') onDone();
    else setError(errKey(out));
  }

  const rule = (ok: boolean, key: MsgKey) => (
    <li className={ok ? 'ok' : ''}>
      <i className={`ph ${ok ? 'ph-check-circle' : 'ph-circle'}`} aria-hidden="true" /> {t(key, { n: MIN_PASSWORD })}
    </li>
  );

  const form = (
    <form className="card form" onSubmit={onSubmit}>
      {!change && <h2>{t('pw.title')}</h2>}
      <p className="muted small">{t(`pw.intro.${mode}`)}</p>
      {/* per i gestori di password (Portachiavi iCloud, 1Password): a quale utente appartiene */}
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      {change && (
        <label>
          <span>{t('pw.current')}</span>
          <input type={show ? 'text' : 'password'} autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
      )}
      <label>
        <span>{t('pw.new')}</span>
        <input type={show ? 'text' : 'password'} autoComplete="new-password" required autoFocus={!change} value={pw} onChange={(e) => setPw(e.target.value)} />
      </label>
      <label>
        <span>{t('pw.confirm')}</span>
        <input type={show ? 'text' : 'password'} autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      </label>
      <ul className="ac-rules">
        {rule(check.long, 'pw.rule.length')}
        {rule(check.match, 'pw.rule.match')}
      </ul>
      <label className="ac-show">
        <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> {t('pw.show')}
      </label>
      {error && <p className="error" role="alert">{t(error)}</p>}
      <button type="submit" className="primary" disabled={busy || !check.ok || (change && !current)}>
        {busy ? t('pw.saving') : t(change ? 'pw.save.change' : 'pw.save')}
      </button>
    </form>
  );

  if (change) {
    return (
      <main className="page">
        <header className="topbar">
          <button type="button" className="icon-btn" aria-label={t('common.back')} onClick={onBack}>
            <i className="ph ph-caret-left" aria-hidden="true" />
          </button>
          <h1>{t('pw.change.title')}</h1>
          <span className="icon-btn" />
        </header>
        {form}
      </main>
    );
  }

  return (
    <main className="login">
      <div className="brand">
        <img src="/icons/favicon.svg" alt="" width="56" height="56" />
        <h1>Quadra</h1>
        <p className="muted small">{email}</p>
      </div>
      {form}
      <button type="button" className="ghost ac-out" onClick={() => void signOut()}>
        <i className="ph ph-sign-out" aria-hidden="true" /> {t('set.logout')}
      </button>
    </main>
  );
}

function errKey(out: AuthOutcome): MsgKey {
  switch (out) {
    case 'current': return 'pw.err.current';
    case 'same': return 'pw.err.same';
    case 'weak': return 'pw.err.weak';
    case 'session': return 'pw.err.session';
    case 'network': return 'pw.err.network';
    case 'rate': return 'auth.err.rate';
    default: return 'auth.err.generic';
  }
}
