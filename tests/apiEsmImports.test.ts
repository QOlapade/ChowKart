// Run: npm run test:api
// Catches the production crash: Node ESM cannot resolve extensionless
// relative imports once api/ functions pull in src/ modules.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IMPORT_RE =
  /(?:import|export)\s+(type\s+)?(?:[\s\S]*?)\s+from\s+['"]([^'"]+)['"]|import\s+['"]([^'"]+)['"]/g;
const EXT_OK = /\.(js|mjs|cjs|ts|tsx)$/;

function listApiEntries(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(ent.name)) out.push(p);
    }
  };
  walk(path.join(ROOT, 'api'));
  return out;
}

function resolveRelative(fromFile: string, spec: string): string | null {
  const base = path.resolve(path.dirname(fromFile), spec);
  const cands: string[] = [];
  if (path.extname(base)) {
    cands.push(base);
    if (base.endsWith('.js')) {
      cands.push(base.slice(0, -3) + '.ts', base.slice(0, -3) + '.tsx');
    }
  } else {
    for (const ext of ['.ts', '.tsx', '.js', '.mjs']) cands.push(base + ext);
  }
  return cands.find((c) => fs.existsSync(c)) ?? null;
}

function isTypeOnly(full: string): boolean {
  return /^\s*(?:import|export)\s+type\s/.test(full);
}

test('relative runtime imports from api/ have a file extension (Node ESM)', () => {
  const queue = listApiEntries();
  assert.ok(queue.length > 0, 'expected api/ handlers');
  const seen = new Set<string>();
  const bare: string[] = [];

  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(IMPORT_RE)) {
      const spec = match[2] || match[3];
      if (!spec || !spec.startsWith('.')) continue;
      if (isTypeOnly(match[0])) continue;
      if (!EXT_OK.test(spec)) {
        bare.push(`${path.relative(ROOT, file)}: ${spec}`);
      }
      const resolved = resolveRelative(file, spec);
      if (resolved && !seen.has(resolved)) queue.push(resolved);
    }
  }

  assert.deepEqual(bare, [], `extensionless relative imports break Vercel/Node ESM:\n${bare.join('\n')}`);
});
