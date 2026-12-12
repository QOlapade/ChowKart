// Run: npx tsx --test tests/helpBubble.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { showsHelpBubble } from '../src/lib/helpBubble.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('the help bubble stays off pages where it covers buttons', () => {
  for (const p of ['/chowie', '/grocery-list', '/grocery', '/market-mode', '/welcome', '/login', '/register', '/reset-password', '/onboarding', '/grocery-list/', '/Login']) {
    assert.equal(showsHelpBubble(p), false, p);
  }
  for (const p of ['/home', '/planner', '/meals', '/kitchen-stock', '/profile', '/']) {
    assert.equal(showsHelpBubble(p), true, p);
  }
});

test('help is still reachable: the header Help button shows on every screen size and opens the panel', () => {
  const shell = read('src/components/AppShell.tsx');
  const help = shell.slice(shell.indexOf("new Event('ck:open-help')"), shell.indexOf('aria-label="Help"') + 120);
  assert.doesNotMatch(help, /sm:hidden/);
  const widget = read('src/components/SupportWidget.tsx');
  assert.match(widget, /if \(!showLauncher && !open\) return null;/, 'the panel can open without the launcher');
  assert.match(widget, /\{showLauncher && \(/);
});
