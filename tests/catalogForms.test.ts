import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MAX_SUPPORTED_UNITS,
  buildFoodDietaryExclusion,
  buildFoodUnits,
  isVisibleInAdminCatalogTab,
  parseDecimalQty,
  parseDislikeTags,
  sanitizeCatalogNotes,
  sanitizeDecimalInput,
} from '../src/lib/catalogFormHelpers';

test('decimal ingredient quantity entry preserves intermediate typing states (0, 0., ., 1., 1.0, 0.25, 1.05)', () => {
  // Typing "0.25" step-by-step
  assert.equal(sanitizeDecimalInput('0'), '0');
  assert.equal(parseDecimalQty('0'), 0);
  assert.equal(sanitizeDecimalInput('0.'), '0.');
  assert.equal(parseDecimalQty('0.'), 0);
  assert.equal(sanitizeDecimalInput('0.2'), '0.2');
  assert.equal(parseDecimalQty('0.2'), 0.2);
  assert.equal(sanitizeDecimalInput('0.25'), '0.25');
  assert.equal(parseDecimalQty('0.25'), 0.25);

  // Typing ".5" step-by-step
  assert.equal(sanitizeDecimalInput('.'), '.');
  assert.equal(parseDecimalQty('.'), 0);
  assert.equal(sanitizeDecimalInput('.5'), '.5');
  assert.equal(parseDecimalQty('.5'), 0.5);

  // Typing "1.05" step-by-step (previously "1." and "1.0" stripped the decimal point)
  assert.equal(sanitizeDecimalInput('1.'), '1.');
  assert.equal(parseDecimalQty('1.'), 1);
  assert.equal(sanitizeDecimalInput('1.0'), '1.0');
  assert.equal(parseDecimalQty('1.0'), 1);
  assert.equal(sanitizeDecimalInput('1.05'), '1.05');
  assert.equal(parseDecimalQty('1.05'), 1.05);

  // Collapsing multiple dots and stripping invalid characters
  assert.equal(sanitizeDecimalInput('1.2.3'), '1.23');
  assert.equal(sanitizeDecimalInput('abc2.5kg'), '2.5');
  assert.equal(parseDecimalQty(''), 0);
});

test('buildFoodUnits preserves supportedUnits and unitMultipliers when editing existing foods', () => {
  const initial = {
    defaultUnit: 'derica',
    supportedUnits: ['derica', 'mudu', 'cups', 'paint rubber'],
    unitMultipliers: { derica: 1, mudu: 1.4, cups: 0.25, 'paint rubber': 4.5 },
  };

  // Editing without changing defaultUnit preserves everything verbatim
  const sameUnit = buildFoodUnits('derica', initial);
  assert.equal(sameUnit.defaultUnit, 'derica');
  assert.deepEqual(sameUnit.supportedUnits, ['derica', 'mudu', 'cups', 'paint rubber']);
  assert.deepEqual(sameUnit.unitMultipliers, { derica: 1, mudu: 1.4, cups: 0.25, 'paint rubber': 4.5 });

  // Switching defaultUnit to another known unit preserves all units and re-normalizes multipliers
  const switchedKnown = buildFoodUnits('mudu', initial);
  assert.equal(switchedKnown.defaultUnit, 'mudu');
  assert.deepEqual(switchedKnown.supportedUnits, ['derica', 'mudu', 'cups', 'paint rubber']);
  assert.equal(switchedKnown.unitMultipliers.mudu, 1);
  assert.equal(switchedKnown.unitMultipliers.derica, Math.round((1 / 1.4) * 10000) / 10000);
  assert.equal(switchedKnown.unitMultipliers.cups, Math.round((0.25 / 1.4) * 10000) / 10000);

  // Switching defaultUnit to a brand-new unit prepends it without wiping existing units/multipliers
  const switchedNew = buildFoodUnits('kg', initial);
  assert.equal(switchedNew.defaultUnit, 'kg');
  assert.deepEqual(switchedNew.supportedUnits, ['kg', 'derica', 'mudu', 'cups', 'paint rubber']);
  assert.equal(switchedNew.unitMultipliers.kg, 1);
  assert.equal(switchedNew.unitMultipliers.mudu, 1.4);
  assert.equal(switchedNew.unitMultipliers['paint rubber'], 4.5);

  // Brand-new food falls back cleanly
  const fresh = buildFoodUnits('wrap', null);
  assert.deepEqual(fresh, { defaultUnit: 'wrap', supportedUnits: ['wrap'], unitMultipliers: { wrap: 1 } });

  // Enforces DB cardinality(supported_units) <= 12 cap
  const twelve = Array.from({ length: 12 }, (_, i) => `u${i}`);
  const capped = buildFoodUnits('new_unit', {
    defaultUnit: 'u0',
    supportedUnits: twelve,
    unitMultipliers: { u0: 1 },
  });
  assert.equal(capped.supportedUnits.length, MAX_SUPPORTED_UNITS);
  assert.equal(capped.supportedUnits[0], 'new_unit');
});

test('buildFoodDietaryExclusion, parseDislikeTags, and sanitizeCatalogNotes prevent silent edit wipes', () => {
  assert.deepEqual(
    buildFoodDietaryExclusion(['vegetarian', 'vegan', 'pescatarian'], ['vegetarian', 'vegan', 'pescatarian', 'halal']),
    ['vegetarian', 'vegan', 'pescatarian', 'halal']
  );
  assert.deepEqual(buildFoodDietaryExclusion([], []), []);

  assert.deepEqual(parseDislikeTags(' Fish, palm oil, okro, fish , '), ['fish', 'palm oil', 'okro']);
  assert.deepEqual(parseDislikeTags('   '), []);

  assert.equal(sanitizeCatalogNotes('  Best served hot with stew.  '), 'Best served hot with stew.');
  assert.equal(sanitizeCatalogNotes('   '), null);
  assert.equal(sanitizeCatalogNotes('a'.repeat(600))?.length, 500);
});

test('isVisibleInAdminCatalogTab shows published items, ChowKart rows, and admin private drafts without leaking other users private drafts', () => {
  const adminUid = 'admin-1';
  assert.equal(isVisibleInAdminCatalogTab({ status: 'approved', ownerId: 'user-2' }, adminUid), true);
  assert.equal(isVisibleInAdminCatalogTab({ status: 'private', ownerId: null }, adminUid), true);
  assert.equal(isVisibleInAdminCatalogTab({ status: 'private', ownerId: adminUid }, adminUid), true);
  assert.equal(isVisibleInAdminCatalogTab({ status: 'private', ownerId: 'user-2' }, adminUid), false);
  assert.equal(isVisibleInAdminCatalogTab({ status: 'submitted', ownerId: 'user-2' }, adminUid), false);
});

test('CatalogForms.tsx regression guard: no hardcoded unit/tag/note wipes or broken Number(value) decimal input', () => {
  const src = fs.readFileSync(path.resolve('src/components/CatalogForms.tsx'), 'utf8');
  assert.doesNotMatch(src, /dislikeTags:\s*\[\]/);
  assert.doesNotMatch(src, /notes:\s*null/);
  assert.doesNotMatch(src, /supportedUnits:\s*\[unit\.trim\(\)/);
  assert.doesNotMatch(src, /value=\{r\.baseQty \? String\(r\.baseQty\) : ''\}/);
  assert.match(src, /value=\{r\.qtyText\}/);
  assert.match(src, /sanitizeDecimalInput/);
  assert.match(src, /buildFoodUnits/);
});
