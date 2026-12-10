// Run: npx tsx --test tests/stockFollowsList.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('editing the quantity or unit of a bought grocery line re-saves its kitchen stock entry', () => {
  const plan = read('src/context/PlanContext.tsx');
  const start = plan.indexOf('const updateGroceryItem = useCallback');
  const end = plan.indexOf('const addCustomGroceryItem = useCallback');
  const block = plan.slice(start, end);
  assert.match(block, /updatedTarget\?\.isPurchased/);
  assert.match(block, /before\.quantity !== updatedTarget\.quantity \|\| before\.unit !== updatedTarget\.unit/);
  assert.match(block, /await addFromPurchase\(activePlan\.id, updatedTarget\)/);
});

test('re-saving a purchase keeps the dates of the first purchase', () => {
  const stock = read('src/context/StockContext.tsx');
  assert.match(stock, /purchasedOn: earlier\?\.purchasedOn \?\? today/);
  assert.match(stock, /expiresOn: earlier \? earlier\.expiresOn : defaultExpiry/);
});
