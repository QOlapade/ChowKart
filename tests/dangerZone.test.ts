// Run: npx tsx --test tests/dangerZone.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const page = fs.readFileSync(path.join(ROOT, 'src/pages/ProfileSettingsPage.tsx'), 'utf8');

test('Delete account lives in its own Danger zone card, after Sign out and away from it', () => {
  const signOut = page.indexOf('<span>Sign out</span>');
  const zone = page.indexOf('id="danger-zone-heading"');
  const del = page.indexOf('setShowDeleteConfirm(true)');
  assert.ok(signOut > 0 && zone > 0 && del > 0);
  assert.ok(zone > signOut, 'the danger zone comes after the account section');
  assert.ok(del > zone, 'the delete button is inside the danger zone');
  const accountSection = page.slice(page.indexOf('Privacy, Data &amp; Account'), zone);
  assert.doesNotMatch(accountSection, /Trash2|deleteAccount|setShowDeleteConfirm/, 'no delete control beside Sign out');
});

test('deleting still needs DELETE typed in', () => {
  assert.match(page, /deleteTyped\.trim\(\)\.toUpperCase\(\) !== 'DELETE'/);
  assert.match(page, /disabled=\{deleting \|\| deleteTyped\.trim\(\)\.toUpperCase\(\) !== 'DELETE'\}/);
});
