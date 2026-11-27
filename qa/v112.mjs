// Collaudo v1.1.2 Accessi: accesso, recupero con codice, invito con codice, password
// provvisoria con cambio obbligatorio, cambio da Impostazioni, uscita con dati in coda.
// Supabase è simulato dalle rotte del browser (autenticazione compresa).
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');

const UID = '00000000-0000-4000-8000-000000000001';
const EMAIL = 'prova@example.test';
const ts = '2026-11-01T10:00:00Z';
const base = { user_id: UID, updated_at: ts, client_modified_at: ts, deleted_at: null };
const macros = [{ ...base, id: 'm-casa', tx_kind: 'expense', name: 'Casa', icon: 'house', color: '#3987e5', sort_order: 1, archived: false },
  { ...base, id: 'm-ent', tx_kind: 'income', name: 'Entrate', icon: 'wallet', color: '#199e70', sort_order: 2, archived: false }];
const categories = [{ ...base, id: 'c-boll', macro_id: 'm-casa', name: 'Bollette', icon: 'lightning', shade: null, flag: 'essential', pinned_slot: null, sort_order: 1, archived: false },
  { ...base, id: 'c-stip', macro_id: 'm-ent', name: 'Stipendio', icon: 'briefcase', shade: null, flag: 'essential', pinned_slot: null, sort_order: 2, archived: false }];

// stato del server finto
const srv = { password: 'provvisoria-1', must: false, code: '482915', calls: [] };
const profile = () => ({ id: UID, display_name: 'Prova', role: 'user', locale: 'it', theme: 'dark', base_currency: 'EUR', must_set_password: srv.must, updated_at: ts });
const user = { id: UID, aud: 'authenticated', role: 'authenticated', email: EMAIL, app_metadata: {}, user_metadata: {}, created_at: ts };
const session = () => ({ access_token: 'x.y.z', token_type: 'bearer', expires_in: 360000, expires_at: Math.floor(Date.now() / 1000) + 360000, refresh_token: 'r', user });

const out = process.argv[2] ?? '/tmp/quadra-qa-112';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 763 }, deviceScaleFactor: 2, locale: 'it-IT', timezoneId: 'Europe/Rome', serviceWorkers: 'block' });
const page = await ctx.newPage();
await page.clock.install({ time: new Date('2026-11-27T21:00:00+01:00') });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
// i 4xx dell'autenticazione sono voluti: il browser li scrive in console
page.on('console', (m) => { if (m.type() === 'error' && !/status of (400|403|422|429)|ERR_INTERNET_DISCONNECTED/.test(m.text())) errors.push(m.text()); });

