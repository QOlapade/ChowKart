import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { FOOD_CATALOG, SAMPLE_MEAL_TEMPLATES } from '../src/data/nigerianCatalog.js';
import {
  checkFoodSafety,
  resolveSafeMealTemplate,
  type SafetyProfile,
} from '../src/lib/dietarySafety.js';
import type { FoodCatalogItem, MealTemplate } from '../src/types/chowkart';

export const MAX_CHOWIE_BODY_BYTES = 64 * 1024; // 64 KB
export const MAX_MESSAGES_IN_REQUEST = 50;
export const MAX_MESSAGES_TO_MODEL = 14;
export const MAX_MESSAGE_CHARS = 4000;
export const MAX_TOTAL_MESSAGE_CHARS = 24000;
const MAX_TOKEN_LENGTH = 8192;

const JWT_RE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const SAFE_ID_RE = /^[\w:.-]{1,160}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ALLOWED_MEMORY_CATEGORIES = new Set([
  'household',
  'preferences',
  'health_diet',
  'budget',
  'shopping',
  'other',
]);

const ALLOWED_GROCERY_CATEGORIES = new Set([
  'Grains & Staples',
  'Vegetables',
  'Proteins',
  'Oils & Seasonings',
  'Fruits',
  'Other Essentials',
]);

const ALLOWED_PERIODS = new Set(['Breakfast', 'Lunch', 'Dinner']);
const ALLOWED_FOCUS_MODES = new Set(['stretch_budget', 'high_protein', 'quick_student', 'balanced']);

export interface RateLimitConfig {
  windowSeconds: number;
  maxPerUser: number;
  maxPerIp: number;
  maxPerDay: number;
}

export function parsePositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw === null || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < min) return fallback;
  return Math.min(parsed, max);
}

/** Read rate-limit env vars dynamically (avoids ESM import-hoisting issues with dotenv). */
export function getRateLimitConfig(env: NodeJS.ProcessEnv = process.env): RateLimitConfig {
  return {
    windowSeconds: parsePositiveInt(env.CHOWIE_RATE_WINDOW_SECONDS, 600, 60, 86400),
    maxPerUser: parsePositiveInt(env.CHOWIE_MAX_PER_USER_PER_10MIN, 20, 1, 100),
    maxPerIp: parsePositiveInt(env.CHOWIE_MAX_PER_IP_PER_10MIN, 40, 1, 300),
    maxPerDay: parsePositiveInt(env.CHOWIE_DAILY_LIMIT, 2000, 1, 50000),
  };
}

export type HeaderGetter = (name: string) => string | string[] | undefined | null;

function firstHeaderValue(raw: string | string[] | undefined | null): string {
  if (Array.isArray(raw)) return (raw[0] || '').trim();
  return typeof raw === 'string' ? raw.trim() : '';
}

function normalizeIp(ip: string): string {
  const cleaned = ip.replace(/^::ffff:/i, '').replace(/[\r\n\t\s]/g, '').slice(0, 64);
  return cleaned || 'unknown';
}

/**
 * Extract the client IP safely. Prefers platform-trusted headers on Vercel
 * (`x-vercel-forwarded-for`, `x-real-ip`) over client-spoofable leftmost
 * `x-forwarded-for` values.
 */
export function extractClientIp(getHeader: HeaderGetter, fallbackIp?: string | null): string {
  const vercelFwd = firstHeaderValue(getHeader('x-vercel-forwarded-for'));
  if (vercelFwd) {
    const first = vercelFwd.split(',')[0]?.trim();
    if (first) return normalizeIp(first);
  }

  const realIp = firstHeaderValue(getHeader('x-real-ip'));
  if (realIp) return normalizeIp(realIp);

  const xff = firstHeaderValue(getHeader('x-forwarded-for'));
  if (xff) {
    const parts = xff
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    // Use rightmost proxy-appended address rather than client-spoofable leftmost entry.
    const rightmost = parts[parts.length - 1];
    if (rightmost) return normalizeIp(rightmost);
  }

  return normalizeIp(fallbackIp || 'unknown');
}

