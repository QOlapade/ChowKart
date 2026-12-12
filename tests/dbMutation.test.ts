import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { assertDbMutation } from '../src/lib/dbMutation.js';

const ROOT = path.resolve(import.meta.dirname, '..');

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function listTsFiles(dir: string): string[] {
  const full = path.join(ROOT, dir);
  const out: string[] = [];
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listTsFiles(rel));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      out.push(rel);
    }
  }
  return out;
}

/**
 * Extracts each statement starting at `supabase.from(` or `admin.from(` up to
 * its terminating semicolon so we can inspect chained `.update`/`.delete`/`.upsert`
 * calls for `.select(`.
 */
function extractFromStatements(source: string): string[] {
  const statements: string[] = [];
  const pattern = /\b(?:supabase|admin)\.from\(/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    const start = match.index;
    const end = source.indexOf(';', start);
    if (end !== -1) {
      statements.push(source.slice(start, end + 1));
    }
  }
  return statements;
}

test('assertDbMutation throws when Supabase returns an error even if data is present', () => {
  assert.throws(
    () =>
      assertDbMutation(
        { data: [{ id: '1' }], error: { message: 'permission denied', code: '42501' } },
        'update',
        'profiles',
        { exactRows: 1 }
      ),
    /permission denied/
  );
});

test('assertDbMutation throws when 0 rows match (silent PostgREST no-op)', () => {
  assert.throws(
    () => assertDbMutation({ data: [], error: null }, 'update', 'profiles', { exactRows: 1 }),
    /expected 1 matching record\(s\), found 0/
  );

  assert.throws(
    () => assertDbMutation({ data: [], error: null }, 'delete', 'kitchen_stock'),
    /no matching record was changed/
  );
});

test('assertDbMutation throws when data is null (missing .select() or unmatched single row)', () => {
  assert.throws(
    () => assertDbMutation({ data: null, error: null }, 'update', 'grocery_items', { exactRows: 1 }),
    /expected 1 matching record\(s\), found 0/
  );
});

test('assertDbMutation returns affected rows when exactRows matches', () => {
  const rows = assertDbMutation(
    { data: [{ id: 'item-1' }], error: null },
    'update',
    'grocery_items',
    { exactRows: 1 }
  );
  assert.deepEqual(rows, [{ id: 'item-1' }]);

  const singleRow = assertDbMutation(
    { data: { id: 'item-2' }, error: null },
    'update',
    'catalog_foods',
    { exactRows: 1 }
  );
  assert.deepEqual(singleRow, [{ id: 'item-2' }]);
});

test('assertDbMutation throws on partial batch match when exactRows > matched count', () => {
  assert.throws(
    () =>
      assertDbMutation(
        { data: [{ id: 'a' }], error: null },
        'delete',
        'meals',
        { exactRows: 2 }
      ),
    /expected 2 matching record\(s\), found 1/
  );

  const ok = assertDbMutation(
    { data: [{ id: 'a' }, { id: 'b' }], error: null },
    'delete',
    'meals',
    { exactRows: 2 }
  );
  assert.equal(ok.length, 2);
});

test('assertDbMutation enforces minRows when exactRows is not specified', () => {
  assert.throws(
    () => assertDbMutation({ data: [{ id: 'a' }], error: null }, 'delete', 'kitchen_stock', { minRows: 2 }),
    /no matching record was changed/
  );

  const rows = assertDbMutation(
    { data: [{ id: 'a' }, { id: 'b' }], error: null },
    'delete',
    'kitchen_stock',
    { minRows: 1 }
  );
  assert.equal(rows.length, 2);
});

