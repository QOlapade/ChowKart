/**
 * Chowie AI chat: shared by the Vercel function (api/chowie/chat.ts) and the
 * local dev server (server.ts). Every request needs a signed-in Supabase user
 * and is rate limited, so the OpenAI key can't be drained by strangers.
 *
 * Rate limits are kept in memory. On Vercel each warm instance keeps its own
 * counts, so they are a speed bump, not a hard cap: also set a monthly spend
 * limit on the OpenAI key.
 */

export interface ChowieRequest {
  authorization: string | undefined | null;
  ip: string;
  body: unknown;
}

export interface ChowieResult {
  status: number;
  json: Record<string, unknown>;
}

const RATE_WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS_PER_USER = Number(process.env.CHOWIE_MAX_PER_USER_PER_10MIN || 20);
const MAX_REQUESTS_PER_IP = Number(process.env.CHOWIE_MAX_PER_IP_PER_10MIN || 40);
const MAX_REQUESTS_PER_DAY = Number(process.env.CHOWIE_DAILY_LIMIT || 2000);
const MAX_CONTEXT_CHARS = 8000;

const requestLog = new Map<string, number[]>();
let dailyCount = 0;
let dailyWindowStart = Date.now();

function isRateLimited(key: string, limit: number, now: number): boolean {
  if (requestLog.size > 5000) {
    for (const [k, times] of requestLog) {
      if (times.every((t) => now - t >= RATE_WINDOW_MS)) requestLog.delete(k);
    }
  }
  const recent = (requestLog.get(key) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= limit) {
    requestLog.set(key, recent);
    return true;
  }
  recent.push(now);
  requestLog.set(key, recent);
  return false;
}

function isDailyCapReached(now: number): boolean {
  if (now - dailyWindowStart >= 24 * 60 * 60 * 1000) {
    dailyWindowStart = now;
    dailyCount = 0;
  }
  if (dailyCount >= MAX_REQUESTS_PER_DAY) return true;
  dailyCount += 1;
  return false;
}

