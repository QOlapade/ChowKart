/**
 * Permanent self-service account deletion (NDPA 2023 right to erasure).
 *
 * Shared by the Vercel Function (`api/account/delete.ts`) and Express server
 * (`server.ts`). Verifies the caller's Supabase Bearer JWT so a user can ONLY
 * delete their own account, then invokes Supabase Auth Admin deleteUser, which
 * cascades across every user-owned table via `ON DELETE CASCADE`.
 */

import { extractBearerJwt } from './chowieSecurity.js';

export interface DeleteAccountRequest {
  authorization: string | undefined | null;
}

export interface DeleteAccountResult {
  status: number;
  json: Record<string, unknown>;
}

export interface DeleteAccountDeps {
  verifyToken?: (
    token: string,
    env: NodeJS.ProcessEnv
  ) => Promise<{ status: 'ok'; user: { id: string } } | { status: 'invalid' } | { status: 'unconfigured' }>;
  deleteAuthUser?: (
    userId: string,
    env: NodeJS.ProcessEnv
  ) => Promise<{ ok: true } | { ok: false; code: 'unconfigured' | 'failed'; message: string }>;
  env?: NodeJS.ProcessEnv;
}

const TIMEOUT_MS = 10_000;

async function defaultVerifyToken(
  token: string,
  env: NodeJS.ProcessEnv
): Promise<{ status: 'ok'; user: { id: string } } | { status: 'invalid' } | { status: 'unconfigured' }> {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const anonKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return { status: 'unconfigured' };
  if (!token) return { status: 'invalid' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/auth/v1/user`, {
      headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
    if (!res.ok) return { status: 'invalid' };
    const user = (await res.json()) as { id?: string };
    return user.id ? { status: 'ok', user: { id: user.id } } : { status: 'invalid' };
  } catch (err) {
    console.error('Account deletion token check failed:', err instanceof Error ? err.message : err);
    return { status: 'invalid' };
  } finally {
    clearTimeout(timer);
  }
}

async function defaultDeleteAuthUser(
  userId: string,
  env: NodeJS.ProcessEnv
): Promise<{ ok: true } | { ok: false; code: 'unconfigured' | 'failed'; message: string }> {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    return {
      ok: false,
      code: 'unconfigured',
      message: 'Instant account deletion is not configured on this server (missing SUPABASE_SERVICE_ROLE_KEY).',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error('Supabase admin deleteUser failed:', res.status, detail.slice(0, 200));
      return {
        ok: false,
        code: 'failed',
        message: 'Could not delete your account right now. Please try again in a moment.',
      };
    }
    return { ok: true };
  } catch (err) {
    console.error('Supabase admin deleteUser error:', err instanceof Error ? err.message : err);
    return {
      ok: false,
      code: 'failed',
      message: 'Could not reach the authentication server to delete your account.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function handleDeleteAccount(
  req: DeleteAccountRequest,
  deps: DeleteAccountDeps = {}
): Promise<DeleteAccountResult> {
  const env = deps.env ?? process.env;
  const verifyToken = deps.verifyToken ?? defaultVerifyToken;
  const deleteAuthUser = deps.deleteAuthUser ?? defaultDeleteAuthUser;

  const auth = extractBearerJwt(req.authorization);
  if (!auth.ok) {
    return {
      status: 401,
      json: {
        error: auth.code,
        message: auth.message,
      },
    };
  }

  const verified = await verifyToken(auth.token, env);
  if (verified.status === 'unconfigured') {
    return {
      status: 503,
      json: {
        error: 'AUTH_NOT_CONFIGURED',
        message: 'Authentication server is not configured.',
      },
    };
  }
  if (verified.status !== 'ok') {
    return {
      status: 401,
      json: {
        error: 'INVALID_SESSION',
        message: 'Your session expired. Sign in again and retry deleting your account.',
      },
    };
  }

  const deleted = await deleteAuthUser(verified.user.id, env);
  if (!deleted.ok) {
    return {
      status: deleted.code === 'unconfigured' ? 503 : 502,
      json: {
        error: deleted.code === 'unconfigured' ? 'ACCOUNT_DELETE_NOT_CONFIGURED' : 'ACCOUNT_DELETE_FAILED',
        message: deleted.message,
      },
    };
  }

  return {
    status: 200,
    json: {
      deleted: true,
      userId: verified.user.id,
    },
  };
}