await page.route('http://localhost:54321/**', async (route) => {
  const req = route.request();
  const url = new URL(req.url());
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers, body: JSON.stringify(body) });
  if (req.method() === 'OPTIONS') return json({});
  const p = url.pathname;
  const body = req.postData() ? JSON.parse(req.postData()) : null;
  if (p.startsWith('/auth/v1/')) srv.calls.push([req.method(), p.replace('/auth/v1/', ''), body]);
  if (p === '/auth/v1/token') {
    if (body?.email === EMAIL && body?.password === srv.password) return json(session());
    return json({ code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
  }
  if (p === '/auth/v1/verify') {
    if (body?.email === EMAIL && body?.token === srv.code) { srv.code = 'usato'; return json(session()); }
    return json({ code: 403, error_code: 'otp_expired', msg: 'Token has expired or is invalid' }, 403);
  }
  if (p === '/auth/v1/recover') {
    if (srv.calls.filter(([, q]) => q === 'recover').length > 1) return json({ code: 429, error_code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' }, 429);
    return json({});
  }
  if (p === '/auth/v1/user' && req.method() === 'PUT') {
    if (body?.password === srv.password) return json({ code: 422, error_code: 'same_password', msg: 'New password should be different from the old password.' }, 422);
    srv.password = body.password;
    srv.must = false; // il trigger della patch v2.2
    return json(user);
  }
  if (p === '/auth/v1/user') return json(user);
  if (p === '/auth/v1/logout') return route.fulfill({ status: 204, headers });
  if (p === '/rest/v1/profiles') return json(/pgrst\.object/.test(req.headers()['accept'] ?? '') ? profile() : [profile()]);
  if (p === '/rest/v1/macros') return json(macros);
  if (p === '/rest/v1/categories') return json(categories);
  if (p.startsWith('/rest/v1/rpc/')) return json(null);
  return json([]);
});
await page.route('https://api.frankfurter.dev/**', (r) => r.abort());

const results = [];
const ok = (name, cond, detail = '') => { results.push(cond); console.log(cond ? 'OK ' : 'KO ', name, detail); };
const settle = async () => { await page.clock.runFor(800); await page.waitForTimeout(250); };
const text = () => page.locator('main').innerText();
const shot = (n) => page.screenshot({ path: `${out}/${n}.png`, fullPage: true });
const inHome = () => page.locator('.donut').count().then((c) => c > 0);
const pwScreen = () => page.locator('h2', { hasText: 'Scegli la tua password' }).count().then((c) => c > 0);
const fillPw = async (a, b = a) => { await page.fill('input[autocomplete=new-password] >> nth=0', a); await page.fill('input[autocomplete=new-password] >> nth=1', b); };
const submit = () => page.locator('button[type=submit]');

// ---------- 1. accesso ----------
await page.goto('http://localhost:4173/');
await page.waitForSelector('text=Password dimenticata?');
ok('login: link «Password dimenticata?» e «Ho un codice di invito»', (await page.locator('text=Ho un codice di invito').count()) === 1);
await shot('a1-login');
await page.fill('input[type=email]', EMAIL);
await page.fill('input[type=password]', 'sbagliata');
await submit().click();
await page.waitForSelector('.error');
ok('password errata: messaggio', /Email o password non corretti/.test(await text()));

// ---------- 2. recupero autonomo ----------
await page.click('text=Password dimenticata?');
ok('recupero: email già compilata', (await page.inputValue('input[type=email]')) === EMAIL);
await submit().click();
await page.waitForSelector('text=Inserisci il codice');
ok('recupero: risposta neutra «se l’email è registrata»', /Se l’email è registrata/.test(await text()));
ok('recupero: «Invia di nuovo» bloccato per un minuto', /tra 60 s/.test(await text()) && await page.locator('button:has-text("tra 60 s")').isDisabled());
await shot('a2-codice');
await page.fill('.ac-code', '12345');
await submit().click();
ok('codice troppo corto: messaggio', /6 cifre/.test(await page.locator('.error').innerText()));
await page.fill('.ac-code', '111111');
await submit().click();
await page.waitForSelector('text=Codice non valido o scaduto');
ok('codice sbagliato o scaduto: messaggio', true);
ok('dopo un codice sbagliato nessun promemoria rimasto', (await page.evaluate(() => localStorage.getItem('quadra-set-password'))) === null);
for (let i = 0; i < 62; i++) { await page.clock.runFor(1000); await page.waitForTimeout(15); }
await page.click('text=Non è arrivato? Invia di nuovo');
await page.waitForSelector('text=Hai già chiesto un codice da poco');
ok('secondo invio rifiutato da Supabase: messaggio di attesa', true);
await page.fill('.ac-code', '482 915');
await submit().click();
await page.waitForSelector('text=Scegli la tua password');
ok('codice giusto (con spazio): schermata comune', /Codice corretto/.test(await text()));
ok('verifica inviata con tipo recovery', srv.calls.some(([m, q, b]) => q === 'verify' && b.type === 'recovery' && b.token === '482915'));
ok('schermata comune: nessuna Home né barra in basso', !(await inHome()) && (await page.locator('nav').count()) === 0);
ok('schermata comune: nessun pulsante Indietro', (await page.locator('button[aria-label="Indietro"]').count()) === 0);
await fillPw('corta');
ok('regola «almeno 10 caratteri» non spuntata, Salva spento', !(await page.locator('.ac-rules li').first().getAttribute('class'))?.includes('ok') && await submit().isDisabled());
await fillPw('lunga-abbastanza', 'lunga-abbastanzX');
ok('lunghezza ok, conferma diversa: Salva spento', (await page.locator('.ac-rules li.ok').count()) === 1 && await submit().isDisabled());
await shot('a3-scegli');
// l'app si chiude a metà: alla riapertura si torna qui
await page.reload();
await page.waitForSelector('text=Scegli la tua password');
ok('ricaricando a metà si resta sulla schermata comune', !(await inHome()));
await fillPw('nuova-password-1');
ok('regole spuntate, Salva acceso', (await page.locator('.ac-rules li.ok').count()) === 2 && !(await submit().isDisabled()));
await submit().click();
await page.waitForSelector('.donut');
await settle();
ok('salvata: si entra nella Home', srv.password === 'nuova-password-1');
ok('promemoria cancellato', (await page.evaluate(() => localStorage.getItem('quadra-set-password'))) === null);

// ---------- 3. cambia password da Impostazioni ----------
await page.click('button[aria-label="Impostazioni"]');
await page.click('text=Cambia password');
await page.waitForSelector('text=Password attuale');
await shot('a4-cambia');
await page.fill('input[autocomplete=current-password]', 'non-e-questa');
await fillPw('altra-password-2');
await submit().click();
await page.waitForSelector('text=La password attuale non è corretta');
ok('cambio: password attuale errata rifiutata', srv.password === 'nuova-password-1');
await page.fill('input[autocomplete=current-password]', 'nuova-password-1');
await fillPw('nuova-password-1');
await submit().click();
await page.waitForSelector('text=Deve essere diversa');
ok('cambio: stessa password rifiutata', true);
await fillPw('altra-password-2');
await submit().click();
await page.waitForSelector('.toast:has-text("Password cambiata")');
ok('cambio riuscito, si torna alle Impostazioni', srv.password === 'altra-password-2' && (await page.locator('h1', { hasText: 'Impostazioni' }).count()) === 1);
await settle();

// ---------- 4. uscita con dati in coda ----------
await ctx.setOffline(true);
await page.evaluate((uid) => new Promise((resolve, reject) => {
  const r = indexedDB.open(`quadra-${uid}`);
  r.onsuccess = () => {
    const tx = r.result.transaction('outbox', 'readwrite');
    tx.objectStore('outbox').put({ key: 'tx:00000000-0000-4000-9000-000000000099', kind: 'tx', id: '00000000-0000-4000-9000-000000000099', at: new Date().toISOString() });
    tx.oncomplete = () => { r.result.close(); resolve(); };
    tx.onerror = () => reject(tx.error);
  };
  r.onerror = () => reject(r.error);
}), UID);
// la coda scritta da fuori non arriva alle query già aperte: si riapre la schermata
await page.click('button[aria-label="Indietro"]');
await page.click('button[aria-label="Impostazioni"]');
await settle();
const out1 = page.locator('button.secondary:has-text("Esci")');
await out1.scrollIntoViewIfNeeded();
await out1.click();
await page.waitForSelector('text=non ancora inviata');
ok('Esci con dati in coda: avviso e secondo tocco', /Esci comunque/.test(await out1.innerText()));
await shot('a5-esci');
await out1.click();
await page.waitForSelector('text=Password dimenticata?');
const kept = await page.evaluate((uid) => new Promise((resolve) => {
  const r = indexedDB.open(`quadra-${uid}`);
  r.onsuccess = () => { const q = r.result.transaction('outbox').objectStore('outbox').count(); q.onsuccess = () => { resolve(q.result); r.result.close(); }; };
}), UID);
ok('dopo l’uscita la coda resta sul dispositivo', kept === 1, `in coda: ${kept}`);
await ctx.setOffline(false);

// ---------- 5. password provvisoria con cambio obbligatorio ----------
srv.must = true;
srv.password = 'provvisoria-1';
await page.fill('input[type=email]', EMAIL);
await page.fill('input[type=password]', 'provvisoria-1');
await submit().click();
await page.waitForSelector('text=Scegli la tua password');
ok('password provvisoria: schermata comune al primo accesso', /provvisoria/.test(await text()) && !(await inHome()));
await fillPw('provvisoria-1');
await submit().click();
await page.waitForSelector('text=Deve essere diversa');
ok('riusare la provvisoria: rifiutato', srv.must === true);
await page.reload();
await page.waitForSelector('text=Scegli la tua password');
ok('ricaricando, l’obbligo resta (lo dice il server)', !(await inHome()));
await fillPw('mia-password-123');
await submit().click();
await page.waitForSelector('.donut');
ok('cambiata: indicatore azzerato e Home', srv.must === false);
await settle();
await page.reload();
await page.waitForSelector('.donut');
ok('alla riapertura nessun obbligo', !(await pwScreen()));

// ---------- 6. invito con codice ----------
await page.click('button[aria-label="Impostazioni"]');
const out2 = page.locator('button.secondary:has-text("Esci")');
await out2.scrollIntoViewIfNeeded();
await out2.click();
if (await page.locator('text=Esci comunque').count()) await out2.click();
await page.waitForSelector('text=Ho un codice di invito');
srv.must = true;
srv.password = '';
srv.code = '730014';
await page.click('text=Ho un codice di invito');
await page.waitForSelector('text=Primo accesso con invito');
await page.fill('input[type=email]', 'PROVA@example.test ');
await page.fill('.ac-code', '730014');
await shot('a6-invito');
await submit().click();
await page.waitForSelector('text=Benvenuto in Quadra');
ok('invito: email normalizzata e tipo invite', srv.calls.some(([, q, b]) => q === 'verify' && b.type === 'invite' && b.email === EMAIL));
// uscire dalla schermata comune è permesso (non saltarla)
await page.click('button.ac-out');
await page.waitForSelector('text=Ho un codice di invito');
ok('dalla schermata comune si può solo uscire', (await page.evaluate(() => localStorage.getItem('quadra-set-password'))) === null);
srv.code = '730015';
await page.click('text=Ho un codice di invito');
await page.fill('input[type=email]', EMAIL);
await page.fill('.ac-code', '730015');
await submit().click();
await page.waitForSelector('text=Benvenuto in Quadra');
await fillPw('la-mia-prima-pw');
await submit().click();
await page.waitForSelector('.donut');
ok('invito completato: password scelta e Home', srv.password === 'la-mia-prima-pw' && srv.must === false);
ok('nessuna pagina più larga dello schermo', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));

ok('nessun errore in console', errors.length === 0, errors.join(' | '));
const bad = results.filter((x) => !x).length;
console.log(`\n${results.length - bad}/${results.length} controlli superati`);
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
process.exit(bad ? 1 : 0);
