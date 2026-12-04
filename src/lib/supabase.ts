import { createClient, type User } from '@supabase/supabase-js';

const viteEnv = import.meta.env as
  | { PROD?: boolean; VITE_SUPABASE_URL?: string; VITE_SUPABASE_ANON_KEY?: string }
  | undefined;
const url = viteEnv?.VITE_SUPABASE_URL;
const anonKey = viteEnv?.VITE_SUPABASE_ANON_KEY;

/**
 * Production builds must not silently talk to localhost when the public
 * Supabase URL or anon key was left out of the bundle.
 */
export function resolveSupabasePublicConfig(
  rawUrl: string | undefined,
  rawAnonKey: string | undefined,
  isProd: boolean
): { url: string; anonKey: string; configured: boolean } {
  const resolvedUrl = (rawUrl || '').trim();
  const resolvedKey = (rawAnonKey || '').trim();
  if (resolvedUrl && resolvedKey) return { url: resolvedUrl, anonKey: resolvedKey, configured: true };
  if (isProd) {
    throw new Error(
      'Supabase is not configured: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are required for production builds.'
    );
  }
  return {
    url: resolvedUrl || 'http://localhost:54321',
    anonKey: resolvedKey || 'missing-anon-key',
    configured: false,
  };
}

const isProd = Boolean(viteEnv?.PROD);
const resolvedSupabase = resolveSupabasePublicConfig(url, anonKey, isProd);

/** False when the Supabase env vars are missing: the app still runs in guest mode. */
export const supabaseConfigured = resolvedSupabase.configured;

if (!supabaseConfigured) {
  console.error(
    'Supabase is not configured: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY. Only guest mode will work.'
  );
}

export const supabase = createClient(resolvedSupabase.url, resolvedSupabase.anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

/** The signed-in user, in the shape the rest of the app uses. */
export interface AppUser {
  uid: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
}

export function toAppUser(u: User): AppUser {
  const meta = (u.user_metadata || {}) as Record<string, unknown>;
  return {
    uid: u.id,
    email: u.email ?? null,
    // Google and other OAuth sign-ins count as verified.
    emailVerified: Boolean(u.email_confirmed_at) || (u.app_metadata?.provider ?? 'email') !== 'email',
    displayName: (meta.full_name as string) || (meta.name as string) || null,
  };
}

// ── Row mapping: the database uses snake_case, the app uses camelCase ───────

const toSnake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const toCamel = (k: string) => k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

/** App object → table row. Drops undefined values and the given keys. */
export function toRow(obj: object, omit: string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || omit.includes(k)) continue;
    out[toSnake(k)] = v;
  }
  return out;
}

/** Table row → app object. */
export function fromRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) out[toCamel(k)] = v;
  return out as T;
}

/**
 * Turn a Supabase error into a thrown Error. Logs only the table, the
 * operation and the error code, never the user's email or tokens.
 */
export function throwDbError(
  error: { message: string; code?: string } | null,
  operation: string,
  table: string
): void {
  if (!error) return;
  console.error(`Database ${operation} on ${table} failed`, error.code || '', error.message);
  throw new Error(error.message || `Could not ${operation} ${table}.`);
}

export { assertDbMutation, type AssertMutationOptions, type DbMutationResponse } from './dbMutation';
