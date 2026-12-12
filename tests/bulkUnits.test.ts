// Run: npx tsx --test tests/bulkUnits.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { starterCatalogRows } from '../src/data/nigerianStarterCatalog.ts';
import { applyCatalog, coreFoods, withBulkUnits } from '../src/lib/catalog.ts';
import { convertQty, unitsFor } from '../src/lib/kitchenStock.ts';
import { formatUnit } from '../src/lib/plannerEngine.ts';
import type { FoodCatalogItem } from '../src/types/chowkart.ts';

const { foods, recipes } = starterCatalogRows();
applyCatalog(
  foods.map((f) => ({ ...f, status: 'approved' as const })),
  recipes.map((r) => ({ ...r, status: 'approved' as const }))
);
const core = (name: RegExp) => {
  const f = coreFoods().find((x) => name.test(x.name));
  assert.ok(f, `found ${name}`);
  return f!;
};

test('rice and beans can be bought by the bag and half bag', () => {
  const rice = core(/rice/i);
  assert.ok(unitsFor(rice.name).includes('bag'));
  assert.ok(unitsFor(rice.name).includes('half bag'));
  // 1 kg of rice is 1.2 derica, so a 50 kg bag is 60 derica and a half bag 30.
  assert.equal(convertQty(rice.name, 1, 'bag', 'derica'), 60);
  assert.equal(convertQty(rice.name, 1, 'half bag', 'derica'), 30);
  assert.equal(convertQty(rice.name, 2, 'half bag', 'bag'), 2 * 30 / 60);
  assert.equal(convertQty(rice.name, 4, 'cups', 'derica'), 1, 'cups still work');
});

test('oil in 75cl bottles can be counted in litres and kegs', () => {
  const oil = core(/groundnut/i);
  assert.ok(unitsFor(oil.name).includes('keg'));
  assert.ok(Math.abs(convertQty(oil.name, 1, 'keg', 'bottle')! - 33.3333) < 1e-3);
  assert.ok(Math.abs(convertQty(oil.name, 3, 'bottle', 'litre')! - 2.25) < 1e-3);
});

test('eggs keep their crate of 30', () => {
  const eggs = core(/^eggs/i);
  assert.equal(convertQty(eggs.name, 1, 'crates', 'pieces'), 30);
});

test('bulk units are added only where a size is known, and never twice', () => {
  const tuber: FoodCatalogItem = {
    id: 'x', name: 'Yam', localAliases: [], category: 'Grains & Staples', defaultUnit: 'tuber',
    supportedUnits: ['tuber'], unitMultipliers: { tuber: 1 }, allergenTags: [], dietaryExclusion: [], shelfLifeDays: 30,
  };
  assert.deepEqual(withBulkUnits(tuber).supportedUnits, ['tuber'], 'no kg size, no bag');
  const rice = core(/rice/i);
  assert.equal(withBulkUnits(rice).supportedUnits.filter((u) => u === 'bag').length, 1);
});

test('bulk unit names read naturally', () => {
  assert.equal(formatUnit(2, 'bag'), 'bags');
  assert.equal(formatUnit(1, 'half bag'), 'half bag');
  assert.equal(formatUnit(2, 'half bag'), 'half bags');
  assert.equal(formatUnit(3, 'keg'), 'kegs');
});
