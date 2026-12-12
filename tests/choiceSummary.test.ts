// Run: npx tsx --test tests/choiceSummary.test.ts
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { COMMON_ALLERGIES, COMMON_DISLIKES } from '../src/data/nigerianCatalog.ts';
import { choiceLabel, summarizeChoices } from '../src/lib/choiceSummary.ts';

test('a summary names what was picked, using the picker labels', () => {
  assert.equal(summarizeChoices(['eggs', 'fish'], COMMON_ALLERGIES), 'Eggs and Fish');
  assert.equal(summarizeChoices(['okro'], COMMON_DISLIKES), 'Okro (Draw Soup)');
  assert.equal(summarizeChoices(['eggs', 'fish', 'soy'], COMMON_ALLERGIES), 'Eggs, Fish and Soy');
});

test('a long list is cut with a count, and nothing picked says so', () => {
  assert.equal(summarizeChoices(['eggs', 'fish', 'soy', 'dairy', 'nuts'], COMMON_ALLERGIES), 'Eggs, Fish, Soy and 2 more');
  assert.equal(summarizeChoices([], COMMON_ALLERGIES), 'None');
  assert.equal(summarizeChoices([], [], { empty: 'Nothing ticked' }), 'Nothing ticked');
});

test('typed items and pantry names read plainly', () => {
  assert.equal(choiceLabel('sesame', COMMON_ALLERGIES), 'Sesame');
  assert.equal(choiceLabel('Semovita / Wheat Flour (1kg)'), 'Semovita / Wheat Flour');
  assert.equal(summarizeChoices(['fish', 'fish'], COMMON_DISLIKES), 'Fish');
});

test('the planner shows allergies, dislikes and pantry as summaries, not open chip grids', () => {
  const src = fs.readFileSync('src/pages/PlannerPage.tsx', 'utf8');
  for (const p of ['<AllergyPicker', '<DislikePicker']) {
    const i = src.indexOf(p);
    assert.ok(i > 0, p);
    assert.ok(src.lastIndexOf('<ChoiceSummary', i) > src.lastIndexOf('</ChoiceSummary>', i), `${p} sits inside a ChoiceSummary`);
  }
  assert.match(src, /Staples you always have are kept in/);
});

test('selected allergy and dislike chips show a check, not colour alone', () => {
  for (const f of ['src/components/AllergyPicker.tsx', 'src/components/DislikePicker.tsx']) {
    const src = fs.readFileSync(f, 'utf8');
    assert.match(src, /value\.includes\([ad]\.id\) && <Check/, f);
  }
});
