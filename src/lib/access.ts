import type { QuadraDB } from './db';
import { supabase } from './supabase';

/**
 * L'utente deve scegliere la password prima di usare l'app? (indicatore must_set_password,
 * patch SQL v2.2). Si chiede al server; senza rete, o se la colonna non c'è ancora,
 * vale l'ultimo profilo scaricato su questo dispositivo.
 */
export async function mustSetPassword(db: QuadraDB, userId: string, timeoutMs = 6000): Promise<boolean> {
  try {
    const query = supabase.from('profiles').select('must_set_password').eq('id', userId).maybeSingle();
    const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs));
    const { data, error } = await Promise.race([query, timeout]);
    if (!error && data) return (data as { must_set_password?: boolean }).must_set_password === true;
  } catch {
    /* rete assente o lenta: si guarda il dispositivo */
  }
  const local = await db.profile.get(userId).catch(() => undefined);
  return local?.must_set_password === true;
}

/** Dopo il cambio il server ha già azzerato l'indicatore (trigger): si allinea la copia locale. */
export async function markPasswordSet(db: QuadraDB, userId: string): Promise<void> {
  const local = await db.profile.get(userId).catch(() => undefined);
  if (local?.must_set_password) await db.profile.update(userId, { must_set_password: false });
}
