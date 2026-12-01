import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface FirebaseConfigFile {
  apiKey?: string;
  projectId?: string;
}

function loadFirebaseWebApiKey(): string | null {
  try {
    const configPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (!fs.existsSync(configPath)) return null;
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as FirebaseConfigFile;
    return parsed.apiKey || null;
  } catch {
    return null;
  }
}

async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ uid: string; email?: string; emailVerified?: boolean } | null> {
  const apiKey = loadFirebaseWebApiKey();
  if (!apiKey || !idToken) return null;
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId) return null;
    return {
      uid: user.localId,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Chowie abuse protection: every request must carry a verified Firebase ID
// token, and is rate limited per user, per IP and per day so the OpenAI key
// cannot be drained by anonymous callers.
// ---------------------------------------------------------------------------
const RATE_WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS_PER_USER = Number(process.env.CHOWIE_MAX_PER_USER_PER_10MIN || 20);
const MAX_REQUESTS_PER_IP = Number(process.env.CHOWIE_MAX_PER_IP_PER_10MIN || 40);
const MAX_REQUESTS_PER_DAY = Number(process.env.CHOWIE_DAILY_LIMIT || 2000);
const MAX_CONTEXT_CHARS = 8000;

const requestLog = new Map<string, number[]>();
let dailyCount = 0;
let dailyWindowStart = Date.now();

function isRateLimited(key: string, limit: number, now: number): boolean {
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

// Drop stale rate-limit entries so the map cannot grow without bound.
setInterval(() => {
  const now = Date.now();
  for (const [key, times] of requestLog) {
    const recent = times.filter((t) => now - t < RATE_WINDOW_MS);
    if (recent.length === 0) requestLog.delete(key);
    else requestLog.set(key, recent);
  }
}, RATE_WINDOW_MS).unref();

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

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'chowkart-api',
      chowieConfigured: Boolean(process.env.OPENAI_API_KEY),
      chowieModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    });
  });

  app.post('/api/chowie/chat', async (req: Request, res: Response) => {
    const openAiKey = process.env.OPENAI_API_KEY;
    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';

    if (!openAiKey) {
      res.status(503).json({
        error: 'OPENAI_API_KEY_MISSING',
        message:
          'Chowie is not connected yet because OPENAI_API_KEY is not configured on the server. Add OPENAI_API_KEY in your environment secrets to enable live AI conversations.',
      });
      return;
    }

    const ipKey = `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
    const now = Date.now();
    if (isRateLimited(ipKey, MAX_REQUESTS_PER_IP, now)) {
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'Chowie is getting a lot of questions from this network. Please wait a few minutes and try again.',
      });
      return;
    }

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({
        error: 'SIGN_IN_REQUIRED',
        message: 'Please sign in or create a free account to chat with Chowie.',
      });
      return;
    }

    const verifiedUser = await verifyFirebaseIdToken(token);
    if (!verifiedUser) {
      res.status(401).json({
        error: 'INVALID_AUTH_TOKEN',
        message: 'Your session could not be verified. Please sign in again.',
      });
      return;
    }

    if (isRateLimited(`uid:${verifiedUser.uid}`, MAX_REQUESTS_PER_USER, now)) {
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'You have sent Chowie a lot of messages in a short time. Please wait a few minutes and try again.',
      });
      return;
    }

    if (isDailyCapReached(now)) {
      res.status(503).json({
        error: 'DAILY_LIMIT_REACHED',
        message: 'Chowie has reached its daily limit. Please try again tomorrow.',
      });
      return;
    }

    const body = req.body as {
      messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
      context?: Record<string, unknown>;
    };

    const messages = Array.isArray(body?.messages) ? body.messages.slice(-14) : [];
    if (messages.length === 0) {
      res.status(400).json({ error: 'EMPTY_MESSAGES', message: 'Please enter a message for Chowie.' });
      return;
    }

    const sanitizedMessages = messages
      .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map((m) => ({
        role: m.role,
        content: m.content.slice(0, 4000),
      }));

    let context: Record<string, unknown> =
      body.context && typeof body.context === 'object' && !Array.isArray(body.context) ? body.context : {};
    if (JSON.stringify(context).length > MAX_CONTEXT_CHARS) {
      context = { note: 'Plan context was too large and has been omitted.' };
    }

    const systemPrompt = buildChowieSystemPrompt(context, true);

    try {
      const responsePayload: Record<string, unknown> = {
        model,
        instructions: systemPrompt,
        input: sanitizedMessages,
        temperature: 0.6,
        max_output_tokens: 900,
      };

      responsePayload.tools = CHOWIE_TOOLS;
      responsePayload.tool_choice = 'auto';

      const openAiRes = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openAiKey}`,
        },
        body: JSON.stringify(responsePayload),
      });

      if (!openAiRes.ok) {
        const errText = await openAiRes.text();
        console.error('OpenAI Responses API error:', openAiRes.status, errText);
        res.status(502).json({
          error: 'OPENAI_UPSTREAM_ERROR',
          message: 'Chowie had trouble reaching the AI service right now. Please try again in a moment.',
        });
        return;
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

      if (Array.isArray(data.output)) {
        for (const item of data.output) {
          if (item.type === 'message' && Array.isArray(item.content)) {
            for (const c of item.content) {
              if (c.type === 'output_text' && c.text && !replyText) {
                replyText += c.text;
              }
            }
          }
          if (item.type === 'function_call' && item.name && item.arguments) {
            try {
              const parsedArgs = JSON.parse(item.arguments) as Record<string, unknown>;
              proposedActions.push({
                id: item.call_id || `act_${Date.now()}_${proposedActions.length}`,
                type: item.name,
                payload: parsedArgs,
              });
            } catch {
              // ignore malformed tool arguments
            }
          }
        }
      }

      if (!replyText && proposedActions.length > 0) {
        replyText =
          'I have prepared a suggested update for your plan based on your budget and preferences. Review the proposed changes below and confirm if you want me to apply them.';
      }

      res.json({
        reply: replyText,
        proposedActions,
        model,
        authenticated: true,
      });
    } catch (err) {
      console.error('Chowie chat error:', err);
      res.status(500).json({
        error: 'CHOWIE_SERVER_ERROR',
        message: 'Something went wrong while talking to Chowie. Please retry.',
      });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ChowKart server running on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ChowKart server:', err);
  process.exit(1);
});