/** Privacy-preserving keyed hash so raw client IPs are not stored in Postgres. */
export function hashIpKey(ip: string, env: NodeJS.ProcessEnv = process.env): string {
  const secret =
    env.CHOWIE_RATE_LIMIT_SECRET ||
    env.ANTHROPIC_API_KEY ||
    env.SUPABASE_URL ||
    env.VITE_SUPABASE_URL ||
    'chowkart-ip-bucket-salt';
  return crypto.createHmac('sha256', secret).update(normalizeIp(ip)).digest('hex').slice(0, 32);
}

/** Strictly parse and validate a Bearer JWT Authorization header. */
export function extractBearerJwt(
  authHeader: string | undefined | null
): { ok: true; token: string } | { ok: false; code: 'SIGN_IN_REQUIRED' | 'INVALID_AUTH_TOKEN'; message: string } {
  if (typeof authHeader !== 'string' || !authHeader.trim()) {
    return {
      ok: false,
      code: 'SIGN_IN_REQUIRED',
      message: 'Please sign in or create a free account to chat with Chowie.',
    };
  }
  const trimmed = authHeader.trim();
  const match = /^Bearer\s+(\S+)$/i.exec(trimmed);
  if (!match) {
    return {
      ok: false,
      code: 'SIGN_IN_REQUIRED',
      message: 'Please sign in or create a free account to chat with Chowie.',
    };
  }
  const token = match[1];
  if (token.length > MAX_TOKEN_LENGTH || !JWT_RE.test(token)) {
    return {
      ok: false,
      code: 'INVALID_AUTH_TOKEN',
      message: 'Your session could not be verified. Please sign in again.',
    };
  }
  return { ok: true, token };
}

export interface ValidatedChowieInput {
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  activePlanId: string | null;
  threadId: string | null;
}

export type BodyValidationResult =
  | { ok: true; data: ValidatedChowieInput }
  | { ok: false; status: number; error: string; message: string };

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function validateOptionalId(
  value: unknown,
  fieldName: string
): { ok: true; value: string | null } | { ok: false; message: string } {
  if (value === undefined || value === null || value === '') {
    return { ok: true, value: null };
  }
  if (typeof value !== 'string' || !SAFE_ID_RE.test(value)) {
    return { ok: false, message: `Invalid ${fieldName} format.` };
  }
  return { ok: true, value };
}

/** Strict request payload validator for POST /api/chowie/chat. */
export function validateChowieBody(body: unknown): BodyValidationResult {
  if (!isPlainObject(body)) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_REQUEST',
      message: 'Request body must be a JSON object.',
    };
  }

  const rawMessages = body.messages;
  if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'EMPTY_MESSAGES',
      message: 'Please enter a message for Chowie.',
    };
  }

  if (rawMessages.length > MAX_MESSAGES_IN_REQUEST) {
    return {
      ok: false,
      status: 400,
      error: 'TOO_MANY_MESSAGES',
      message: `Too many messages in one request (maximum ${MAX_MESSAGES_IN_REQUEST}).`,
    };
  }

  const normalized: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  let totalChars = 0;

  for (let i = 0; i < rawMessages.length; i++) {
    const item = rawMessages[i];
    if (!isPlainObject(item)) {
      return {
        ok: false,
        status: 400,
        error: 'INVALID_MESSAGE',
        message: `Message at index ${i} must be an object with role and content.`,
      };
    }
    if (item.role !== 'user' && item.role !== 'assistant') {
      return {
        ok: false,
        status: 400,
        error: 'INVALID_MESSAGE_ROLE',
        message: `Message at index ${i} has an unsupported role.`,
      };
    }
    if (typeof item.content !== 'string') {
      return {
        ok: false,
        status: 400,
        error: 'INVALID_MESSAGE_CONTENT',
        message: `Message at index ${i} must have string content.`,
      };
    }
    const content = item.content.trim();
    if (content.length === 0) {
      return {
        ok: false,
        status: 400,
        error: 'EMPTY_MESSAGE_CONTENT',
        message: 'Message content cannot be empty.',
      };
    }
    if (content.length > MAX_MESSAGE_CHARS) {
      return {
        ok: false,
        status: 400,
        error: 'MESSAGE_TOO_LONG',
        message: `Each message must be ${MAX_MESSAGE_CHARS} characters or fewer.`,
      };
    }
    totalChars += content.length;
    if (totalChars > MAX_TOTAL_MESSAGE_CHARS) {
      return {
        ok: false,
        status: 400,
        error: 'MESSAGE_HISTORY_TOO_LARGE',
        message: 'Conversation payload is too large. Start a new chat or shorten your message.',
      };
    }
    normalized.push({ role: item.role, content });
  }

  if (normalized[normalized.length - 1].role !== 'user') {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_MESSAGE_SEQUENCE',
      message: 'The latest message must come from the user.',
    };
  }

  const planId = validateOptionalId(body.activePlanId, 'activePlanId');
  if (!planId.ok) {
    return { ok: false, status: 400, error: 'INVALID_IDENTIFIER', message: planId.message };
  }

  const threadId = validateOptionalId(body.threadId, 'threadId');
  if (!threadId.ok) {
    return { ok: false, status: 400, error: 'INVALID_IDENTIFIER', message: threadId.message };
  }

  return {
    ok: true,
    data: {
      messages: normalized.slice(-MAX_MESSAGES_TO_MODEL),
      activePlanId: planId.value,
      threadId: threadId.value,
    },
  };
}