/** Checks a Supabase access token with Supabase Auth; returns the user or null. */
async function verifySupabaseToken(token: string): Promise<{ id: string; email?: string } | null> {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key || !token) return null;
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/auth/v1/user`, {
      headers: { apikey: key, Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: string; email?: string };
    return user.id ? { id: user.id, email: user.email } : null;
  } catch {
    return null;
  }
}

const CHOWIE_TOOLS = [
  {
    type: 'function',
    name: 'propose_add_grocery_item',
    description:
      'Propose adding a new grocery item to the user active grocery list. Requires user confirmation before applying.',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Nigerian food item name (e.g. Crayfish, Titus Fish, Ugu)' },
        category: {
          type: 'string',
          enum: ['Grains & Staples', 'Vegetables', 'Proteins', 'Oils & Seasonings', 'Fruits', 'Other Essentials'],
        },
        quantity: { type: 'number', description: 'Quantity in local units' },
        unit: { type: 'string', description: 'Local Nigerian unit (derica, mudu, bunch, pieces, sachet, bottle, kg)' },
        estimatedUnitMin: { type: 'number', description: 'Estimated minimum price per unit in NGN' },
        estimatedUnitMax: { type: 'number', description: 'Estimated maximum price per unit in NGN' },
        reason: { type: 'string', description: 'Short explanation of why this helps the user' },
      },
      required: ['name', 'category', 'quantity', 'unit', 'estimatedUnitMin', 'estimatedUnitMax', 'reason'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'propose_remove_grocery_item',
    description: 'Propose removing an item from the active grocery list to save money or avoid duplicates.',
    parameters: {
      type: 'object',
      properties: {
        itemName: { type: 'string', description: 'Exact name of the grocery item to remove' },
        reason: { type: 'string', description: 'Short explanation including estimated savings' },
      },
      required: ['itemName', 'reason'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'propose_replace_grocery_item',
    description: 'Propose replacing an expensive or unavailable grocery item with a budget-friendly alternative.',
    parameters: {
      type: 'object',
      properties: {
        oldItemName: { type: 'string', description: 'Current item name in the grocery list' },
        newItemName: { type: 'string', description: 'Suggested replacement item name' },
        newCategory: {
          type: 'string',
          enum: ['Grains & Staples', 'Vegetables', 'Proteins', 'Oils & Seasonings', 'Fruits', 'Other Essentials'],
        },
        quantity: { type: 'number' },
        unit: { type: 'string' },
        estimatedUnitMin: { type: 'number' },
        estimatedUnitMax: { type: 'number' },
        reason: { type: 'string' },
      },
      required: [
        'oldItemName',
        'newItemName',
        'newCategory',
        'quantity',
        'unit',
        'estimatedUnitMin',
        'estimatedUnitMax',
        'reason',
      ],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'propose_adjust_quantity',
    description: 'Propose changing the quantity of an existing grocery item.',
    parameters: {
      type: 'object',
      properties: {
        itemName: { type: 'string' },
        newQuantity: { type: 'number' },
        reason: { type: 'string' },
      },
      required: ['itemName', 'newQuantity', 'reason'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'propose_swap_meal',
    description: 'Propose swapping a scheduled meal on a specific day and period for a better-fitting Nigerian meal.',
    parameters: {
      type: 'object',
      properties: {
        dayLabel: { type: 'string', description: 'Day label e.g. Day 1 or Mon' },
        period: { type: 'string', enum: ['Breakfast', 'Lunch', 'Dinner'] },
        newMealName: { type: 'string', description: 'Name of the Nigerian meal to swap in' },
        reason: { type: 'string' },
      },
      required: ['dayLabel', 'period', 'newMealName', 'reason'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'propose_adjust_meal_servings',
    description: 'Propose adjusting the number of servings for a planned meal.',
    parameters: {
      type: 'object',
      properties: {
        dayLabel: { type: 'string' },
        period: { type: 'string', enum: ['Breakfast', 'Lunch', 'Dinner'] },
        newServings: { type: 'integer' },
        reason: { type: 'string' },
      },
      required: ['dayLabel', 'period', 'newServings', 'reason'],
      additionalProperties: false,
    },
  },
  {
    type: 'function',
    name: 'propose_regenerate_plan',
    description: 'Propose regenerating the active meal & grocery plan with a cheaper focus or fewer days.',
    parameters: {
      type: 'object',
      properties: {
        newDurationDays: { type: 'integer', description: 'Suggested number of cooking days' },
        targetBudgetNgn: { type: 'number', description: 'Target budget in Naira' },
        focusMode: { type: 'string', enum: ['stretch_budget', 'high_protein', 'quick_student'] },
        reason: { type: 'string' },
      },
      required: ['newDurationDays', 'targetBudgetNgn', 'focusMode', 'reason'],
      additionalProperties: false,
    },
  },
];

function buildChowieSystemPrompt(context: Record<string, unknown>, isAuthenticated: boolean): string {
  const safeContext = JSON.stringify(context || {}, null, 2);
  return `You are Chowie, ChowKart's warm, practical, witty Nigerian food-budgeting and meal-planning companion ("Your little food-planning genius").

PERSONALITY & VOICE:
- Warm, conversational, practical, occasionally playful, never condescending, never robotic.
- Fluent in Nigerian household cooking realities: derica, mudu, paint bucket/rubber, bunch, tuber, sachet, open market bargaining (especially Lagos Ojo / Iyana-Ìba, Mile 12, Wuse, Mile 1) vs supermarket prices (Shoprite, Bokku Mart, Market Square).
- Clear, concise, structured responses in Naira (₦).

STRICT HONESTY & SAFETY RULES:
1. NEVER fabricate live market prices, unverified vendor claims, or nutrition facts. If exact current prices are unavailable, explicitly note that your numbers are based on the user's current plan/sample market estimates and encourage checking local sellers.
2. ALWAYS respect the user's allergies, dislikes, and diet type in every single suggestion. Never suggest an allergen!
3. When explaining budget remaining, state the conservative remainder (based on maximum estimated spend) clearly alongside the range.
4. When the user asks to make changes (make plan cheaper, swap chicken, add/remove items, adjust quantities/servings, regenerate plan), ${
    isAuthenticated
      ? 'use the provided proposal tools so the user sees a clear confirmation card before any record changes.'
      : 'clearly explain the exact changes you recommend, and gently remind them that signing in is required to apply and save plan edits directly to their account.'
  }
5. Keep unrelated personal info private; focus strictly on food, groceries, bargaining, and budgeting.

