// Run: npm run test:swaps
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cheaperSwaps } from '../src/lib/nutrition.ts';
import { lookupItemPrice } from '../src/lib/plannerEngine.ts';

const MKT = 'mkt_mile12_lagos';

function line(name: string, quantity: number, unit: string, priceFactor = 1) {
  const p = lookupItemPrice(name, MKT, unit);
  return {
    name,
    quantity,
    unit,
    lineTotalMin: Math.round(quantity * p.unitPriceMin * priceFactor),
    lineTotalMax: Math.round(quantity * p.unitPriceMax * priceFactor),
    isPurchased: false,
  };
}

const swaps = (items: ReturnType<typeof line>[]) => cheaperSwaps(items, MKT, 'none', [], []);

test('fruit is never swapped for a vegetable (oranges did become 9¾ heaps of okro)', () => {
  assert.deepEqual(swaps([line('Sweet Oranges', 9.75, 'heap')]), []);
  assert.deepEqual(swaps([line('Sweet Oranges / Watermelon Slice', 9.75, 'heap')]), []);
});

test('cooking bases are never swapped (tomatoes, pepper mix) and plantain stays an energy food', () => {
  assert.deepEqual(swaps([line('Fresh Tomatoes', 1.8, 'paint rubber')]), []);
  assert.deepEqual(swaps([line('Tatashe & Rodo (Pepper Mix)', 2, 'heap')]), []);
  assert.deepEqual(swaps([line('Ripe Plantain', 2, 'bunch')]), []);
});

test('a side vegetable can still swap for a cheaper side vegetable, in a buyable quantity', () => {
  const [s] = swaps([line('Ugu (Fluted Pumpkin Leaves)', 6, 'bunch', 5)]);
  assert.equal(s.toItem, 'Fresh Okro');
  assert.equal(s.group, 'vegFruit');
  assert.match(s.why, /vegetable portions/);
  assert.equal(s.quantity % 0.5, 0, `${s.quantity} heap is a whole or half heap`);
});

test('protein still swaps for a cheaper protein', () => {
  const [s] = swaps([line('Chicken (Frozen Cuts)', 1, 'kg')]);
  assert.equal(s.toItem, 'Eggs (Fresh Poultry)');
  assert.equal(s.group, 'protein');
  assert.match(s.why, /protein portions/);
});
