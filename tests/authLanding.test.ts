import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { passwordChecks, validatePassword } from '../src/lib/authHelpers';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('password checklist matches the password rule', () => {
  const met = (pw: string) => passwordChecks(pw).filter((c) => c.met).map((c) => c.id);
  assert.deepEqual(met(''), []);
  assert.deepEqual(met('abcdefgh'), ['length', 'letter']);
  assert.deepEqual(met('abc12345'), ['length', 'letter', 'number']);
  for (const pw of ['', 'short1', 'abcdefgh', '12345678', 'abc12345']) {
    const allMet = passwordChecks(pw).every((c) => c.met);
    assert.equal(allMet, validatePassword(pw) === null, pw);
  }
});

test('sign-in, sign-up and reset use the shared password field', () => {
  const auth = read('src/pages/AuthPages.tsx');
  assert.match(auth, /id="login-password"[\s\S]*?autoComplete="current-password"/);
  assert.match(auth, /id="reg-password"[\s\S]*?autoComplete="new-password"[\s\S]*?showChecklist/);
  assert.match(auth, /autoComplete="email"/);
  const reset = read('src/pages/ResetPasswordPage.tsx');
  assert.match(reset, /<PasswordField[\s\S]*?showChecklist/);
  const field = read('src/components/PasswordField.tsx');
  assert.match(field, /Show password/);
  assert.match(field, /w-11 h-11/);
});

test('landing page uses one plain headline and says it is free', () => {
  const page = read('src/pages/WelcomePage.tsx');
  assert.match(page, /Plan a week of Nigerian meals within your budget/);
  assert.equal(page.match(/\{LANDING_HEADLINE\}/g)?.length, 2);
  assert.match(page, /Free to use/);
  assert.match(page, /family of five/i);
  assert.doesNotMatch(page, /Atelier|Glossy|₦-First|Color Studio/);
});

test('public pages show no splash while the session check runs', () => {
  const app = read('src/App.tsx');
  const block = app.slice(app.indexOf('const PublicOnlyRoute'), app.indexOf('const ProtectedRoute'));
  assert.doesNotMatch(block, /!authReady/);
  assert.match(block, /fallback=\{<PublicPageLoader \/>\}/);
});

test('home links to the grocery list and Chowie has a short placeholder', () => {
  assert.match(read('src/pages/HomePage.tsx'), /<span>Grocery list<\/span>/);
  assert.doesNotMatch(read('src/pages/HomePage.tsx'), /Open ledger/);
  assert.match(read('src/components/ChowieComposer.tsx'), /placeholder="Ask Chowie\.\.\."/);
});
