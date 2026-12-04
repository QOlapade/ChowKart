import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  authRedirectOrigin,
  checkGoogleProviderEnabled,
  formatAuthError,
  isEmailNotConfirmedError,
  shouldMarkProfileLoadingAfterAuth,
  validatePassword,
} from '../src/lib/authHelpers.js';
import { resolveSupabasePublicConfig } from '../src/lib/supabase.js';

const ROOT = path.resolve(import.meta.dirname, '..');

test('shouldMarkProfileLoadingAfterAuth prevents post-login profileLoading deadlock when onAuthStateChange already ran', () => {
  // When onAuthStateChange has NOT moved the guard to user-1 yet -> true
  assert.equal(shouldMarkProfileLoadingAfterAuth(null, 'user-1'), true);
  assert.equal(shouldMarkProfileLoadingAfterAuth('guest', 'user-1'), true);
  assert.equal(shouldMarkProfileLoadingAfterAuth('user-old', 'user-1'), true);

  // When onAuthStateChange ALREADY moved the guard to user-1 -> false (must NOT clobber loaded profile!)
  assert.equal(shouldMarkProfileLoadingAfterAuth('user-1', 'user-1'), false);
  assert.equal(shouldMarkProfileLoadingAfterAuth(null, null), false);
});

test('formatAuthError translates common Supabase auth errors cleanly and flags unconfirmed emails', () => {
  assert.equal(isEmailNotConfirmedError(new Error('Email not confirmed')), true);
  assert.equal(isEmailNotConfirmedError(new Error('Invalid login credentials')), false);

  assert.match(formatAuthError(new Error('Invalid login credentials'), 'fallback'), /Incorrect email or password/);
  assert.match(formatAuthError(new Error('Email not confirmed'), 'fallback'), /Resend confirmation email/);
  assert.match(
    formatAuthError(new Error('Unsupported provider: provider is not enabled'), 'fallback'),
    /Google sign-in is not enabled/
  );
  assert.match(formatAuthError(new Error('Email rate limit exceeded'), 'fallback'), /Too many verification emails/);
});

test('checkGoogleProviderEnabled reads Supabase /auth/v1/settings and fails closed on errors', async () => {
  const disabled = await checkGoogleProviderEnabled('https://proj.supabase.co', 'anon-key', (async () =>
    new Response(JSON.stringify({ external: { email: true, google: false } }), { status: 200 })) as typeof fetch);
  assert.equal(disabled, false);

  const enabled = await checkGoogleProviderEnabled('https://proj.supabase.co', 'anon-key', (async () =>
    new Response(JSON.stringify({ external: { email: true, google: true } }), { status: 200 })) as typeof fetch);
  assert.equal(enabled, true);

  const errored = await checkGoogleProviderEnabled('https://proj.supabase.co', 'anon-key', (async () => {
    throw new Error('offline');
  }) as typeof fetch);
  assert.equal(errored, false);
});

test('native email and password-reset links use the live site, and production builds refuse a localhost Supabase fallback', () => {
  assert.equal(
    authRedirectOrigin({ isNative: true, origin: 'https://localhost' }),
    'https://chowkart-chi.vercel.app'
  );
  assert.equal(
    authRedirectOrigin({ isNative: false, origin: 'http://localhost:3000' }),
    'http://localhost:3000'
  );

  const ctxSrc = fs.readFileSync(path.join(ROOT, 'src/context/AuthContext.tsx'), 'utf8');
  assert.equal(ctxSrc.match(/authRedirectOrigin\(\)/g)?.length, 3);
  assert.match(ctxSrc, /redirectTo: `\$\{window\.location\.origin\}\/`/);

  const pagesSrc = fs.readFileSync(path.join(ROOT, 'src/pages/AuthPages.tsx'), 'utf8');
  assert.match(pagesSrc, /if \(isNativeMobileShell\(\)\) return;/);

  assert.throws(
    () => resolveSupabasePublicConfig('', '', true),
    /VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are required/
  );
  const devFallback = resolveSupabasePublicConfig(undefined, undefined, false);
  assert.equal(devFallback.configured, false);
  assert.equal(devFallback.url, 'http://localhost:54321');
  const prod = resolveSupabasePublicConfig('https://holondzbtkkuozbprzby.supabase.co', 'anon-key', true);
  assert.equal(prod.configured, true);
  assert.equal(prod.url, 'https://holondzbtkkuozbprzby.supabase.co');
});

test('App.tsx allows Guest Mode users to open /login and /register without bouncing them back', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /if \(user \|\| \(isGuest && !allowGuest\)\)/);
  assert.match(appSrc, /path="\/register"[\s\S]*?<PublicOnlyRoute allowGuest>/);
  assert.match(appSrc, /path="\/login"[\s\S]*?<PublicOnlyRoute allowGuest>/);
});

test('AuthContext.tsx guards post-auth loading state and exposes resendConfirmationForEmail', () => {
  const ctxSrc = fs.readFileSync(path.join(ROOT, 'src/context/AuthContext.tsx'), 'utf8');
  assert.match(ctxSrc, /shouldMarkProfileLoadingAfterAuth\(authGuardRef\.current\.currentScope\(\), data\.user\.id\)/);
  assert.match(ctxSrc, /resendConfirmationForEmail/);

  const pagesSrc = fs.readFileSync(path.join(ROOT, 'src/pages/AuthPages.tsx'), 'utf8');
  assert.match(pagesSrc, /Resend confirmation email/);
  assert.match(pagesSrc, /googleEnabled &&/);
});

test('Public /privacy and /terms routes exist for Google OAuth consent screen and are linked from /welcome', () => {
  const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
  assert.match(appSrc, /<Route path="\/privacy" element=\{<PrivacyPolicyPage \/>\} \/>/);
  assert.match(appSrc, /<Route path="\/terms" element=\{<TermsOfServicePage \/>\} \/>/);

  const welcomeSrc = fs.readFileSync(path.join(ROOT, 'src/pages/WelcomePage.tsx'), 'utf8');
  assert.match(welcomeSrc, /to="\/privacy"/);
  assert.match(welcomeSrc, /to="\/terms"/);

  const legalSrc = fs.readFileSync(path.join(ROOT, 'src/pages/LegalPages.tsx'), 'utf8');
  assert.match(legalSrc, /Nigeria Data Protection Act \(NDPA\) 2023/);
  assert.match(legalSrc, /Google Sign-In/);
  assert.match(legalSrc, /Terms of Service/);
});


test('validatePassword requires at least 8 characters including a letter and a digit', () => {
  assert.equal(validatePassword('short1'), 'Please choose a password with at least 8 characters, including letters and a number.');
  assert.equal(validatePassword('lettersonly'), 'Please choose a password with at least 8 characters, including letters and a number.');
  assert.equal(validatePassword('12345678'), 'Please choose a password with at least 8 characters, including letters and a number.');
  assert.equal(validatePassword('chowkart1'), null);
});
