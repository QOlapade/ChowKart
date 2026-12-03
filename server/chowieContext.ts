import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { groupStock, todayISO, type StockItem } from '../src/lib/kitchenStock.js';
import { affordableChoices, cheaperSwaps, planBalance, PLATE_LABEL } from '../src/lib/nutrition.js';
import { SAMPLE_MARKET_PRICES } from '../src/data/nigerianCatalog.js';
import type { DietType, MarketPrice } from '../src/types/chowkart.js';

/**
 * Everything Chowie knows about the user, loaded on the server from their own
 * account. The query runs with the user's own sign-in token, so the database
 * access rules only ever return that user's rows.
 */

export interface ChowieMemory {
  id: string;
  fact: string;
  category: string;
  createdAt: string;
}

export interface ChowieUserContext {
  data: Record<string, unknown>;
  memories: ChowieMemory[];
  recentConversation: Array<{ thread: string; role: string; text: string; when: string }>;
  safety: {
    dietType: DietType;
    allergies: string[];
    dislikes: string[];
  };
}

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function userScopedClient(accessToken: string): SupabaseClient | null {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

const naira = (n: unknown) => {
  const v = Math.round(Number(n) || 0);
  return `${v < 0 ? '-' : ''}₦${Math.abs(v).toLocaleString('en-NG')}`;
};
const clip = (s: unknown, n: number) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
const day = (ts: unknown) => (typeof ts === 'string' ? ts.slice(0, 10) : '');

export async function loadChowieContext(
  db: SupabaseClient,
  opts: { userId: string; activePlanId?: string | null; threadId?: string | null }
): Promise<ChowieUserContext> {
  const [profileRes, plansRes, stockRes, memRes, msgRes, threadsRes] = await Promise.all([
    db.from('profiles').select('*').eq('id', opts.userId).maybeSingle(),
    db
      .from('plans')
      .select('id,title,status,total_budget,duration_days,selected_days,household_adults,household_children,market_id,market_name,diet_type,allergies,dislikes,pantry_items,location_area,estimated_min_total,estimated_max_total,actual_spent_total,item_count,purchased_count,created_at,updated_at')
      .eq('user_id', opts.userId)
      .order('updated_at', { ascending: false })
      .limit(12),
    db.from('kitchen_stock').select('*').eq('user_id', opts.userId),
    db.from('chowie_memories').select('id,fact,category,created_at').eq('user_id', opts.userId).order('created_at'),
    db
      .from('chowie_messages')
      .select('thread_id,role,content,created_at')
      .eq('user_id', opts.userId)
      .order('created_at', { ascending: false })
      .limit(40),
    db.from('chowie_threads').select('id,title').eq('user_id', opts.userId),
  ]);

  for (const [label, res] of [
    ['profiles', profileRes],
    ['plans', plansRes],
    ['kitchen_stock', stockRes],
    ['chowie_memories', memRes],
    ['chowie_messages', msgRes],
    ['chowie_threads', threadsRes],
  ] as const) {
    if (res.error) console.error(`Chowie context query failed (${label}):`, res.error.code, res.error.message);
  }

  const profile = (profileRes.data || {}) as Row;
  const plans = (plansRes.data || []) as Row[];
  const activePlan =
    plans.find((p) => p.id === opts.activePlanId) || plans.find((p) => p.status === 'active') || plans[0] || null;

  let items: Row[] = [];
  let meals: Row[] = [];
  if (activePlan) {
    const [itemsRes, mealsRes] = await Promise.all([
      db.from('grocery_items').select('name,category,quantity,unit,unit_price_min,unit_price_max,line_total_min,line_total_max,is_purchased,actual_paid').eq('plan_id', activePlan.id),
      db.from('meals').select('day_index,day_label,period,name,servings,cooked_at,ingredients,needed_ingredients,pantry_ingredients').eq('plan_id', activePlan.id).order('day_index'),
    ]);
    if (itemsRes.error) console.error('Chowie context query failed (grocery_items):', itemsRes.error.code, itemsRes.error.message);
    if (mealsRes.error) console.error('Chowie context query failed (meals):', mealsRes.error.code, mealsRes.error.message);
    items = (itemsRes.data || []) as Row[];
    meals = (mealsRes.data || []) as Row[];
  }

  // Kitchen stock, grouped by food with status (expired / use soon / low / ok).
  const stock: StockItem[] = ((stockRes.data || []) as Row[]).map((r) => ({
    id: r.id,
    userId: r.user_id,
    itemName: r.item_name,
    category: r.category,
    quantity: Number(r.quantity),
    unit: r.unit,
    purchasedOn: r.purchased_on,
    expiresOn: r.expires_on,
    lowStockAt: r.low_stock_at,
    source: r.source,
    sourceRef: r.source_ref,
    notes: r.notes,
  }));
  const today = todayISO();
  const stockGroups = groupStock(stock, today).filter((g) => g.status !== 'empty');

  const spentOrPlanned = (p: Row) => ({
    title: p.title,
    status: p.status,
    created: day(p.created_at),
    budget: naira(p.total_budget),
    estimatedTotal: `${naira(p.estimated_min_total)}–${naira(p.estimated_max_total)}`,
    actuallySpent: Number(p.actual_spent_total) > 0 ? naira(p.actual_spent_total) : 'not recorded',
    itemsBought: `${p.purchased_count}/${p.item_count}`,
  });

  // Prices at the user's market: admin-entered real prices override sample rows by (marketId, foodItemName).
  const marketId = (activePlan?.market_id as string) || (profile.preferred_market_id as string) || '';
  let prices: MarketPrice[] = SAMPLE_MARKET_PRICES;
  if (marketId) {
    const { data: real, error: priceErr } = await db
      .from('market_prices')
      .select('*')
      .eq('market_id', marketId)
      .order('recorded_at', { ascending: false });
    if (priceErr) console.error('Chowie context query failed (market_prices):', priceErr.code, priceErr.message);
    if (real && real.length > 0) {
      const realMapped: MarketPrice[] = (real as Row[]).map((r) => ({
        id: r.id, marketId: r.market_id, marketName: r.market_name, locationArea: r.location_area,
        foodItemName: r.food_item_name, category: r.category, unit: r.unit, priceMin: Number(r.price_min),
        priceMax: Number(r.price_max), previousPriceAvg: r.previous_price_avg, priceTrend: r.price_trend,
        verificationStatus: r.verification_status, sourceLabel: r.source_label, recordedAt: r.recorded_at,
      }));
      const realKeys = new Set(realMapped.map((p) => `${p.marketId}::${p.foodItemName.toLowerCase()}`));
      prices = [
        ...realMapped,
        ...SAMPLE_MARKET_PRICES.filter((p) => !realKeys.has(`${p.marketId}::${p.foodItemName.toLowerCase()}`)),
      ];
    }
  }
  const diet = ((activePlan?.diet_type || profile.diet_type || 'none') as DietType);
  const allergies: string[] = Array.from(
    new Set([
      ...(((profile.allergies as string[]) || [])),
      ...(((activePlan?.allergies as string[]) || [])),
    ].map((s) => String(s).trim()).filter(Boolean))
  );
  const dislikes: string[] = Array.from(
    new Set([
      ...(((profile.dislikes as string[]) || [])),
      ...(((activePlan?.dislikes as string[]) || [])),
    ].map((s) => String(s).trim()).filter(Boolean))
  );

  // Balanced eating: the same check and swap list the app shows.
  const days = planBalance(
    meals.map((m) => ({ dayIndex: m.day_index, dayLabel: m.day_label, ingredients: (m.ingredients as string[]) || [] }))
  );
  const swaps = cheaperSwaps(
    items.map((g) => ({
      name: g.name, quantity: Number(g.quantity), unit: g.unit, lineTotalMin: Number(g.line_total_min),
      lineTotalMax: Number(g.line_total_max), isPurchased: Boolean(g.is_purchased),
    })),
    marketId, diet, allergies, dislikes, prices
  );
  const choices = affordableChoices(marketId, diet, allergies, dislikes, prices);

  const data: Record<string, unknown> = {
    today,
    profile: {
      name: profile.full_name || null,
      location: [profile.location_area, profile.location_city, profile.location_state].filter(Boolean).join(', ') || null,
      preferredMarket: profile.preferred_market_name || null,
      household: {
        adults: activePlan?.household_adults ?? profile.household_adults ?? null,
        children: activePlan?.household_children ?? profile.household_children ?? null,
      },
      usualBudget: profile.default_budget_ngn ? naira(profile.default_budget_ngn) : null,
      usualPlanLengthDays: profile.default_duration_days ?? null,
      dietType: diet,
      allergies,
      dislikes,
      alwaysInKitchen: (activePlan?.pantry_items as string[])?.length ? activePlan.pantry_items : (profile.pantry_items || []),
      foodNotes: profile.food_notes || '',
    },
    activePlan: activePlan
      ? {
          ...spentOrPlanned(activePlan),
          days: activePlan.selected_days,
          market: activePlan.market_name,
          area: activePlan.location_area,
          remainingAtMaxEstimate: naira(Number(activePlan.total_budget) - Number(activePlan.estimated_max_total)),
          groceryList: items.slice(0, 60).map((g) => ({
            item: g.name,
            qty: `${g.quantity} ${g.unit}`,
            unitPrice: `${naira(g.unit_price_min)}–${naira(g.unit_price_max)}`,
            price: `${naira(g.line_total_min)}–${naira(g.line_total_max)}`,
            bought: g.is_purchased ? (g.actual_paid != null ? `yes, paid ${naira(g.actual_paid)}` : 'yes') : 'no',
          })),
          meals: meals.slice(0, 42).map((m) => ({
            when: `${m.day_label} ${m.period}`,
            meal: m.name,
            servings: m.servings,
            cooked: Boolean(m.cooked_at),
            toBuy: m.needed_ingredients,
            fromKitchen: m.pantry_ingredients,
          })),
        }
      : null,
    otherPlans: plans.filter((p) => p.id !== activePlan?.id).slice(0, 8).map(spentOrPlanned),
    balancedEating: {
      rule: 'Every day: an energy food + a protein + vegetables or fruit. Swap within a group when money is tight.',
      planDays: days.map((d) => ({
        day: d.dayLabel,
        balanced: d.balanced,
        missing: d.missing.map((g) => PLATE_LABEL[g]),
      })),
      cheapestProteinsHere: choices.filter((c) => c.group === 'protein').map((c) => `${c.portion}: about ${naira(c.costPerPortion)}`),
      cheapestVegAndFruitHere: choices.filter((c) => c.group === 'vegFruit').map((c) => `${c.portion}: about ${naira(c.costPerPortion)}`),
      cheaperSwapsForThisList: swaps.slice(0, 5).map((s) => ({
        swap: `${s.fromItem} → ${s.quantity} ${s.unit} ${s.toItem}`,
        saves: `${naira(s.saveMin)}–${naira(s.saveMax)}`,
        why: s.why,
      })),
    },
    kitchenStock: stockGroups.slice(0, 60).map((g) => ({
      item: g.itemName,
      have: `${g.total} ${g.unit}`,
      status: g.status === 'expiring' ? 'use soon' : g.status === 'low' ? 'running low' : g.status,
      useBy: g.nextExpiry,
    })),
  };

  const memories: ChowieMemory[] = ((memRes.data || []) as Row[]).map((m) => ({
    id: m.id,
    fact: m.fact,
    category: m.category,
    createdAt: day(m.created_at),
  }));

  // Recent messages from the user's *other* chats, oldest first, for continuity.
  const titles = new Map(((threadsRes.data || []) as Row[]).map((t) => [t.id, t.title]));
  const recentConversation = ((msgRes.data || []) as Row[])
    .filter((m) => m.thread_id !== opts.threadId)
    .slice(0, 12)
    .reverse()
    .map((m) => ({
      thread: clip(titles.get(m.thread_id) || 'Earlier chat', 40),
      role: m.role,
      text: clip(m.content, 240),
      when: day(m.created_at),
    }));

  return { data, memories, recentConversation, safety: { dietType: diet, allergies, dislikes } };
}
