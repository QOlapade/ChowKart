import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SAMPLE_MARKETS } from '../src/data/nigerianCatalog.ts';
import { areaAfterMarketPick } from '../src/lib/marketArea.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tejuosho = SAMPLE_MARKETS.find((m) => /tejuosho/i.test(m.name));

test('picking a market moves the area to that market', () => {
  assert.ok(tejuosho, 'Tejuosho Market is listed');
  assert.equal(areaAfterMarketPick('Ikeja / Ojodu / Berger', false, tejuosho), tejuosho!.area);
});

test('an area the person typed stays when they pick a market', () => {
  assert.equal(areaAfterMarketPick('Surulere', true, tejuosho), 'Surulere');
});

test('a custom market leaves the area as it was', () => {
  assert.equal(areaAfterMarketPick('Ikeja / Ojodu / Berger', false, undefined), 'Ikeja / Ojodu / Berger');
});

test('the shared market picker uses the rule for every market pick', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/hooks/useMarketPicker.ts'), 'utf8');
  assert.ok(src.includes('areaAfterMarketPick(current, areaTyped, market)'));
  assert.ok(src.includes('setAreaTyped(true)'), 'typing an area marks it as the person’s own');
});