USER FOOD CONTEXT (from active ChowKart session):
${safeContext}`;
}

const fail = (status: number, error: string, message: string): ChowieResult => ({
  status,
  json: { error, message },
});

export async function handleChowieChat(req: ChowieRequest): Promise<ChowieResult> {
  const openAiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';

  if (!openAiKey) {
    return fail(
      503,
      'OPENAI_API_KEY_MISSING',
      'Chowie is not connected yet because OPENAI_API_KEY is not set on the server.'
    );
  }

  const now = Date.now();
  if (isRateLimited(`ip:${req.ip || 'unknown'}`, MAX_REQUESTS_PER_IP, now)) {
    return fail(429, 'RATE_LIMITED', 'Chowie is getting a lot of questions from this network. Please wait a few minutes and try again.');
  }

  const authHeader = req.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return fail(401, 'SIGN_IN_REQUIRED', 'Please sign in or create a free account to chat with Chowie.');
  }

  const verifiedUser = await verifySupabaseToken(token);
  if (!verifiedUser) {
    return fail(401, 'INVALID_AUTH_TOKEN', 'Your session could not be verified. Please sign in again.');
  }

  if (isRateLimited(`uid:${verifiedUser.id}`, MAX_REQUESTS_PER_USER, now)) {
    return fail(429, 'RATE_LIMITED', 'You have sent Chowie a lot of messages in a short time. Please wait a few minutes and try again.');
  }

  if (isDailyCapReached(now)) {
    return fail(503, 'DAILY_LIMIT_REACHED', 'Chowie has reached its daily limit. Please try again tomorrow.');
  }

  const body = (req.body || {}) as {
    messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
    context?: Record<string, unknown>;
  };

  const messages = Array.isArray(body.messages) ? body.messages.slice(-14) : [];
  if (messages.length === 0) {
    return fail(400, 'EMPTY_MESSAGES', 'Please enter a message for Chowie.');
  }

  const sanitizedMessages = messages
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));

  let context: Record<string, unknown> =
    body.context && typeof body.context === 'object' && !Array.isArray(body.context) ? body.context : {};
  if (JSON.stringify(context).length > MAX_CONTEXT_CHARS) {
    context = { note: 'Plan context was too large and has been omitted.' };
  }

  try {
    const openAiRes = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${openAiKey}` },
      body: JSON.stringify({
        model,
        instructions: buildChowieSystemPrompt(context, true),
        input: sanitizedMessages,
        temperature: 0.6,
        max_output_tokens: 900,
        tools: CHOWIE_TOOLS,
        tool_choice: 'auto',
      }),
    });

    if (!openAiRes.ok) {
      console.error('OpenAI Responses API error:', openAiRes.status, await openAiRes.text());
      return fail(502, 'OPENAI_UPSTREAM_ERROR', 'Chowie had trouble reaching the AI service right now. Please try again in a moment.');
    }

    const data = (await openAiRes.json()) as {
      output_text?: string;
      output?: Array<{
        type: string;
        content?: Array<{ type: string; text?: string }>;
        name?: string;
        arguments?: string;
        call_id?: string;
      }>;
    };

    let replyText = data.output_text || '';
    const proposedActions: Array<{ id: string; type: string; payload: Record<string, unknown> }> = [];

    for (const item of data.output || []) {
      if (item.type === 'message' && Array.isArray(item.content)) {
        for (const c of item.content) {
          if (c.type === 'output_text' && c.text && !replyText) replyText += c.text;
        }
      }
      if (item.type === 'function_call' && item.name && item.arguments) {
        try {
          proposedActions.push({
            id: item.call_id || `act_${Date.now()}_${proposedActions.length}`,
            type: item.name,
            payload: JSON.parse(item.arguments) as Record<string, unknown>,
          });
        } catch {
          // ignore malformed tool arguments
        }
      }
    }

    if (!replyText && proposedActions.length > 0) {
      replyText =
        'I have prepared a suggested update for your plan based on your budget and preferences. Review the proposed changes below and confirm if you want me to apply them.';
    }

    return { status: 200, json: { reply: replyText, proposedActions, model, authenticated: true } };
  } catch (err) {
    console.error('Chowie chat error:', err);
    return fail(500, 'CHOWIE_SERVER_ERROR', 'Something went wrong while talking to Chowie. Please retry.');
  }
}

export function chowieHealth(): Record<string, unknown> {
  return {
    ok: true,
    service: 'chowkart-api',
    chowieConfigured: Boolean(process.env.OPENAI_API_KEY),
    chowieModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  };
}
