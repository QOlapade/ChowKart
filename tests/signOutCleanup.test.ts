// Run: npm run test:signout
// Regression for the audit blocker where Sign out left the session behind and a
// reload (or a second account's leftover token) signed the next person in.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearSignedInStorage, isSignOutKey } from '../src/lib/signOutCleanup.ts';

class MemoryStorage {
  private data = new Map<string, string>();
  get length() { return this.data.size; }
  key(i: number) { return Array.from(this.data.keys())[i] ?? null; }
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
  removeItem(k: string) { this.data.delete(k); }
  clear() { this.data.clear(); }
}

test('session and personal keys are cleared; theme and catalogue are kept', () => {
  const local = new MemoryStorage();
  const session = new MemoryStorage();
  (globalThis as Record<string, unknown>).localStorage = local;
  (globalThis as Record<string, unknown>).sessionStorage = session;

  local.setItem('sb-abcd-auth-token', '{"user":"tobi"}');
  local.setItem('sb-abcd-auth-token-code-verifier', 'x');
  local.setItem('chowkart_guest_profile', '{}');
  local.setItem('chowkart_guest_stock', '[]');
  local.setItem('chowkart_theme', 'emerald');
  local.setItem('chowkart_catalog_v1', '{}');
  local.setItem('unrelated', '1');
  session.setItem('chowkart_guest_mode', 'true');

  clearSignedInStorage();

  assert.equal(local.getItem('sb-abcd-auth-token'), null);
  assert.equal(local.getItem('sb-abcd-auth-token-code-verifier'), null);
  assert.equal(local.getItem('chowkart_guest_profile'), null);
  assert.equal(local.getItem('chowkart_guest_stock'), null);
  assert.equal(session.getItem('chowkart_guest_mode'), null);
  assert.equal(local.getItem('chowkart_theme'), 'emerald');
  assert.equal(local.getItem('chowkart_catalog_v1'), '{}');
  assert.equal(local.getItem('unrelated'), '1');
});

test('isSignOutKey', () => {
  assert.ok(isSignOutKey('sb-project-auth-token'));
  assert.ok(!isSignOutKey('chowkart_custom_color'));
});
