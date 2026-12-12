import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { groupBySection } from '../src/lib/marketModeSections';
import { defaultMarketState } from '../src/lib/marketArea';
import { hidesTabBar } from '../src/lib/mobileNav';
import { sortGroceryItems } from '../src/lib/plannerEngine';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('Market Mode groups items by section in shopping order', () => {
  const items = sortGroceryItems([
    { name: 'Tomatoes', category: 'Vegetables' },
    { name: 'Rice', category: 'Grains & Staples' },
    { name: 'Chicken', category: 'Proteins' },
    { name: 'Garri', category: 'Grains & Staples' },
  ]);
  const groups = groupBySection(items);
  assert.deepEqual(groups.map((g) => g.section), ['Grains & Staples', 'Proteins', 'Vegetables']);
  assert.deepEqual(groups[0].items.map((i) => i.name), ['Garri', 'Rice']);
  assert.equal(groups[0].key, 'grains-staples');
});

test('Markets page opens on the user state, then the preferred market state', () => {
  const markets = [
    { id: 'mile12', state: 'Lagos' },
    { id: 'wuse', state: 'FCT' },
  ];
  assert.equal(defaultMarketState({ locationState: 'FCT' }, markets), 'FCT');
  assert.equal(defaultMarketState({ locationState: 'Kano', preferredMarketId: 'mile12' }, markets), 'Lagos');
  assert.equal(defaultMarketState({ locationState: 'Kano' }, markets), 'All');
  assert.equal(defaultMarketState(null, markets), 'All');
});

test('Market Mode hides the bottom tab bar', () => {
  assert.equal(hidesTabBar('/market-mode'), true);
  assert.equal(hidesTabBar('/market-mode/'), true);
  assert.equal(hidesTabBar('/grocery-list'), false);
  assert.match(read('src/components/AppShell.tsx'), /\{!focusMode && \(\s*<nav\s+aria-label="Mobile quick navigation"/);
});

test('Market Mode summary is sticky and its text is at least 14px', () => {
  const page = read('src/pages/MarketModePage.tsx');
  assert.match(page, /sticky top-\[calc\(68px/);
  assert.doesNotMatch(page, /text-xs|text-\[1[01]px\]/);
});