export interface RateLimitDecision {
  allowed: boolean;
  reason: 'ok' | 'user_limit' | 'ip_limit' | 'daily_limit' | 'store_unavailable';
  retryAfterSeconds: number;
  userCount?: number;
  ipCount?: number;
  dailyCount?: number;
}

// Local-only fallback buckets used strictly in non-production dev if the
// Postgres migration has not been applied yet, plus pre-auth invalid-token guard.
const devBuckets = new Map<string, { windowStart: number; count: number }>();
const invalidAuthBuckets = new Map<string, { windowStart: number; count: number }>();

export function resetDevRateLimitBuckets(): void {
  devBuckets.clear();
  invalidAuthBuckets.clear();
}

/** Lightweight defense-in-depth burst throttle for repeated invalid auth attempts per IP. */
export function isInvalidAuthFlood(ipKey: string, now = Date.now()): boolean {
  const windowMs = 60 * 1000;
  const maxBadPerMin = 30;
  if (invalidAuthBuckets.size > 5000) {
    for (const [k, v] of invalidAuthBuckets) {
      if (now - v.windowStart >= windowMs) invalidAuthBuckets.delete(k);
    }
  }
  const cur = invalidAuthBuckets.get(ipKey);
  if (!cur || now - cur.windowStart >= windowMs) return false;
  return cur.count >= maxBadPerMin;
}

export function recordInvalidAuthAttempt(ipKey: string, now = Date.now()): void {
  const windowMs = 60 * 1000;
  const cur = invalidAuthBuckets.get(ipKey);
  if (!cur || now - cur.windowStart >= windowMs) {
    invalidAuthBuckets.set(ipKey, { windowStart: now, count: 1 });
  } else {
    cur.count += 1;
  }
}

