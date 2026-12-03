// Run: npm run test:lazy
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isChunkLoadError, loadWithChunkRetry } from '../src/lib/lazyRoute.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
  };
}

test('isChunkLoadError identifies dynamic import failures without matching normal runtime errors', () => {
  assert.equal(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: /assets/HomePage.js')), true);
  assert.equal(isChunkLoadError(new Error('Importing a module script failed.')), true);
  const chunkErr = new Error('Loading chunk 12 failed.');
  chunkErr.name = 'ChunkLoadError';
  assert.equal(isChunkLoadError(chunkErr), true);

  assert.equal(isChunkLoadError(new Error('Cannot read properties of undefined')), false);
  assert.equal(isChunkLoadError(null), false);
});

test('loadWithChunkRetry clears reload flag on success', async () => {
  const storage = memoryStorage();
  storage.setItem('chowkart_chunk_reload_attempted', '1');

  const mod = await loadWithChunkRetry(async () => ({ ok: true }), {
    isOnline: () => true,
    getStorage: () => storage,
    reload: () => assert.fail('should not reload on success'),
  });

  assert.deepEqual(mod, { ok: true });
  assert.equal(storage.getItem('chowkart_chunk_reload_attempted'), null);
});

test('loadWithChunkRetry reloads once on stale chunk error when online, and stops reloading on second failure', async () => {
  const storage = memoryStorage();
  let reloads = 0;

  // First failure triggers a one-shot reload (returns pending promise while page reloads).
  const firstPromise = loadWithChunkRetry(
    async () => {
      throw new TypeError('Failed to fetch dynamically imported module: /assets/PlannerPage.js');
    },
    {
      isOnline: () => true,
      getStorage: () => storage,
      reload: () => {
        reloads += 1;
      },
    }
  );
  // Let microtask settle.
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(reloads, 1);
  assert.equal(storage.getItem('chowkart_chunk_reload_attempted'), '1');
  void firstPromise;

  // Second failure in the same session must NOT infinite-loop; it rethrows to ErrorBoundary.
  await assert.rejects(
    () =>
      loadWithChunkRetry(
        async () => {
          throw new TypeError('Failed to fetch dynamically imported module: /assets/PlannerPage.js');
        },
        {
          isOnline: () => true,
          getStorage: () => storage,
          reload: () => {
            reloads += 1;
          },
        }
      ),
    /Failed to fetch dynamically imported module/
  );
  assert.equal(reloads, 1);
});

test('loadWithChunkRetry does not reload when offline or on ordinary runtime errors', async () => {
  const storage = memoryStorage();
  let reloads = 0;

  await assert.rejects(
    () =>
      loadWithChunkRetry(
        async () => {
          throw new TypeError('Failed to fetch dynamically imported module: /assets/MealsPage.js');
        },
        {
          isOnline: () => false,
          getStorage: () => storage,
          reload: () => {
            reloads += 1;
          },
        }
      ),
    /Failed to fetch dynamically imported module/
  );
  assert.equal(reloads, 0);

  await assert.rejects(
    () =>
      loadWithChunkRetry(
        async () => {
          throw new Error('Unexpected syntax issue');
        },
        {
          isOnline: () => true,
          getStorage: () => storage,
          reload: () => {
            reloads += 1;
          },
        }
      ),
    /Unexpected syntax issue/
  );
  assert.equal(reloads, 0);
});

test('App.tsx lazy-loads all pages and vite.config.ts configures codeSplitting', () => {
  const app = read('src/App.tsx');
  assert.equal(/^\s*import\s+.*from\s+['"]\.\/pages\//m.test(app), false, 'App.tsx must not statically import pages');
  assert.match(app, /lazyNamed\(\(\) => import\('\.\/components\/AppShell'\), 'AppShell'\)/);
  assert.match(app, /lazyNamed\(\(\) => import\('\.\/pages\/PlannerPage'\), 'PlannerPage'\)/);
  assert.match(app, /lazyNamed\(\(\) => import\('\.\/pages\/AdminPricesPage'\), 'AdminPricesPage'\)/);
  assert.match(app, /<Suspense\b/);

  const viteCfg = read('vite.config.ts');
  assert.match(viteCfg, /codeSplitting\s*:/);
  assert.match(viteCfg, /vendor-react/);
  assert.match(viteCfg, /vendor-supabase/);
});
