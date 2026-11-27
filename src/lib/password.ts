// Regole della v1.1.2 Accessi: password, codici via email, errori di Supabase.
// Logica pura (tranne il promemoria in localStorage), provata in password.test.ts.

/** Lunghezza minima della password (la stessa impostata in Supabase). */
export const MIN_PASSWORD = 10;

export interface PasswordCheck {
  long: boolean;   // almeno MIN_PASSWORD caratteri
  match: boolean;  // conferma uguale (e non vuota)
  ok: boolean;
}

export function checkPassword(password: string, confirm: string): PasswordCheck {
  const long = [...password].length >= MIN_PASSWORD;
  const match = confirm.length > 0 && password === confirm;
  return { long, match, ok: long && match };
}

/** Il codice arriva via email: si accettano spazi o trattini copiati per errore. */
export function normalizeCode(raw: string): string {
  return raw.replace(/\D/g, '');
}

/** Supabase manda codici di 6 cifre (la lunghezza si può portare fino a 10). */
export function codeLooksOk(code: string): boolean {
  return /^\d{6,10}$/.test(code);
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function emailLooksOk(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/** Esiti delle operazioni di accesso, tradotti poi in messaggi italiani. */
export type AuthOutcome =
  | 'ok'
  | 'credentials'   // email o password errate
  | 'current'       // password attuale errata (Cambia password)
  | 'invalid_code'  // codice sbagliato, già usato o scaduto (Supabase non distingue)
  | 'same'          // la nuova password è uguale a quella di prima
  | 'weak'          // rifiutata dalle regole di Supabase
  | 'rate'          // troppe richieste ravvicinate
  | 'session'       // sessione scaduta: serve rientrare
  | 'network'
  | 'generic';

interface AuthErrorLike {
  code?: string;
  status?: number;
  name?: string;
  message?: string;
}

/** Traduce un errore di supabase-js in un esito. `context` cambia il senso di un 400. */
export function classifyAuthError(error: AuthErrorLike | null | undefined, context: 'login' | 'otp' | 'update' | 'recover', online = true): AuthOutcome {
  if (!error) return 'ok';
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  if (!online || error.name === 'AuthRetryableFetchError' || msg.includes('failed to fetch')) return 'network';
  if (error.status === 429 || code.startsWith('over_') || msg.includes('security purposes')) return 'rate';
  if (code === 'same_password' || msg.includes('should be different')) return 'same';
  if (code === 'weak_password' || msg.includes('password should be')) return 'weak';
  if (code === 'session_not_found' || code === 'session_expired' || code === 'reauthentication_needed' || code === 'no_authorization') return 'session';
  if (context === 'otp' && (code === 'otp_expired' || code === 'otp_disabled' || error.status === 403 || error.status === 400 || error.status === 401)) return 'invalid_code';
  if (context === 'login' && (code === 'invalid_credentials' || error.status === 400)) return 'credentials';
  return 'generic';
}

// ---------- promemoria "devi scegliere la password" su questo dispositivo ----------
// Dopo un codice di invito o di recupero la sessione è aperta, ma la password va ancora
// scelta: se l'app si chiude a metà, alla riapertura si torna alla schermata comune.

export type SetReason = 'invite' | 'recovery' | 'first';
const KEY = 'quadra-set-password';

export function pendingReason(): SetReason | null {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'invite' || v === 'recovery' ? v : null;
  } catch {
    return null;
  }
}

export function setPending(reason: 'invite' | 'recovery' | null): void {
  try {
    if (reason) localStorage.setItem(KEY, reason);
    else localStorage.removeItem(KEY);
  } catch {
    /* archivio del browser non disponibile: si va avanti senza promemoria */
  }
}