function consumeDevMemoryRateLimit(userId: string, ipKey: string, cfg: RateLimitConfig, now = Date.now()): RateLimitDecision {
  const windowMs = cfg.windowSeconds * 1000;
  const dayStart = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  const readWindow = (key: string, winMs: number, fixedStart?: number) => {
    const entry = devBuckets.get(key);
    if (!entry) return { count: 0, start: fixedStart ?? now, retrySec: 0 };
    const active = fixedStart !== undefined ? entry.windowStart >= fixedStart : now - entry.windowStart < winMs;
    if (!active) return { count: 0, start: fixedStart ?? now, retrySec: 0 };
    const expiresAt = fixedStart !== undefined ? fixedStart + winMs : entry.windowStart + winMs;
    return {
      count: entry.count,
      start: entry.windowStart,
      retrySec: Math.max(1, Math.ceil((expiresAt - now) / 1000)),
    };
  };

  const uKey = `uid:${userId}`;
  const iKey = `ip:${ipKey}`;
  const dKey = 'global:daily';
  const u = readWindow(uKey, windowMs);
  const i = readWindow(iKey, windowMs);
  const d = readWindow(dKey, 86400 * 1000, dayStart);

  if (u.count >= cfg.maxPerUser) {
    return { allowed: false, reason: 'user_limit', retryAfterSeconds: u.retrySec, userCount: u.count, ipCount: i.count, dailyCount: d.count };
  }
  if (i.count >= cfg.maxPerIp) {
    return { allowed: false, reason: 'ip_limit', retryAfterSeconds: i.retrySec, userCount: u.count, ipCount: i.count, dailyCount: d.count };
  }
  if (d.count >= cfg.maxPerDay) {
    return { allowed: false, reason: 'daily_limit', retryAfterSeconds: d.retrySec, userCount: u.count, ipCount: i.count, dailyCount: d.count };
  }

  devBuckets.set(uKey, { windowStart: u.start, count: u.count + 1 });
  devBuckets.set(iKey, { windowStart: i.start, count: i.count + 1 });
  devBuckets.set(dKey, { windowStart: d.start, count: d.count + 1 });
  return {
    allowed: true,
    reason: 'ok',
    retryAfterSeconds: 0,
    userCount: u.count + 1,
    ipCount: i.count + 1,
    dailyCount: d.count + 1,
  };
}

/** Service-role client for server-only RPCs. Same key account deletion uses. */
export function serviceRoleClient(env: NodeJS.ProcessEnv = process.env): SupabaseClient | null {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) return null;
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/**
 * Atomically consume shared Postgres rate-limit quota across all server instances.
 * Fails closed (`store_unavailable`) in production if the shared DB store cannot be reached.
 * Limit numbers come from the server config, never from the chat request.
 */
export async function consumeSharedRateLimit(
  db: SupabaseClient | null,
  opts: { userId: string; ipKey: string; config: RateLimitConfig; env?: NodeJS.ProcessEnv }
): Promise<RateLimitDecision> {
  const env = opts.env ?? process.env;
  const isProd = env.VERCEL === '1' || env.NODE_ENV === 'production';
  const failClosed = isProd || env.CHOWIE_RATE_LIMIT_FAIL_CLOSED === 'true';

  if (!db) {
    console.error('Chowie rate limiter unavailable: Supabase client is not configured.');
    return { allowed: false, reason: 'store_unavailable', retryAfterSeconds: 30 };
  }

  try {
    const { data, error } = await db.rpc('consume_chowie_rate_limit', {
      p_user_id: opts.userId,
      p_ip_key: opts.ipKey,
      p_user_limit: opts.config.maxPerUser,
      p_ip_limit: opts.config.maxPerIp,
      p_daily_limit: opts.config.maxPerDay,
      p_window_seconds: opts.config.windowSeconds,
    });

    if (error) {
      const missingRpc =
        error.code === '42883' ||
        error.code === 'PGRST202' ||
        /consume_chowie_rate_limit/i.test(error.message || '');

      if (!failClosed && missingRpc) {
        console.warn(
          'Chowie shared rate-limit RPC missing in local dev; apply supabase/migrations/20261201000600_chowie_rate_limits.sql. Falling back to local memory for dev only.'
        );
        return consumeDevMemoryRateLimit(opts.userId, opts.ipKey, opts.config);
      }

      console.error('Chowie shared rate-limit RPC failed:', error.code, error.message);
      return { allowed: false, reason: 'store_unavailable', retryAfterSeconds: 30 };
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row.allowed !== 'boolean') {
      console.error('Chowie shared rate-limit RPC returned unexpected shape');
      return { allowed: false, reason: 'store_unavailable', retryAfterSeconds: 30 };
    }

    const reason =
      row.reason === 'user_limit' ||
      row.reason === 'ip_limit' ||
      row.reason === 'daily_limit' ||
      row.reason === 'ok'
        ? row.reason
        : row.allowed
          ? 'ok'
          : 'user_limit';

    return {
      allowed: row.allowed,
      reason,
      retryAfterSeconds: Math.max(0, Number(row.retry_after_seconds) || 0),
      userCount: Number(row.user_count) || 0,
      ipCount: Number(row.ip_count) || 0,
      dailyCount: Number(row.daily_count) || 0,
    };
  } catch (err) {
    console.error('Chowie shared rate-limit exception:', err);
    return { allowed: false, reason: 'store_unavailable', retryAfterSeconds: 30 };
  }
}

