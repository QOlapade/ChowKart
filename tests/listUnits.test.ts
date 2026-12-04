// Run: npm run test:listunits
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { formatUnit, qtyStep, roundPracticalQty } from '../src/lib/plannerEngine.ts';
import { LOGISTICS_ITEM_NAME } from '../src/lib/listFirst.ts';

test('containers are bought whole, never a quarter of a bottle or paint rubber', () => {
  for (const unit of ['bottle', 'paint rubber', 'Paint Rubber', 'carton', 'crates', 'bag', 'jar']) {
    assert.equal(roundPracticalQty(0.0267, unit), 1, unit);
    assert.equal(roundPracticalQty(1.1, unit), 2, unit);
    assert.equal(qtyStep(unit), 1, unit);
  }
});

test('heaps, bunches and cups are bought in halves at the least', () => {
  for (const unit of ['heap', 'bunch', 'cups', 'cup']) {
    assert.equal(roundPracticalQty(0.1, unit), 0.5, unit);
    assert.equal(roundPracticalQty(0.25, unit), 0.5, unit);
    assert.equal(roundPracticalQty(2.1, unit), 2.5, unit);
    assert.equal(qtyStep(unit), 0.5, unit);
  }
});

test('weighed and poured goods still go by quarters', () => {
  for (const unit of ['kg', 'litre']) {
    assert.equal(roundPracticalQty(0.1, unit), 0.25, unit);
    assert.equal(qtyStep(unit), 0.25, unit);
  }
});

test('a unit price reads per single unit', () => {
  assert.equal(formatUnit(1, 'pieces'), 'piece');
  assert.equal(formatUnit(1, 'cups'), 'cup');
  assert.equal(formatUnit(1, 'paint rubber'), 'paint rubber');
});

test('grocery price line uses the singular unit and the reserve offers only reserve', () => {
  const page = fs.readFileSync(new URL('../src/pages/GroceryListPage.tsx', import.meta.url), 'utf8');
  assert.match(page, /\/\{formatUnit\(1, item\.unit\)\}/);
  assert.ok(!/\/\{item\.unit\}/.test(page));
  const ctx = fs.readFileSync(new URL('../src/context/PlanContext.tsx', import.meta.url), 'utf8');
  assert.match(ctx, /itemName === LOGISTICS_ITEM_NAME\) return \['reserve'\]/);
  assert.ok(LOGISTICS_ITEM_NAME.length > 0);
});
