import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  FOOD_CATALOG,
  SAMPLE_MARKET_PRICES,
  SAMPLE_MEAL_TEMPLATES,
} from '../src/data/nigerianCatalog.js';
import {
  checkMealSafety,
  normalizeSafetyList,
  type SafetyProfile,
} from '../src/lib/dietarySafety.js';
import {
  HEALTH_DISCLAIMER,
  HEALTH_RULES,
  avoidingCondition,
  healthTips,
  savedHealthConditions,
} from '../src/lib/healthConditions.js';
import { groupStock, stockOnHand, todayISO, useFirstItems, type StockItem } from '../src/lib/kitchenStock.js';
import { chowieBudgetCheck } from '../src/lib/chowieBudget.js';
import { preferredCuisines } from '../src/lib/cuisines.js';
import { wantedMealPeriods } from '../src/lib/mealPeriods.js';
import { lineNeeds, mealCounts } from '../src/lib/listNeeds.js';
import {
  findBestMarketPrice,
  mergeMarketPrices,
  normalizeFoodKey,
} from '../src/lib/marketPrices.js';
import {
  affordableChoices,
  cheaperSwaps,
  FOOD_GROUPS,
  planBalance,
  PLATE_LABEL,
  type FoodGroup,
} from '../src/lib/nutrition.js';
import type {
  DietType,
  FoodCatalogItem,
  GroceryCategory,
  MarketPrice,
  MealIngredientSpec,
  MealPeriod,
  MealTemplate,
} from '../src/types/chowkart';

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

export interface ChowieCatalogContext {
  foods: FoodCatalogItem[];
  recipes: MealTemplate[];
}

export interface ChowieUserContext {
  data: Record<string, unknown>;
  memories: ChowieMemory[];
  recentConversation: Array<{ thread: string; role: string; text: string; when: string }>;
  safety: SafetyProfile;
  catalog?: ChowieCatalogContext;
}

type Row = Record<string, any>;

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

function mapDbCatalogFood(r: Row): FoodCatalogItem {
  const defaultUnit = String(r.default_unit || 'pieces');
  const supportedUnits = Array.isArray(r.supported_units) && r.supported_units.length > 0
    ? r.supported_units.map(String)
    : [defaultUnit];
  return {
    id: `db_${r.id}`,
    name: String(r.name || ''),
    localAliases: Array.isArray(r.local_aliases) ? r.local_aliases.map(String) : [],
    category: (r.category as GroceryCategory) || 'Other Essentials',
    defaultUnit,
    supportedUnits: supportedUnits.includes(defaultUnit) ? supportedUnits : [defaultUnit, ...supportedUnits],
    unitMultipliers: {
      [defaultUnit]: 1,
      ...((r.unit_multipliers && typeof r.unit_multipliers === 'object') ? r.unit_multipliers : {}),
    },
    allergenTags: Array.isArray(r.allergen_tags) ? r.allergen_tags.map(String) : [],
    dietaryExclusion: Array.isArray(r.dietary_exclusion) ? (r.dietary_exclusion as DietType[]) : [],
    shelfLifeDays: Number(r.shelf_life_days) || 7,
  };
}

function mapDbCatalogRecipe(r: Row): MealTemplate {
  const ingredients: MealIngredientSpec[] = Array.isArray(r.ingredients)
    ? r.ingredients.map((ing: Row) => ({
        itemName: String(ing.itemName || ing.item_name || ''),
        baseQty: Number(ing.baseQty ?? ing.base_qty ?? 0.25) || 0.25,
        unit: String(ing.unit || 'pieces'),
      }))
    : [];
  return {
    id: `db_${r.id}`,
    name: String(r.name || ''),
    periods: Array.isArray(r.periods) ? (r.periods as MealPeriod[]) : ['Lunch', 'Dinner'],
    baseServings: Math.max(1, Number(r.base_servings) || 1),
    ingredients,
    cookingSteps: Array.isArray(r.cooking_steps) ? r.cooking_steps.map(String) : [],
    dietTags: Array.isArray(r.diet_tags) ? (r.diet_tags as DietType[]) : ['none'],
    allergenTags: Array.isArray(r.allergen_tags) ? r.allergen_tags.map(String) : [],
    dislikeTags: Array.isArray(r.dislike_tags) ? r.dislike_tags.map(String) : [],
    budgetTier: (r.budget_tier as MealTemplate['budgetTier']) || 'moderate',
    prepMinutes: r.prep_minutes != null ? Number(r.prep_minutes) : undefined,
    batchFriendly: Boolean(r.batch_friendly),
  };
}