export function isValidUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export type { SafetyProfile };

export interface SanitizedProposedAction {
  id: string;
  type: string;
  payload: Record<string, unknown>;
}

export interface BlockedProposedAction {
  callId: string;
  name: string;
  reason: string;
}

export interface ProposalCatalogPool {
  foods?: readonly FoodCatalogItem[];
  recipes?: readonly MealTemplate[];
}

function cleanStr(v: unknown, maxLen: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, maxLen) : '';
}

function finiteInRange(v: unknown, min: number, max: number): number | null {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return n;
}

/**
 * Validate AI-generated tool proposals for structure, numeric bounds, and
 * dietary/allergen safety (SRS FR-44) against both built-in and live DB
 * foods/recipes before sending them to the client.
 */
export function sanitizeProposedActions(
  calls: Array<{ callId: string; name: string; args: Record<string, unknown> }>,
  safety: SafetyProfile,
  catalog?: ProposalCatalogPool
): {
  safeActions: SanitizedProposedAction[];
  blockedActions: BlockedProposedAction[];
  blockedCount: number;
} {
  const safeActions: SanitizedProposedAction[] = [];
  const blockedActions: BlockedProposedAction[] = [];
  const foodPool = catalog?.foods?.length ? catalog.foods : FOOD_CATALOG;
  const recipePool = catalog?.recipes?.length ? catalog.recipes : SAMPLE_MEAL_TEMPLATES;

  const block = (call: { callId: string; name: string }, reason: string) => {
    blockedActions.push({ callId: call.callId, name: call.name, reason });
  };

  for (const call of calls) {
    const a = call.args || {};

    if (call.name === 'propose_add_grocery_item') {
      const name = cleanStr(a.name, 100);
      const category = cleanStr(a.category, 40);
      const unit = cleanStr(a.unit, 30);
      const reason = cleanStr(a.reason, 240);
      const quantity = finiteInRange(a.quantity, 0.25, 100);
      const estimatedUnitMin = finiteInRange(a.estimatedUnitMin, 0, 500000);
      const estimatedUnitMax = finiteInRange(a.estimatedUnitMax, 0, 500000);
      if (
        !name ||
        !ALLOWED_GROCERY_CATEGORIES.has(category) ||
        !unit ||
        quantity === null ||
        estimatedUnitMin === null ||
        estimatedUnitMax === null ||
        estimatedUnitMax < estimatedUnitMin
      ) {
        block(call, 'Invalid grocery item fields or numeric bounds.');
        continue;
      }
      const foodCheck = checkFoodSafety(name, safety, foodPool);
      if (!foodCheck.safe) {
        block(call, foodCheck.reason || 'Food violates dietary or allergy settings.');
        continue;
      }
      safeActions.push({
        id: call.callId,
        type: call.name,
        payload: { name, category, quantity, unit, estimatedUnitMin, estimatedUnitMax, reason },
      });
    } else if (call.name === 'propose_remove_grocery_item') {
      const itemName = cleanStr(a.itemName, 100);
      const reason = cleanStr(a.reason, 240);
      if (!itemName) {
        block(call, 'Missing itemName to remove.');
        continue;
      }
      safeActions.push({ id: call.callId, type: call.name, payload: { itemName, reason } });
    } else if (call.name === 'propose_replace_grocery_item') {
      const oldItemName = cleanStr(a.oldItemName, 100);
      const newItemName = cleanStr(a.newItemName, 100);
      const newCategory = cleanStr(a.newCategory, 40);
      const unit = cleanStr(a.unit, 30);
      const reason = cleanStr(a.reason, 240);
      const quantity = finiteInRange(a.quantity, 0.25, 100);
      const estimatedUnitMin = finiteInRange(a.estimatedUnitMin, 0, 500000);
      const estimatedUnitMax = finiteInRange(a.estimatedUnitMax, 0, 500000);
      if (
        !oldItemName ||
        !newItemName ||
        !ALLOWED_GROCERY_CATEGORIES.has(newCategory) ||
        !unit ||
        quantity === null ||
        estimatedUnitMin === null ||
        estimatedUnitMax === null ||
        estimatedUnitMax < estimatedUnitMin
      ) {
        block(call, 'Invalid replacement item fields or numeric bounds.');
        continue;
      }
      const foodCheck = checkFoodSafety(newItemName, safety, foodPool);
      if (!foodCheck.safe) {
        block(call, foodCheck.reason || 'Replacement food violates dietary or allergy settings.');
        continue;
      }
      safeActions.push({
        id: call.callId,
        type: call.name,
        payload: { oldItemName, newItemName, newCategory, quantity, unit, estimatedUnitMin, estimatedUnitMax, reason },
      });
    } else if (call.name === 'propose_adjust_quantity') {
      const itemName = cleanStr(a.itemName, 100);
      const newQuantity = finiteInRange(a.newQuantity, 0.25, 100);
      const reason = cleanStr(a.reason, 240);
      if (!itemName || newQuantity === null) {
        block(call, 'Invalid quantity adjustment fields.');
        continue;
      }
      safeActions.push({ id: call.callId, type: call.name, payload: { itemName, newQuantity, reason } });
    } else if (call.name === 'propose_swap_meal') {
      const dayLabel = cleanStr(a.dayLabel, 30);
      const period = cleanStr(a.period, 20);
      const newMealName = cleanStr(a.newMealName, 120);
      const reason = cleanStr(a.reason, 240);
      if (!dayLabel || !ALLOWED_PERIODS.has(period) || !newMealName) {
        block(call, 'Invalid meal swap day, period, or meal name.');
        continue;
      }
      // Strictly require a verified recipe in the user's catalogue that is safe
      // for their allergies/diet/dislikes AND valid for the target meal period.
      const resolved = resolveSafeMealTemplate(newMealName, period, safety, recipePool, foodPool);
      if (!resolved.ok || !resolved.template) {
        block(call, resolved.reason || 'Proposed meal is unavailable or unsafe for this user.');
        continue;
      }
      safeActions.push({
        id: call.callId,
        type: call.name,
        payload: { dayLabel, period, newMealName: resolved.template.name, reason },
      });
    } else if (call.name === 'propose_adjust_meal_servings') {
      const dayLabel = cleanStr(a.dayLabel, 30);
      const period = cleanStr(a.period, 20);
      const newServings = finiteInRange(a.newServings, 1, 50);
      const reason = cleanStr(a.reason, 240);
      if (!dayLabel || !ALLOWED_PERIODS.has(period) || newServings === null || !Number.isInteger(newServings)) {
        block(call, 'Invalid meal serving adjustment fields.');
        continue;
      }
      safeActions.push({ id: call.callId, type: call.name, payload: { dayLabel, period, newServings, reason } });
    } else if (call.name === 'propose_regenerate_plan') {
      const newDurationDays = finiteInRange(a.newDurationDays, 1, 31);
      const targetBudgetNgn = finiteInRange(a.targetBudgetNgn, 500, 10000000);
      const focusMode = cleanStr(a.focusMode, 30);
      const reason = cleanStr(a.reason, 240);
      if (
        newDurationDays === null ||
        !Number.isInteger(newDurationDays) ||
        targetBudgetNgn === null ||
        !ALLOWED_FOCUS_MODES.has(focusMode)
      ) {
        block(call, 'Invalid plan regeneration bounds.');
        continue;
      }
      safeActions.push({
        id: call.callId,
        type: call.name,
        payload: { newDurationDays, targetBudgetNgn, focusMode, reason },
      });
    } else {
      block(call, `Unknown tool proposal "${call.name}".`);
    }
  }

  return { safeActions, blockedActions, blockedCount: blockedActions.length };
}
