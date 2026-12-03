// Run: npm run test:account
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createAccountGuard,
  isOwnedByScope,
  resolveAccountScope,
} from '../src/lib/accountScope.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('resolveAccountScope cleanly separates signed-in users, guest mode, and signed-out state', () => {
  assert.equal(resolveAccountScope({ uid: 'user-a' }, false), 'user-a');
  assert.equal(resolveAccountScope({ uid: 'user-a' }, true), 'guest');
  assert.equal(resolveAccountScope(null, true), 'guest');
  assert.equal(resolveAccountScope(null, false), null);
});

test('isOwnedByScope rejects rows from another account or when logged out', () => {
  assert.equal(isOwnedByScope('user-a', 'user-a'), true);
  assert.equal(isOwnedByScope('user-a', 'user-b'), false);
  assert.equal(isOwnedByScope('user-a', 'guest'), false);
  assert.equal(isOwnedByScope('guest', 'guest'), true);
  assert.equal(isOwnedByScope('user-a', null), false);
  assert.equal(isOwnedByScope(undefined, 'user-a'), false);
});

test('stale background fetch from Account A is ignored after switching to Account B', async () => {
  const guard = createAccountGuard('user-a');
  let displayedProfile: string | null = null;

  const ticketA = guard.beginLoad('user-a');
  const slowFetchA = new Promise<void>((resolve) => {
    setTimeout(() => {
      if (guard.isLatestLoad(ticketA)) {
        displayedProfile = 'Profile A';
      }
      resolve();
    }, 25);
  });

  // User switches to Account B before Account A's fetch finishes.
  guard.setScope('user-b');
  displayedProfile = null;
  const ticketB = guard.beginLoad('user-b');
  const fastFetchB = Promise.resolve().then(() => {
    if (guard.isLatestLoad(ticketB)) {
      displayedProfile = 'Profile B';
    }
  });

  await Promise.all([slowFetchA, fastFetchB]);
  assert.equal(displayedProfile, 'Profile B');
});

test('stale fetch from Account A is still rejected even if user switches A -> B -> A', () => {
  const guard = createAccountGuard('user-a');
  const oldTicketA = guard.beginLoad('user-a');

  guard.setScope('user-b');
  guard.setScope('user-a');
  const newTicketA = guard.beginLoad('user-a');

  assert.equal(guard.isLatestLoad(oldTicketA), false);
  assert.equal(guard.isLatestLoad(newTicketA), true);
});

test('newer load within the same account supersedes an older slower load', () => {
  const guard = createAccountGuard('user-a');
  const first = guard.beginLoad('user-a');
  const second = guard.beginLoad('user-a');

  assert.equal(guard.isLatestLoad(first), false);
  assert.equal(guard.isLatestLoad(second), true);
});

test('in-flight mutation ticket allows concurrent writes for same user but blocks rollback after account switch', () => {
  const guard = createAccountGuard('user-a');
  const mut1 = guard.captureAccount();
  const mut2 = guard.captureAccount();

  // Both mutations are valid while still on Account A.
  assert.equal(guard.isSameAccount(mut1), true);
  assert.equal(guard.isSameAccount(mut2), true);

  // Even a new load for the same user does not invalidate an in-flight mutation for that user.
  guard.beginLoad('user-a');
  assert.equal(guard.isSameAccount(mut1), true);

  // Switching to Account B or logging out immediately invalidates both Account A mutations.
  guard.setScope('user-b');
  assert.equal(guard.isSameAccount(mut1), false);
  assert.equal(guard.isSameAccount(mut2), false);

  guard.setScope(null);
  assert.equal(guard.isSameAccount(mut1), false);
});

test('beginLoad for a mismatched/superseded account immediately returns an invalid ticket', () => {
  const guard = createAccountGuard('user-b');
  const stale = guard.beginLoad('user-a');
  assert.equal(guard.isLatestLoad(stale), false);
});

test('AuthContext, PlanContext, StockContext and CatalogContext wire account-switch guards and user_id filters', () => {
  const auth = read('src/context/AuthContext.tsx');
  assert.match(auth, /createAccountGuard/);
  assert.match(auth, /cancelScheduledProfileLoad/);
  assert.match(auth, /authGuardRef\.current\.isLatestLoad\(ticket\)/);
  assert.match(auth, /authGuardRef\.current\.isSameAccount\(ticket\)/);

  const plan = read('src/context/PlanContext.tsx');
  assert.match(plan, /createAccountGuard/);
  assert.match(plan, /\.from\('plans'\)\s*\.select\('\*'\)\s*\.eq\('user_id', userId\)/);
  assert.match(plan, /\.from\('grocery_items'\)\s*\.select\('\*'\)\s*\.eq\('user_id', userId\)/);
  assert.match(plan, /planGuardRef\.current\.isLatestLoad\(ticket\)/);
  assert.match(plan, /childrenLoadedForRef\.current !== expectedKey/);

  const stock = read('src/context/StockContext.tsx');
  assert.match(stock, /createAccountGuard/);
  assert.match(stock, /\.from\('kitchen_stock'\)\s*\.select\('\*'\)\s*\.eq\('user_id', uid\)/);
  assert.match(stock, /stockGuardRef\.current\.isLatestLoad\(ticket\)/);
  assert.match(stock, /stockGuardRef\.current\.isSameAccount\(ticket\)/);
  assert.match(stock, /stockOwnerRef\.current !== 'guest'/);

  const catalog = read('src/context/CatalogContext.tsx');
  assert.match(catalog, /createAccountGuard/);
  assert.match(catalog, /catalogGuardRef\.current\.isLatestLoad\(ticket\)/);
  assert.match(catalog, /catalogGuardRef\.current\.isSameAccount\(ticket\)/);
});
