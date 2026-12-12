import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MOBILE_TABS, MORE_ITEMS, isMoreActive } from '../src/lib/mobileNav.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

test('phone bar has five everyday tabs and puts Stock and Markets under More', () => {
  assert.deepEqual(
    MOBILE_TABS.map((t) => t.label),
    ['Home', 'Plan', 'Meals', 'List', 'Chowie'],
  );
  assert.deepEqual(
    MORE_ITEMS.map((t) => t.to),
    ['/kitchen-stock', '/markets'],
  );
});

test('More shows as active on Stock and Markets pages only', () => {
  assert.equal(isMoreActive('/kitchen-stock'), true);
  assert.equal(isMoreActive('/markets/'), true);
  assert.equal(isMoreActive('/Markets/lagos'), true);
  assert.equal(isMoreActive('/meals'), false);
  assert.equal(isMoreActive('/marketsx'), false);
});

test('bottom bar uses six readable columns, not seven tiny ones', () => {
  const shell = read('src/components/AppShell.tsx');
  assert.match(shell, /grid grid-cols-6/);
  assert.doesNotMatch(shell, /grid grid-cols-7/);
  assert.doesNotMatch(shell, /text-\[10px\]/);
  // Desktop nav and the menu drawer still list every page.
  assert.match(shell, /\{ to: '\/kitchen-stock', label: 'Stock'/);
  assert.match(shell, /\{ to: '\/markets', label: 'Markets'/);
});

test('planner columns cannot grow wider than a phone screen', () => {
  const planner = read('src/pages/PlannerPage.tsx');
  assert.match(planner, /className="grid grid-cols-1 lg:grid-cols-12/);
  assert.match(planner, /lg:col-span-7 min-w-0/);
  assert.match(planner, /lg:col-span-5 min-w-0/);
  assert.doesNotMatch(planner, /className="grid sm:grid-cols-2/);
});

test('Chowie past chats fold away on phones and Meals opens on the title', () => {
  const chowie = read('src/pages/ChowiePage.tsx');
  assert.match(chowie, /historyOpen \? 'block' : 'hidden'\} lg:block/);
  const meals = read('src/pages/MealsPage.tsx');
  const title = meals.indexOf('Culinary Timetable</h1>');
  const longNote = meals.indexOf('Every swap updates your grocery ledger');
  assert.ok(title > 0 && longNote > title, 'title comes before the long note');
  assert.match(meals, /How swaps and regenerating work<\/summary>/);
});
