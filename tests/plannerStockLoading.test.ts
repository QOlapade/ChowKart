
// Run: npx tsx --test tests/plannerStockLoading.test.ts
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { CookFromStock } from '../src/components/CookFromStock.tsx';
import type { StockSuggestionResult } from '../src/lib/stockSuggestions.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const result = {
  suggestions: [{ mealId: 'm', mealName: 'Rice', coverageLabel: '0 of 3 in stock', message: 'Buy 3 items', withinBudget: true, noPurchaseNeeded: false, closestAffordableNote: null }],
  closestAffordable: null,
  balanceNote: null,
  emptyStock: true,
} as unknown as StockSuggestionResult;

const html = (stockLoading?: boolean) =>
  renderToStaticMarkup(createElement(MemoryRouter, null, createElement(CookFromStock, { result, budgetLabel: 'budget', stockLoading })));

test('the "kitchen stock is empty" note is hidden while stock is loading and shown once it has loaded', () => {
  assert.ok(!html(true).includes('kitchen stock is empty'), 'no empty note while loading');
  assert.ok(html(false).includes('kitchen stock is empty'), 'empty note after loading');
  assert.ok(html(undefined).includes('kitchen stock is empty'), 'default is not loading');
});

test('the Planner and the Stock page tell Cook from stock when stock is still loading', () => {
  assert.match(read('src/pages/PlannerPage.tsx'), /stockLoading=\{stockLoading\}/);
  assert.match(read('src/pages/KitchenStockPage.tsx'), /stockLoading=\{loading\}/);
});

test('saving a plan waits for the stock load that is already running', () => {
  const stockCtx = read('src/context/StockContext.tsx');
  assert.match(stockCtx, /loadRef\.current = Promise\.resolve\(\s*supabase/);
  assert.match(stockCtx, /stockRef\.current = rows;/);
  const planCtx = read('src/context/PlanContext.tsx');
  const start = planCtx.indexOf('const createAndActivatePlan = useCallback(');
  const body = planCtx.slice(start, planCtx.indexOf('generatePlan(', start));
  assert.ok(body.includes('await stockLoaded();'), 'createAndActivatePlan awaits the stock load before generating');
});
