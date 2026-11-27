import { describe, expect, it } from 'vitest';
import { checkPassword, classifyAuthError, codeLooksOk, emailLooksOk, normalizeCode, normalizeEmail, MIN_PASSWORD } from './password';

describe('regole della password', () => {
  it('almeno 10 caratteri e conferma uguale', () => {
    expect(MIN_PASSWORD).toBe(10);
    expect(checkPassword('123456789', '123456789')).toEqual({ long: false, match: true, ok: false });
    expect(checkPassword('1234567890', '1234567890')).toEqual({ long: true, match: true, ok: true });
    expect(checkPassword('1234567890', '1234567891')).toEqual({ long: true, match: false, ok: false });
    expect(checkPassword('', '').match).toBe(false);
  });
  it('conta i caratteri, non i byte (accenti ed emoji)', () => {
    expect(checkPassword('àèìòùàèìòù', 'àèìòùàèìòù').long).toBe(true);
    expect(checkPassword('😀😀😀😀😀😀😀😀😀', '').long).toBe(false);
  });
});

describe('codici ed email', () => {
  it('ripulisce il codice incollato', () => {
    expect(normalizeCode(' 123 456 ')).toBe('123456');
    expect(normalizeCode('123-456')).toBe('123456');
    expect(codeLooksOk('123456')).toBe(true);
    expect(codeLooksOk('12345')).toBe(false);
    expect(codeLooksOk('12345a')).toBe(false);
  });
  it('email', () => {
    expect(normalizeEmail('  Marco@Example.IT ')).toBe('marco@example.it');
    expect(emailLooksOk('marco@example.it')).toBe(true);
    expect(emailLooksOk('marco@')).toBe(false);
  });
});

describe('errori di Supabase', () => {
  it('nessun errore', () => expect(classifyAuthError(null, 'otp')).toBe('ok'));
  it('codice scaduto o sbagliato', () => {
    expect(classifyAuthError({ code: 'otp_expired', status: 403, message: 'Token has expired or is invalid' }, 'otp')).toBe('invalid_code');
  });
  it('credenziali errate al login', () => {
    expect(classifyAuthError({ code: 'invalid_credentials', status: 400 }, 'login')).toBe('credentials');
  });
  it('password uguale o debole', () => {
    expect(classifyAuthError({ code: 'same_password', status: 422 }, 'update')).toBe('same');
    expect(classifyAuthError({ status: 422, message: 'New password should be different from the old password.' }, 'update')).toBe('same');
    expect(classifyAuthError({ code: 'weak_password', status: 422 }, 'update')).toBe('weak');
  });
  it('troppe richieste', () => {
    expect(classifyAuthError({ code: 'over_email_send_rate_limit', status: 429 }, 'recover')).toBe('rate');
    expect(classifyAuthError({ status: 429, message: 'For security purposes, you can only request this after 42 seconds.' }, 'recover')).toBe('rate');
  });
  it('rete e sessione', () => {
    expect(classifyAuthError({ name: 'AuthRetryableFetchError', status: 0 }, 'otp')).toBe('network');
    expect(classifyAuthError({ code: 'x' }, 'update', false)).toBe('network');
    expect(classifyAuthError({ code: 'session_not_found', status: 403 }, 'update')).toBe('session');
    expect(classifyAuthError({ code: 'reauthentication_needed', status: 400 }, 'update')).toBe('session');
  });
  it('un 400 durante il recupero non diventa "credenziali"', () => {
    expect(classifyAuthError({ status: 400, code: 'validation_failed' }, 'recover')).toBe('generic');
  });
});
