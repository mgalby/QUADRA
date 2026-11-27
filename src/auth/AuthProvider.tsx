import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { classifyAuthError, normalizeEmail, setPending, type AuthOutcome } from '../lib/password';

interface Auth {
  /** undefined = sto ancora leggendo la sessione salvata; null = non autenticato */
  session: Session | null | undefined;
  signIn: (email: string, password: string) => Promise<AuthOutcome>;
  /** Codice a 6 cifre ricevuto via email: invito o recupero. Apre la sessione. */
  verifyCode: (email: string, code: string, type: 'invite' | 'recovery') => Promise<AuthOutcome>;
  /** Manda il codice di recupero. Risponde 'ok' anche se l'email non è registrata (lo decide Supabase). */
  requestRecovery: (email: string) => Promise<AuthOutcome>;
  /** Nuova password per l'utente della sessione (dopo invito, recupero o password provvisoria). */
  setPassword: (password: string) => Promise<AuthOutcome>;
  /** Cambio su iniziativa dell'utente: prima si verifica quella attuale. */
  changePassword: (email: string, current: string, password: string) => Promise<AuthOutcome>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    // La sessione è salvata sul dispositivo: si riapre l'app già autenticati, anche offline.
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const signIn: Auth['signIn'] = async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email: normalizeEmail(email), password });
    return classifyAuthError(error, 'login', navigator.onLine);
  };

  const verifyCode: Auth['verifyCode'] = async (email, code, type) => {
    // il promemoria va scritto prima: la sessione si apre durante la chiamata
    setPending(type);
    const { error } = await supabase.auth.verifyOtp({ email: normalizeEmail(email), token: code, type });
    const out = classifyAuthError(error, 'otp', navigator.onLine);
    if (out !== 'ok') setPending(null);
    return out;
  };

  const requestRecovery: Auth['requestRecovery'] = async (email) => {
    const { error } = await supabase.auth.resetPasswordForEmail(normalizeEmail(email));
    return classifyAuthError(error, 'recover', navigator.onLine);
  };

  const setPassword: Auth['setPassword'] = async (password) => {
    const { error } = await supabase.auth.updateUser({ password });
    const out = classifyAuthError(error, 'update', navigator.onLine);
    if (out === 'ok') setPending(null);
    return out;
  };

  const changePassword: Auth['changePassword'] = async (email, current, password) => {
    const check = await supabase.auth.signInWithPassword({ email: normalizeEmail(email), password: current });
    const first = classifyAuthError(check.error, 'login', navigator.onLine);
    if (first === 'credentials') return 'current';
    if (first !== 'ok') return first;
    return setPassword(password);
  };

  // scope local: esce solo questo dispositivo, e funziona anche senza rete.
  // L'archivio locale (quadra-<utente>) resta: al prossimo accesso dello stesso utente
  // riparte da lì e invia ciò che era rimasto in coda.
  const signOut = async () => {
    setPending(null);
    await supabase.auth.signOut({ scope: 'local' });
  };

  return <Ctx.Provider value={{ session, signIn, verifyCode, requestRecovery, setPassword, changePassword, signOut }}>{children}</Ctx.Provider>;
}

export function useAuth(): Auth {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth fuori da AuthProvider');
  return ctx;
}
