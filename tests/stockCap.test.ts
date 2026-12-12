// Run: npm run test:stockcap
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { clampStockQuantity, figureError, FIGURE_LIMITS } from '../src/lib/figureInput.ts';

const read = (p: string) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

test('the stock amount field rejects 5000 but takes a household amount', () => {
  assert.equal(FIGURE_LIMITS.stockQuantity.max, 100);
  assert.equal(figureError('5000', FIGURE_LIMITS.stockQuantity, 'Amount'), 'Amount must be at most 100');
  assert.equal(figureError('100', FIGURE_LIMITS.stockQuantity, 'Amount'), null);
  assert.equal(figureError('2.5', FIGURE_LIMITS.stockQuantity, 'Amount'), null);
});

test('clampStockQuantity keeps amounts between 0 and the ceiling', () => {
  assert.equal(clampStockQuantity(5000), 100);
  assert.equal(clampStockQuantity(4999.5), 100);
  assert.equal(clampStockQuantity(100.5), 100);
  assert.equal(clampStockQuantity(-3), 0);
  assert.equal(clampStockQuantity(2.456), 2.46);
});

test('the +/- buttons, add and update all go through the clamp', () => {
  const page = read('../src/pages/KitchenStockPage.tsx');
  assert.match(page, /onAdjust=\{adjustQuantity\}/);
  assert.match(page, /disabled=\{batch\.quantity >= FIGURE_LIMITS\.stockQuantity\.max\}/);
  const ctx = read('../src/context/StockContext.tsx');
  assert.match(ctx, /quantity: clampStockQuantity\(input\.quantity\)/);
  assert.match(ctx, /patch\.quantity !== undefined/);
  assert.match(ctx, /clampStockQuantity\(current\.quantity \+ delta\)/);
});