test('every Supabase update/delete/upsert in src/ and server/ requests affected rows with .select()', () => {
  const files = [...listTsFiles('src'), ...listTsFiles('server')];
  const violations: string[] = [];

  for (const relPath of files) {
    const source = readRepoFile(relPath);
    const statements = extractFromStatements(source);

    for (const stmt of statements) {
      const isMutation =
        stmt.includes('.update(') || stmt.includes('.delete(') || stmt.includes('.upsert(');
      if (!isMutation) continue;

      // Profile bootstrap upsert uses ignoreDuplicates: true so 0 rows on conflict is expected.
      if (stmt.includes('ignoreDuplicates: true')) continue;

      // Some builders assign `const q = supabase.from(...).update(...)` and chain `.select(` on the next line.
      const idx = source.indexOf(stmt);
      const windowAfter = source.slice(idx, idx + stmt.length + 220);
      if (!windowAfter.includes('.select(')) {
        violations.push(`${relPath}: ${stmt.replace(/\s+/g, ' ').slice(0, 120)}`);
      }
    }
  }

  assert.deepEqual(
    violations,
    [],
    `Found unverified Supabase mutations without .select():\n${violations.join('\n')}`
  );
});

test('core contexts and pages verify affected rows and roll back optimistic updates on failure', () => {
  const planSrc = readRepoFile('src/context/PlanContext.tsx');
  assert.match(planSrc, /assertDbMutation\(res, 'update', table, \{ exactRows: 1 \}\)/);
  assert.match(planSrc, /assertDbMutation\(res, 'save', table, \{ exactRows: unique\.length \}\)/);
  assert.match(planSrc, /assertDbMutation\(res, 'delete', table, \{ exactRows: uniqueIds\.length \}\)/);
  // Optimistic rollback guards in PlanContext
  assert.match(planSrc, /setGroceryItems\(previousItems\)/);
  assert.match(planSrc, /setMeals\(previousMeals\)/);
  assert.match(planSrc, /setPlans\(previousPlans\)/);

  const authSrc = readRepoFile('src/context/AuthContext.tsx');
  assert.match(authSrc, /assertDbMutation\(res, 'update', 'profiles', \{ exactRows: 1 \}\)/);
  assert.match(authSrc, /setProfile\(previous\)/);

  const stockSrc = readRepoFile('src/context/StockContext.tsx');
  assert.match(stockSrc, /assertDbMutation\(res, 'update', 'kitchen_stock', \{ exactRows: 1 \}\)/);
  assert.match(stockSrc, /assertDbMutation\(res, 'delete', 'kitchen_stock', \{ exactRows: 1 \}\)/);
  assert.match(stockSrc, /assertDbMutation\(res, 'save', 'kitchen_stock', \{ exactRows: 1 \}\)/);
  assert.match(stockSrc, /assertDbMutation\(res, 'delete', 'kitchen_stock', \{ minRows: 1 \}\)/);

  const catalogSrc = readRepoFile('src/context/CatalogContext.tsx');
  assert.match(catalogSrc, /from\('catalog_foods'\)\.delete\(\)\.eq\('id', id\)\.select\('id'\)/);
  assert.match(catalogSrc, /from\('catalog_recipes'\)\.delete\(\)\.eq\('id', id\)\.select\('id'\)/);
  assert.match(catalogSrc, /!data \|\| data\.length === 0/);

  const adminSrc = readRepoFile('src/pages/AdminPricesPage.tsx');
  assert.match(adminSrc, /assertDbMutation\(modRes, 'update', 'price_contributions', \{ exactRows: 1 \}\)/);
  assert.match(adminSrc, /assertDbMutation\(priceRes, 'save', 'market_prices', \{ exactRows: 1 \}\)/);
  assert.match(adminSrc, /assertDbMutation\(res, 'save', 'markets', \{ exactRows: 1 \}\)/);

  const chowiePageSrc = readRepoFile('src/pages/ChowiePage.tsx');
  assert.match(chowiePageSrc, /assertDbMutation\(res, 'delete', 'chowie_threads', \{ exactRows: 1 \}\)/);
  assert.match(chowiePageSrc, /assertDbMutation\(res, 'update', 'chowie_messages', \{ exactRows: 1 \}\)/);

  const memoryPanelSrc = readRepoFile('src/components/ChowieMemoryPanel.tsx');
  assert.match(memoryPanelSrc, /\.select\('id'\)/);
  assert.match(memoryPanelSrc, /!data \|\| data\.length === 0/);

  const serverChowieSrc = readRepoFile('server/chowie.ts');
  assert.match(serverChowieSrc, /\.delete\(\)[\s\S]*?\.select\('id'\)/);
  assert.match(serverChowieSrc, /Array\.isArray\(deleted\) && deleted\.length > 0/);
});
