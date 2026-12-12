// Run: npx tsx --test tests/cupUnit.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { convertQty, unitsFor } from '../src/lib/kitchenStock.ts';
import { CUPS_PER_DERICA, foodFromRow, withCupUnit } from '../src/lib/catalog.ts';
import { FOOD_CATALOG, NIGERIAN_UNIT_GUIDE } from '../src/data/nigerianCatalog.ts';

const RICE = 'Rice (Local / Long Grain)';

test('4 milk-tin cups make 1 derica of rice', () => {
  assert.equal(CUPS_PER_DERICA, 4);
  assert.equal(convertQty(RICE, 4, 'cups', 'derica'), 1);
  assert.equal(convertQty(RICE, 1, 'derica', 'cups'), 4);
  assert.equal(convertQty(RICE, 2, 'cups', 'derica'), 0.5);
});

test('core derica grains offer cups right after derica', () => {
  const dericaGrains = FOOD_CATALOG.filter(
    (f) => f.category === 'Grains & Staples' && f.defaultUnit === 'derica',
  );
  assert.ok(dericaGrains.length >= 3);
  for (const f of dericaGrains) {
    assert.ok(unitsFor(f.name).includes('cups'), f.name);
    assert.equal(f.unitMultipliers.cups, (f.unitMultipliers.derica ?? 1) / 4, f.name);
    const units = f.supportedUnits;
    assert.equal(units.indexOf('cups'), units.indexOf('derica') + 1, f.name);
  }
});

test('catalog foods loaded from the database get cups too', () => {
  const food = foodFromRow({
    id: 'x1', name: 'Ofada Rice', localAliases: [], category: 'Grains & Staples',
    defaultUnit: 'derica', supportedUnits: ['derica', 'mudu'], unitMultipliers: { mudu: 1.4 },
    allergenTags: [], dietaryExclusion: [], shelfLifeDays: 180,
  } as unknown as Parameters<typeof foodFromRow>[0]);
  assert.deepEqual(food.supportedUnits, ['derica', 'cups', 'mudu']);
  assert.equal(food.unitMultipliers.cups, 0.25);
});

test('foods with their own cup size, or not sold by derica, are left alone', () => {
  const egusi = FOOD_CATALOG.find((f) => f.supportedUnits.includes('cups') && f.defaultUnit === 'cups');
  if (egusi) assert.equal(withCupUnit(egusi), egusi);
  const yam = { ...FOOD_CATALOG[0], category: 'Grains & Staples' as const, supportedUnits: ['tuber'], unitMultipliers: { tuber: 1 }, defaultUnit: 'tuber' };
  assert.equal(withCupUnit(yam), yam);
  const veg = { ...FOOD_CATALOG[0], category: 'Vegetables' as const, supportedUnits: ['derica'], unitMultipliers: { derica: 1 }, defaultUnit: 'derica' };
  assert.equal(withCupUnit(veg as typeof FOOD_CATALOG[0]), veg);
});

test('the unit guide lists the milk-tin cup and no longer calls derica a milk tin', () => {
  const cup = NIGERIAN_UNIT_GUIDE.find((u) => u.unit.startsWith('Cup'));
  assert.ok(cup && /4 cups make 1 derica/.test(cup.approx));
  const derica = NIGERIAN_UNIT_GUIDE.find((u) => u.unit === 'Derica');
  assert.ok(derica && !/evaporated milk tin size/.test(derica.approx));
});
