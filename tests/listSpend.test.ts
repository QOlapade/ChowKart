import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { listSpend } from '../src/lib/listSpend.ts';
import type { GroceryItem } from '../src/types/chowkart';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const line = (id: string, min: number, max: number, isPurchased = false, actualPaid: number | null = null): GroceryItem => ({
  id, planId: 'p', userId: 'u', name: id, category: 'Proteins', quantity: 1, unit: 'pieces',
  unitPriceMin: min, unitPriceMax: max, lineTotalMin: min, lineTotalMax: max,
  priceSource: 'Sample Price', priceUpdatedAt: '2026-12-01', isPurchased, actualPaid,
  linkedMealIds: [], isCustom: false,
});

test('ticking a line moves spent and cash left at once', () => {
  const before = listSpend([line('a', 1000, 2000), line('b', 3000, 4000)], 10000);
  assert.equal(before.spent, 0);
  assert.equal(before.cashLeft, 10000);
  assert.equal(before.toBuyMax, 6000);

  const after = listSpend([line('a', 1000, 2000, true, 1800), line('b', 3000, 4000)], 10000);
  assert.equal(after.spent, 1800, 'the price typed when ticking counts');
  assert.equal(after.cashLeft, 8200);
  assert.equal(after.toBuyMin, 3000);
  assert.equal(after.toBuyMax, 4000);
  assert.equal(after.overBy, 0);
});

test('a ticked line with no price typed counts the middle of its range', () => {
  const s = listSpend([line('a', 1000, 2000, true)], 10000);
  assert.equal(s.spent, 1500);
});

test('says how far over the budget the rest could go', () => {
  const s = listSpend([line('a', 5000, 6000, true, 6000), line('b', 4000, 7000)], 10000);
  assert.equal(s.overBy, 3000);
  assert.equal(s.spentPct + s.toBuyPct <= 100, true, 'the bar never overflows');
});

test('the grocery list shows the live spend bar', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/pages/GroceryListPage.tsx'), 'utf8');
  assert.ok(src.includes('listSpend(groceryItems, activePlan.totalBudget)'));
  assert.ok(src.includes('Cash left'));
});