function mergeByName<T extends { name: string }>(core: readonly T[], extras: readonly T[]): T[] {
  const byName = new Map<string, T>();
  for (const item of core) byName.set(normalizeFoodKey(item.name), item);
  for (const item of extras) {
    const k = normalizeFoodKey(item.name);
    if (k) byName.set(k, item);
  }
  return [...byName.values()];
}

export async function loadChowieContext(
  db: SupabaseClient,
  opts: { userId: string; activePlanId?: string | null; threadId?: string | null }
): Promise<ChowieUserContext> {
  const [
    profileRes,
    plansRes,
    stockRes,
    memRes,
    msgRes,
    threadsRes,
    catalogFoodsRes,
    catalogRecipesRes,
  ] = await Promise.all([
    db.from('profiles').select('*').eq('id', opts.userId).maybeSingle(),
    db
      .from('plans')
      // All columns: newer ones (meal_periods, focus_mode) may not exist on every database yet,
      // and naming a missing column would fail the whole query.
      .select('*')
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
    db
      .from('catalog_foods')
      .select('id,owner_id,status,name,local_aliases,category,default_unit,supported_units,unit_multipliers,allergen_tags,dietary_exclusion,food_groups,shelf_life_days')
      .in('status', ['approved', 'private']),
    db
      .from('catalog_recipes')
      .select('id,owner_id,status,name,periods,base_servings,ingredients,cooking_steps,diet_tags,allergen_tags,dislike_tags,budget_tier,prep_minutes,batch_friendly')
      .in('status', ['approved', 'private']),
  ]);

  for (const [label, res] of [
    ['profiles', profileRes],
    ['plans', plansRes],
    ['kitchen_stock', stockRes],
    ['chowie_memories', memRes],
    ['chowie_messages', msgRes],
    ['chowie_threads', threadsRes],
    ['catalog_foods', catalogFoodsRes],
    ['catalog_recipes', catalogRecipesRes],
  ] as const) {
    if (res.error) console.error(`Chowie context query failed (${label}):`, res.error.code, res.error.message);
  }

  const dbFoodRows = ((catalogFoodsRes.data || []) as Row[]).filter(
    (r) => r.status === 'approved' || r.owner_id === opts.userId
  );
  const dbRecipeRows = ((catalogRecipesRes.data || []) as Row[]).filter(
    (r) => r.status === 'approved' || r.owner_id === opts.userId
  );
  const catalogFoods = mergeByName(FOOD_CATALOG, dbFoodRows.map(mapDbCatalogFood));
  const catalogRecipes = mergeByName(SAMPLE_MEAL_TEMPLATES, dbRecipeRows.map(mapDbCatalogRecipe));

  const foodGroups: Record<string, FoodGroup[]> = { ...FOOD_GROUPS };
  for (const r of dbFoodRows) {
    if (r.name && Array.isArray(r.food_groups)) {
      foodGroups[String(r.name)] = r.food_groups as FoodGroup[];
    }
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

  // The active plan's total comes from its grocery lines: the stored plan row can lag behind list edits.
  const listMin = items.reduce((sum, g) => sum + Number(g.line_total_min), 0);
  const listMax = items.reduce((sum, g) => sum + Number(g.line_total_max), 0);
  const spentOrPlanned = (p: Row) => ({
    title: p.title,
    status: p.status,
    created: day(p.created_at),
    budget: naira(p.total_budget),
    estimatedTotal:
      p.id === activePlan?.id
        ? `${naira(listMin)}–${naira(listMax)}`
        : `${naira(p.estimated_min_total)}–${naira(p.estimated_max_total)}`,
    actuallySpent: Number(p.actual_spent_total) > 0 ? naira(p.actual_spent_total) : 'not recorded',
    itemsBought: `${p.purchased_count}/${p.item_count}`,
  });

  // Live DB prices override sample rows by (marketId, foodItemName) using the
  // same canonical merge helper as the browser app.
  const marketId = (activePlan?.market_id as string) || (profile.preferred_market_id as string) || '';
  const { data: realPricesData, error: priceErr } = await db
    .from('market_prices')
    .select('*')
    .order('recorded_at', { ascending: false });
  if (priceErr) console.error('Chowie context query failed (market_prices):', priceErr.code, priceErr.message);

  const realMapped: MarketPrice[] = ((realPricesData || []) as Row[]).map((r) => ({
    id: r.id,
    marketId: r.market_id,
    marketName: r.market_name,
    locationArea: r.location_area,
    foodItemName: r.food_item_name,
    category: r.category,
    unit: r.unit,
    priceMin: Number(r.price_min),
    priceMax: Number(r.price_max),
    previousPriceAvg: r.previous_price_avg != null ? Number(r.previous_price_avg) : null,
    priceTrend: r.price_trend,
    verificationStatus: r.verification_status,
    sourceLabel: r.source_label,
    recordedAt: r.recorded_at,
  }));
  const prices = mergeMarketPrices(SAMPLE_MARKET_PRICES, realMapped);

  const diet = ((activePlan?.diet_type || profile.diet_type || 'none') as DietType);
  const allergies = normalizeSafetyList([
    ...(((profile.allergies as string[]) || [])),
    ...(((activePlan?.allergies as string[]) || [])),
  ]);
  const dislikes = normalizeSafetyList([
    ...(((profile.dislikes as string[]) || [])),
    ...(((activePlan?.dislikes as string[]) || [])),
  ]);
  const pantryItems = Array.from(
    new Set(
      [
        ...(((profile.pantry_items as string[]) || [])),
        ...(((activePlan?.pantry_items as string[]) || [])),
      ]
        .map((s) => String(s).trim())
        .filter(Boolean)
    )
  );
  const healthConditions = savedHealthConditions({
    healthConditions: Array.isArray(profile.health_conditions) ? (profile.health_conditions as string[]) : [],
  });
  const safety: SafetyProfile = { dietType: diet, allergies, dislikes, healthConditions };

  // Safe recipes from the user's full catalogue (core + starter + personal) grouped by period.
  const safeRecipes = catalogRecipes.filter((tpl) => checkMealSafety(tpl, safety, catalogFoods).safe);
  const safeMealsByPeriod = {
    Breakfast: safeRecipes.filter((r) => r.periods.includes('Breakfast')).map((r) => r.name).slice(0, 20),
    Lunch: safeRecipes.filter((r) => r.periods.includes('Lunch')).map((r) => r.name).slice(0, 25),
    Dinner: safeRecipes.filter((r) => r.periods.includes('Dinner')).map((r) => r.name).slice(0, 25),
  };

  // Balanced eating: the same check and swap list the app shows, using full DB food groups.
  const needs = lineNeeds(
    items.map((g) => ({ name: g.name, quantity: Number(g.quantity), unit: g.unit })),
    meals.map((m) => ({ name: m.name, servings: Number(m.servings) })),
    catalogRecipes,
    stock,
    today
  );
  const days = planBalance(
    meals.map((m) => ({ dayIndex: m.day_index, dayLabel: m.day_label, ingredients: (m.ingredients as string[]) || [] })),
    foodGroups
  );
  const swaps = cheaperSwaps(
    items.map((g) => ({
      name: g.name,
      quantity: Number(g.quantity),
      unit: g.unit,
      lineTotalMin: Number(g.line_total_min),
      lineTotalMax: Number(g.line_total_max),
      isPurchased: Boolean(g.is_purchased),
    })),
    marketId,
    diet,
    allergies,
    dislikes,
    prices
  ).filter((sw) => !avoidingCondition([sw.toItem], healthConditions));
  const choices = affordableChoices(marketId, diet, allergies, dislikes, prices).filter(
    (c) => !avoidingCondition([c.itemName], healthConditions)
  );

  // The planner's own budget figures for the active plan (or the usual budget when there is none),
  // so Chowie quotes the same floor and covered days as the planner instead of its own sums.
  const planDays = Number(activePlan?.duration_days ?? profile.default_duration_days ?? 7);
  const planStock = activePlan ? stock.filter((s) => !String(s.sourceRef || '').startsWith(`${activePlan.id}:`)) : stock;
  const check = chowieBudgetCheck(
    {
      totalBudget: Number(activePlan?.total_budget ?? profile.default_budget_ngn ?? 0),
      durationDays: planDays,
      selectedDays: Array.isArray(activePlan?.selected_days) ? (activePlan.selected_days as string[]) : undefined,
      householdAdults: Number(activePlan?.household_adults ?? profile.household_adults ?? 1) || 1,
      householdChildren: Number(activePlan?.household_children ?? profile.household_children ?? 0) || 0,
      householdChildAges: Array.isArray(profile.household_child_ages) ? (profile.household_child_ages as number[]) : [],
      marketId,
      dietType: diet,
      allergies,
      dislikes,
      pantryItems,
      stockOnHand: stockOnHand(planStock, today),
      useFirst: useFirstItems(planStock, undefined, today),
      preferCuisines: preferredCuisines({
        homeCuisines: Array.isArray(profile.home_cuisines) ? (profile.home_cuisines as string[]) : [],
        includeHomeCuisines: Boolean(profile.include_home_cuisines),
      }),
      healthConditions,
      mealPeriods: wantedMealPeriods(activePlan?.meal_periods as string[] | undefined),
      focusMode: activePlan?.focus_mode,
      cookingStyle: activePlan?.cooking_style,
    },
    prices
  );
  const budgetCheck = check
    ? {
        for: activePlan ? 'the active plan' : 'their usual budget (no active plan)',
        budget: naira(check.budget),
        days: check.days,
        mealsEachDay: check.mealsEachDay,
        needsAtLeast: naira(check.floor),
        coversAllDays: check.coversAllDays,
        daysThisBudgetCovers: check.fittedDays,
        shortBy: check.shortBy > 0 ? naira(check.shortBy) : null,
        note:
          "These are the planner's own figures (cheapest varied plan for these days, meals and household at the top of the sample price range). Quote them as they are; never work out a floor or covered days yourself.",
      }
    : null;

  const data: Record<string, unknown> = {
    today,
    budgetCheck,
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
      healthConditions:
        healthConditions.length > 0
          ? {
              conditions: healthConditions.map((c) => HEALTH_RULES[c].label),
              avoid: [...new Set(healthConditions.flatMap((c) => HEALTH_RULES[c].avoid))],
              limit: [...new Set(healthConditions.flatMap((c) => HEALTH_RULES[c].limit))],
              tips: healthTips(healthConditions),
              note: HEALTH_DISCLAIMER,
            }
          : null,
      alwaysInKitchen: pantryItems,
      foodNotes: profile.food_notes || '',
    },
    activePlan: activePlan
      ? {
          ...spentOrPlanned(activePlan),
          days: activePlan.selected_days,
          market: activePlan.market_name,
          area: activePlan.location_area,
          remainingAtMaxEstimate: naira(Number(activePlan.total_budget) - listMax),
          groceryListNote:
            'qty is what is still to BUY: the list is already net of kitchenStock. needed is what all the plan meals use, inKitchen is stock at home, shortBy is what the list still lacks (0 = covered). Never cut an item below needed minus inKitchen.',
          groceryList: items.slice(0, 60).map((g) => {
            const need = needs.get(g.name);
            const livePrice = findBestMarketPrice(String(g.name || ''), marketId, String(g.unit || ''), prices);
            return {
              item: g.name,
              qty: `${g.quantity} ${g.unit}`,
              ...(need ? { needed: `${need.needed} ${g.unit}`, inKitchen: `${need.inKitchen} ${g.unit}`, shortBy: need.shortBy } : {}),
              unitPrice: `${naira(g.unit_price_min)}–${naira(g.unit_price_max)}`,
              price: `${naira(g.line_total_min)}–${naira(g.line_total_max)}`,
              priceSource: livePrice?.verificationStatus || 'Sample Price',
              priceDate: livePrice?.recordedAt || null,
              bought: g.is_purchased ? (g.actual_paid != null ? `yes, paid ${naira(g.actual_paid)}` : 'yes') : 'no',
            };
          }),
          mealsInPlan: meals.length,
          mealCounts: mealCounts(meals.map((m) => ({ name: m.name }))),
          mealsListedDays: 'first 14 days below; mealCounts covers every day',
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
    availableSafeMeals: safeMealsByPeriod,
    otherPlans: plans.filter((p) => p.id !== activePlan?.id).slice(0, 8).map(spentOrPlanned),
    balancedEating: {
      rule: 'Every day: an energy food + a protein + vegetables or fruit. Swap within a group when money is tight.',
      planDays: days.map((d) => ({
        day: d.dayLabel,
        balanced: d.balanced,
        missing: d.missing.map((g) => PLATE_LABEL[g]),
      })),
      cheapestEnergyHere: choices.filter((c) => c.group === 'energy').map((c) => `${c.portion}: about ${naira(c.costPerPortion)}`),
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

  return {
    data,
    memories,
    recentConversation,
    safety,
    catalog: { foods: catalogFoods, recipes: catalogRecipes },
  };
}
