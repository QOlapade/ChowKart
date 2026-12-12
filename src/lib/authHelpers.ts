/**
 * Pure authentication UX helpers shared by AuthContext and AuthPages.
 */

import { DEFAULT_MOBILE_API_ORIGIN, isNativeMobileShell } from './apiBase';

/**
 * Email confirmation and password-reset links. On a phone the WebView origin
 * is https://localhost, so those links use the live site instead.
 */
export function authRedirectOrigin(opts?: { isNative?: boolean; origin?: string }): string {
  const native = opts?.isNative ?? isNativeMobileShell();
  if (native) return DEFAULT_MOBILE_API_ORIGIN;
  const origin = (opts?.origin ?? (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/+$/, '');
  return origin || DEFAULT_MOBILE_API_ORIGIN;
}

export function isEmailNotConfirmedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /email not confirmed|confirm your email/i.test(msg);
}

export function formatAuthError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  const msg = raw.trim();
  if (!msg) return fallback;
  if (/invalid login credentials/i.test(msg)) {
    return 'Incorrect email or password. Double-check your details or use "Forgot password?" below.';
  }
  if (isEmailNotConfirmedError(msg)) {
    return 'Please confirm your email address before signing in. Check your inbox (and Spam folder) or click "Resend confirmation email" below.';
  }
  if (/unsupported provider|provider is not enabled/i.test(msg)) {
    return 'Google sign-in is not enabled on this ChowKart server yet. Please sign in with your email and password.';
  }
  if (/rate limit|too many requests|over_email_send_rate_limit/i.test(msg)) {
    return 'Too many verification emails were sent recently. Please wait a few minutes and try again.';
  }
  if (/user already registered|already been registered/i.test(msg)) {
    return 'An account with this email already exists. Try signing in or use "Forgot password?" on the sign-in page.';
  }
  if (/failed to fetch|networkerror|load failed/i.test(msg)) {
    return 'Could not reach ChowKart authentication servers. Check your internet connection and try again.';
  }
  return msg;
}

/**
 * Determines whether loginWithEmail / registerWithEmail still needs to set the
 * pre-load `profileLoading` guard after Supabase resolves.
 *
 * `@supabase/auth-js` awaits `onAuthStateChange('SIGNED_IN')` BEFORE resolving
 * `signInWithPassword` / `signUp`. If the listener has already moved the auth
 * guard scope to `incomingUid`, resetting `profile` to `null` and
 * `profileLoading` to `true` after `loadProfile` finishes would leave the app
 * permanently stuck on the loading screen.
 */
export function shouldMarkProfileLoadingAfterAuth(
  currentGuardScope: string | null,
  incomingUid: string | null | undefined
): boolean {
  if (!incomingUid) return false;
  return currentGuardScope !== incomingUid;
}

let cachedGoogleEnabled: boolean | null = null;
let inflightGoogleCheck: Promise<boolean> | null = null;

/**
 * Checks Supabase's public `/auth/v1/settings` once per session to see whether
 * Google OAuth is enabled on the connected project, so the UI never displays a
 * broken Google button that redirects to a raw HTTP 400 error page.
 */
export async function checkGoogleProviderEnabled(
  supabaseUrl?: string,
  anonKey?: string,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  const url = (supabaseUrl ?? (import.meta.env?.VITE_SUPABASE_URL as string | undefined) ?? '').trim().replace(/\/+$/, '');
  const key = (anonKey ?? (import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '').trim();
  if (!url || !key) return false;

  // Bypass cache when tests inject explicit parameters
  const useCache = supabaseUrl === undefined && anonKey === undefined && fetchImpl === fetch;
  if (useCache && cachedGoogleEnabled !== null) return cachedGoogleEnabled;
  if (useCache && inflightGoogleCheck) return inflightGoogleCheck;

  const run = (async () => {
    try {
      const res = await fetchImpl(`${url}/auth/v1/settings`, {
        headers: { apikey: key },
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { external?: { google?: boolean } };
      return Boolean(data?.external?.google);
    } catch {
      return false;
    }
  })();

  if (!useCache) return run;
  inflightGoogleCheck = run.finally(() => {
    inflightGoogleCheck = null;
  });
  cachedGoogleEnabled = await inflightGoogleCheck;
  return cachedGoogleEnabled;
}

export const PASSWORD_RULE_HINT = 'At least 8 characters, including letters and a number';

/** Client-side check that matches the intended Auth password policy (letters + digits, min 8). */
export function validatePassword(password: string): string | null {
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return `Please choose a password with ${PASSWORD_RULE_HINT.toLowerCase()}.`;
  }
  return null;
}

export interface PasswordCheck {
  id: 'length' | 'letter' | 'number';
  label: string;
  met: boolean;
}

/** Live checklist for the password rule, in the same order as PASSWORD_RULE_HINT. */
export function passwordChecks(password: string): PasswordCheck[] {
  return [
    { id: 'length', label: 'At least 8 characters', met: password.length >= 8 },
    { id: 'letter', label: 'A letter', met: /[A-Za-z]/.test(password) },
    { id: 'number', label: 'A number', met: /\d/.test(password) },
  ];
}
