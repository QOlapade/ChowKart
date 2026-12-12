// Run: npx tsx --test tests/profileOrder.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { budgetRhythmNote } from '../src/lib/planningDays.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = fs.readFileSync(path.join(ROOT, 'src/pages/ProfileSettingsPage.tsx'), 'utf8');
const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;

test('Profile puts household, budget and diet first and the colors under Appearance', () => {
  const household = page.indexOf('Household, Location &amp; Kitchen Pantry');
  const appearance = page.indexOf('<span>Appearance</span>');
  assert.ok(household > 0 && appearance > 0);
  assert.ok(household < appearance, 'household comes before appearance');
  assert.ok(page.indexOf('Saved Plans History') < appearance, 'saved plans come before appearance');
  assert.doesNotMatch(page, /Glossy Experience Color Studio/);
});

test('the budget line names the saved rhythm and a daily figure', () => {
  assert.equal(budgetRhythmNote(70000, 7, undefined, naira), '₦70,000 for each 7-day plan, about ₦10,000 a day.');
  assert.equal(budgetRhythmNote(5000, 1, undefined, naira), '₦5,000 for each day.');
  assert.equal(budgetRhythmNote(null, 30, undefined, naira), 'Enter a budget for each 30-day plan.');
});

test('when the plan in use has another length, the line says which applies', () => {
  assert.equal(
    budgetRhythmNote(90000, 30, 7, naira),
    '₦90,000 for each 30-day plan, about ₦3,000 a day. Your current plan covers 7 days. This default applies to your next plan.'
  );
  assert.equal(budgetRhythmNote(90000, 7, 7, naira), '₦90,000 for each 7-day plan, about ₦12,857 a day.');
});

test('Profile binds the line to the saved rhythm and the active plan', () => {
  assert.match(page, /budgetRhythmNote\(budget\.value, durationDays, activePlan\?\.durationDays, formatNaira\)/);
  assert.doesNotMatch(page, /across \$\{formatDayCount\(durationDays\)\}/);
});
