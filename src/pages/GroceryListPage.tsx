import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Download,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Share2,
  ShoppingBasket,
  Trash2,
} from 'lucide-react';
import { FOOD_CATALOG, SAMPLE_MEAL_TEMPLATES } from '../data/nigerianCatalog';
import { getSupportedUnitsForItem, usePlan } from '../context/PlanContext';
import { useStock } from '../context/StockContext';
import { todayISO } from '../lib/kitchenStock';
import { listCoverage } from '../lib/listNeeds';
import { listSpend } from '../lib/listSpend';
import { CheaperSwapsCard } from '../components/BalancedEating';
import { BlurCommitFigureInput, FigureInput } from '../components/FigureInput.js';
import { useFigureInput } from '../hooks/useFigureInput.js';
import { FIGURE_LIMITS } from '../lib/figureInput.js';
import { formatNaira, formatQty, formatUnit, lookupItemPrice, qtyStep, recalculateGroceryTotals } from '../lib/plannerEngine';
import type { GroceryCategory, GroceryItem } from '../types/chowkart';

const CATEGORIES: Array<'All' | GroceryCategory> = [
  'All',
  'Grains & Staples',
  'Vegetables',
  'Proteins',
  'Oils & Seasonings',
  'Fruits',
  'Other Essentials',
];

export const GroceryListPage: React.FC = () => {
  const {
    activePlan,
    groceryItems,
    loadingPlan,
    canUndo,
    undoLabel,
    updateGroceryItem,
    addCustomGroceryItem,
    removeGroceryItem,
    replaceGroceryItem,
    undoLastGroceryAction,
    toggleMarketPurchase,
    meals,
    planNotice,
    marketPrices,
  } = usePlan();
  const { stock } = useStock();
  const coverage = useMemo(
    () => listCoverage(groceryItems, meals, SAMPLE_MEAL_TEMPLATES, activePlan?.pantryItems || [], stock, todayISO()),
    [groceryItems, meals, activePlan?.pantryItems, stock]
  );

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'All' | GroceryCategory>('All');
  const [showAddModal, setShowAddModal] = useState(false);
  const [replaceTarget, setReplaceTarget] = useState<GroceryItem | null>(null);
  const [shareToast, setShareToast] = useState<string | null>(null);

  // Add Custom Item Form
  const [customName, setCustomName] = useState('');
  const [customCategory, setCustomCategory] = useState<GroceryCategory>('Grains & Staples');
  const [customUnit, setCustomUnit] = useState('derica');
  const customQty = useFigureInput({ initial: 1, ...FIGURE_LIMITS.groceryQuantity, noun: 'Quantity' });
  const customPriceMin = useFigureInput({ initial: 500, ...FIGURE_LIMITS.priceNgn, noun: 'Min price' });
  const customPriceMax = useFigureInput({ initial: 800, ...FIGURE_LIMITS.priceNgn, noun: 'Max price' });

  // Replace Item Form
  const [repName, setRepName] = useState('');
  const [repCatalogId, setRepCatalogId] = useState('');
  const [repQuery, setRepQuery] = useState('');
  const [repUnit, setRepUnit] = useState('pieces');
  const repQty = useFigureInput({ initial: 1, ...FIGURE_LIMITS.groceryQuantity, noun: 'Quantity' });
  const repMin = useFigureInput({ initial: 500, ...FIGURE_LIMITS.priceNgn, noun: 'Min price' });
  const repMax = useFigureInput({ initial: 800, ...FIGURE_LIMITS.priceNgn, noun: 'Max price' });

  const totals = useMemo(() => {
    if (!activePlan) return null;
    return recalculateGroceryTotals(groceryItems, activePlan.totalBudget);
  }, [activePlan, groceryItems]);
  const spend = useMemo(
    () => (activePlan ? listSpend(groceryItems, activePlan.totalBudget) : null),
    [activePlan, groceryItems]
  );

  // A food ChowKart knows fills in its usual unit, category and this market's price.
  const catalogFood = (name: string) => {
    const key = name.trim().toLowerCase();
    return key ? FOOD_CATALOG.find((f) => f.name.toLowerCase() === key || f.localAliases.some((a) => a.toLowerCase() === key)) : undefined;
  };
  const fillCustomPrice = (foodName: string, unit: string) => {
    if (!activePlan) return;
    const price = lookupItemPrice(foodName, activePlan.marketId, unit, marketPrices);
    customPriceMin.reset(price.unitPriceMin);
    customPriceMax.reset(Math.max(price.unitPriceMin, price.unitPriceMax));
  };
  const handleCustomNameChange = (name: string) => {
    setCustomName(name);
    const food = catalogFood(name);
    if (!food) return;
    setCustomCategory(food.category);
    setCustomUnit(food.defaultUnit);
    fillCustomPrice(food.name, food.defaultUnit);
  };
  const handleCustomUnitChange = (unit: string) => {
    setCustomUnit(unit);
    const food = catalogFood(customName);
    if (food) fillCustomPrice(food.name, unit);
  };
  // How far over the budget the list would go with this item added, at the top of its price range.
  const customOverBudget =
    activePlan && totals && customQty.value && customPriceMax.value
      ? totals.estimatedMaxTotal + Math.round(customQty.value * customPriceMax.value) - activePlan.totalBudget
      : 0;

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return groceryItems.filter((item) => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.category.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [groceryItems, search, selectedCategory]);

  const groupedItems = useMemo(() => {
    const map = new Map<string, GroceryItem[]>();
    for (const item of filteredItems) {
      const list = map.get(item.category) || [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, [filteredItems]);

  const replacementChoices = useMemo(() => {
    const q = repQuery.trim().toLowerCase();
    const currentName = replaceTarget?.name.toLowerCase();
    const items = FOOD_CATALOG.filter((food) => {
      if (currentName && food.name.toLowerCase() === currentName) return false;
      if (!q) return true;
      return (
        food.name.toLowerCase().includes(q) ||
        food.category.toLowerCase().includes(q) ||
        food.localAliases.some((alias) => alias.toLowerCase().includes(q))
      );
    });
    const category = replaceTarget?.category;
    const sameCategory = category ? items.filter((food) => food.category === category) : [];
    const otherItems = category ? items.filter((food) => food.category !== category) : items;
    return { sameCategory, otherItems };
  }, [repQuery, replaceTarget]);

  if (loadingPlan) {
    return (
      <div className="ck-panel rounded-3xl p-8 animate-pulse space-y-4">
        <div className="h-7 w-56 bg-[var(--ck-surface-alt)] rounded-lg" />
        <div className="h-28 w-full bg-[var(--ck-surface-alt)] rounded-2xl" />
      </div>
    );
  }

  if (!activePlan || !totals) {
    return (
      <div className="ck-panel rounded-3xl p-10 text-center space-y-5 max-w-xl mx-auto mt-6">
        <p className="text-xs font-semibold text-[var(--ck-primary)]">Market Ledger</p>
        <h1 className="font-editorial text-3xl font-bold">Your grocery basket is waiting</h1>
        <p className="text-sm text-[var(--ck-text-muted)] max-w-md mx-auto leading-relaxed">
          Create a budget plan first and ChowKart will calculate local Nigerian units — dericas, mudus, tubers, and bunches — tuned to your market.
        </p>
        <Link
          to="/planner"
          className="ck-btn-lift inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[46px]"
        >
          <Plus className="w-4 h-4" />
          <span>Start a Budget Plan</span>
        </Link>
      </div>
    );
  }

  const handleShare = async () => {
    const { formatGroceryListForShare } = await import('../lib/exportImage');
    const text = formatGroceryListForShare(activePlan, groceryItems);
    if (navigator.share) {
      try {
        await navigator.share({ title: activePlan.title, text });
        return;
      } catch {
        // fallback to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setShareToast('Grocery list copied — paste it directly into WhatsApp or SMS.');
      setTimeout(() => setShareToast(null), 4000);
    } catch {
      setShareToast('Unable to copy automatically. Use WhatsApp, Save Image, or Print.');
    }
  };

  const handleWhatsAppShare = async () => {
    const { buildWhatsAppShareUrl, formatGroceryListForShare } = await import('../lib/exportImage');
    const text = formatGroceryListForShare(activePlan, groceryItems);
    window.open(buildWhatsAppShareUrl(text), '_blank', 'noopener,noreferrer');
  };

  const handleSaveImage = async () => {
    const { downloadGroceryListImage } = await import('../lib/exportImage');
    downloadGroceryListImage(activePlan, groceryItems);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) return;
    const qtyOk = customQty.submit();
    const minOk = customPriceMin.submit();
    const maxOk = customPriceMax.submit();
    if (!qtyOk || !minOk || !maxOk) return;
    await addCustomGroceryItem({
      name: customName.trim(),
      category: customCategory,
      quantity: customQty.value!,
      unit: customUnit.trim() || 'pieces',
      unitPriceMin: customPriceMin.value!,
      unitPriceMax: customPriceMax.value!,
    });
    setCustomName('');
    customQty.reset(1);
    customPriceMin.reset(500);
    customPriceMax.reset(800);
    setShowAddModal(false);
  };

  const handleReplaceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const selected = FOOD_CATALOG.find((food) => food.id === repCatalogId);
    if (!replaceTarget || !selected) return;
    const qtyOk = repQty.submit();
    const minOk = repMin.submit();
    const maxOk = repMax.submit();
    if (!qtyOk || !minOk || !maxOk) return;
    await replaceGroceryItem(replaceTarget.id, {
      name: selected.name,
      category: selected.category,
      quantity: repQty.value!,
      unit: repUnit,
      unitPriceMin: repMin.value!,
      unitPriceMax: repMax.value!,
    });
    setRepCatalogId('');
    setRepQuery('');
    setReplaceTarget(null);
  };

  const progressPct = groceryItems.length > 0 ? Math.round((totals.purchasedCount / groceryItems.length) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Atelier Header */}
      {coverage.unresolvedMeals.length > 0 && (
        <p role="alert" className="rounded-2xl border border-[var(--ck-danger)] p-3 text-xs font-medium text-[var(--ck-danger)]">
          This list is not complete: {coverage.unresolvedMeals.join(', ')} is no longer in the recipe catalogue, so its ingredients are not counted. Swap the meal or regenerate the plan.
        </p>
      )}

      {planNotice && (
        <p role="status" className="rounded-2xl border border-[var(--ck-border)] p-3 text-xs font-medium text-[var(--ck-text)]">
          {planNotice}
        </p>
      )}

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[var(--ck-text-muted)]">
            {activePlan.marketName} · {activePlan.locationArea} · {groceryItems.length} items
          </p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold tracking-tight">
            {activePlan.title}
          </h1>
        </div>

        <div className="no-print flex flex-wrap gap-2">
          <Link
            to="/market-mode"
            className="ck-btn-lift inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--ck-accent)] text-[var(--ck-accent-fg)] text-xs font-semibold min-h-[42px] whitespace-nowrap shrink-0"
          >
            <ShoppingBasket className="w-4 h-4" />
            <span>Enter Market Mode</span>
          </Link>
          <button
            type="button"
            onClick={() => void handleWhatsAppShare()}
            className="ck-btn-lift inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--ck-primary)]/40 bg-[var(--ck-success-bg)] text-[var(--ck-success-text)] text-xs font-semibold min-h-[42px] whitespace-nowrap shrink-0"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>WhatsApp</span>
          </button>
          <button
            type="button"
            onClick={() => void handleShare()}
            className="ck-btn-lift inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] text-xs font-semibold min-h-[42px] whitespace-nowrap shrink-0"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Copy / Share</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSaveImage()}
            className="ck-btn-lift inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] text-xs font-semibold min-h-[42px] whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Save Image</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="ck-btn-lift inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] text-xs font-semibold min-h-[42px] whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {shareToast && (
        <div
          role="status"
          className="rounded-2xl border border-[var(--ck-primary)] px-4 py-3 text-xs font-medium"
          style={{ backgroundColor: 'var(--ck-success-bg)', color: 'var(--ck-success-text)' }}
        >
          {shareToast}
        </div>
      )}

      {/* Naira Market Ledger Summary */}
      <section className="ck-panel rounded-3xl overflow-hidden">
        <div className="ck-woven-rule" />
        <div className="p-5 sm:p-6 space-y-5">
          {spend && (
            <div className="space-y-2" aria-live="polite">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-medium text-[var(--ck-text-muted)]">Spent</p>
                  <p className="font-mono-num text-xl font-bold mt-1">
                    {formatNaira(spend.spent)}{' '}
                    <span className="text-sm font-medium text-[var(--ck-text-muted)]">of {formatNaira(activePlan.totalBudget)}</span>
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-medium text-[var(--ck-text-muted)]">Cash left</p>
                  <p
                    className="font-mono-num text-xl font-bold mt-1"
                    style={{ color: spend.cashLeft < 0 ? 'var(--ck-danger)' : 'var(--ck-primary)' }}
                  >
                    {formatNaira(spend.cashLeft)}
                  </p>
                </div>
              </div>
              <div
                className="h-3 w-full rounded-full bg-[var(--ck-border)] overflow-hidden flex"
                role="img"
                aria-label={`Spent ${formatNaira(spend.spent)} of ${formatNaira(activePlan.totalBudget)}; ${formatNaira(spend.toBuyMin)} to ${formatNaira(spend.toBuyMax)} still to buy`}
              >
                <div className="h-full bg-[var(--ck-primary)]" style={{ width: `${spend.spentPct}%` }} />
                <div
                  className="h-full"
                  style={{
                    width: `${spend.toBuyPct}%`,
                    backgroundColor: spend.overBy > 0 ? 'var(--ck-danger)' : 'var(--ck-primary)',
                    opacity: 0.35,
                  }}
                />
              </div>
              <p className="text-xs text-[var(--ck-text-muted)]">
                {spend.toBuyMax > 0
                  ? `Still to buy: ${formatNaira(spend.toBuyMin)}–${formatNaira(spend.toBuyMax)}.`
                  : 'Everything on the list is bought.'}
                {spend.overBy > 0 && (
                  <span className="text-[var(--ck-danger)] font-medium">
                    {' '}At the top of the price range you could go {formatNaira(spend.overBy)} over budget.
                  </span>
                )}
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--ck-border)]">
            <div className="pt-2 lg:pt-0">
              <p className="text-xs font-medium text-[var(--ck-text-muted)]">Total Budget</p>
              <p className="font-mono-num text-xl font-bold mt-1">{formatNaira(activePlan.totalBudget)}</p>
            </div>
            <div className="pt-2 lg:pt-0 lg:pl-4">
              <p className="text-xs font-medium text-[var(--ck-text-muted)]">Est. Minimum</p>
              <p className="font-mono-num text-lg font-bold mt-1">{formatNaira(totals.estimatedMinTotal)}</p>
            </div>
            <div className="pt-2 lg:pt-0 lg:pl-4">
              <p className="text-xs font-medium text-[var(--ck-text-muted)]">Est. Maximum</p>
              <p className="font-mono-num text-lg font-bold mt-1">{formatNaira(totals.estimatedMaxTotal)}</p>
            </div>
            <div className="pt-2 lg:pt-0 lg:pl-4">
              <p className="text-xs font-medium text-[var(--ck-text-muted)]">Buffer at Min Est.</p>
              <p className="font-mono-num text-lg font-bold mt-1 text-[var(--ck-text)]">
                {formatNaira(totals.remainingAtMinEstimate)}
              </p>
            </div>
            <div className="pt-2 lg:pt-0 lg:pl-4 col-span-2 lg:col-span-1">
              <p className="text-xs font-medium text-[var(--ck-text-muted)]">Buffer at Max Est.</p>
              <p
                className="font-mono-num text-lg font-bold mt-1"
                style={{
                  color: totals.remainingAtMaxEstimate < 0 ? 'var(--ck-danger)' : 'var(--ck-primary)',
                }}
              >
                {formatNaira(totals.remainingAtMaxEstimate)}
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--ck-border)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--ck-text-muted)]">
            <span>
              Sample price bands represent typical market ranges and may vary by stall. Bargain toward the lower bound.
            </span>
            <div className="flex items-center gap-3 font-mono-num font-semibold text-[var(--ck-text)]">
              <span>{progressPct}% packed</span>
              <span>·</span>
              <span>
                {totals.purchasedCount} / {groceryItems.length} bought · Paid: {formatNaira(totals.actualSpentTotal)}
              </span>
            </div>
          </div>
        </div>
      </section>

      <CheaperSwapsCard />

      {/* Search, Undo & Add Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[var(--ck-text-muted)] absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by item or aisle…"
            className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] pl-10 pr-4 py-2.5 text-sm min-h-[44px] focus:outline-none focus:border-[var(--ck-primary)]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canUndo && (
            <button
              type="button"
              onClick={() => void undoLastGroceryAction()}
              className="ck-btn-lift inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] text-xs font-semibold min-h-[44px] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Undo{undoLabel ? `: ${undoLabel}` : ''}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="ck-btn-lift inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-xs font-semibold min-h-[44px] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Add Item</span>
          </button>
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="no-print flex items-center gap-2 overflow-x-auto pb-1">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setSelectedCategory(cat)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 min-h-[40px] border transition-colors ${
              selectedCategory === cat
                ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] border-[var(--ck-primary)]'
                : 'bg-[var(--ck-surface)] border-[var(--ck-border)] text-[var(--ck-text-muted)] hover:text-[var(--ck-text)]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Grouped Market Ledger */}
      <div className="space-y-6">
        {groupedItems.length === 0 ? (
          <div className="ck-panel rounded-3xl p-8 text-center text-sm text-[var(--ck-text-muted)] space-y-3">
            {groceryItems.length === 0 && meals.length > 0 ? (
              <>
                <p>Your grocery list is empty. Filling it again uses the meals already in your timetable — it does not change those meals.</p>
                <p>
                  To apply a new home cuisine choice, open{' '}
                  <Link to="/meals" className="font-semibold text-[var(--ck-primary)] underline">
                    Meals
                  </Link>{' '}
                  and tap Regenerate Full Plan, or make a new plan in the Planner.
                </p>
              </>
            ) : groceryItems.length === 0 ? (
              <p>
                No grocery items yet.{' '}
                <Link to="/planner" className="font-semibold text-[var(--ck-primary)] underline">
                  Start a budget plan
                </Link>
                .
              </p>
            ) : (
              <p>No items match your current filter.</p>
            )}
          </div>
        ) : (
          groupedItems.map(([category, items]) => (
            <section key={category} className="space-y-2.5">
              <div className="flex items-baseline justify-between px-1">
                <h2 className="font-editorial text-lg font-bold text-[var(--ck-text)]">
                  {category}
                </h2>
                <span className="text-xs font-mono-num text-[var(--ck-text-muted)]">
                  {items.length} item{items.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="ck-panel rounded-3xl divide-y divide-[var(--ck-border)] overflow-hidden">
                {items.map((item) => {
                  const units = getSupportedUnitsForItem(item.name);
                  return (
                    <div
                      key={item.id}
                      className={`p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors ${
                        item.isPurchased ? 'bg-[var(--ck-surface-alt)]/55' : 'hover:bg-[var(--ck-bg)]/45'
                      }`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <button
                          type="button"
                          onClick={() =>
                            void toggleMarketPurchase(
                              item.id,
                              !item.isPurchased,
                              !item.isPurchased ? item.actualPaid : null
                            )
                          }
                          aria-label={item.isPurchased ? `Unmark ${item.name}` : `Mark ${item.name} purchased`}
                          className={`mt-0.5 w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                            item.isPurchased
                              ? 'bg-[var(--ck-primary)] border-[var(--ck-primary)] text-white'
                              : 'border-[var(--ck-border-strong)] bg-[var(--ck-bg)] hover:border-[var(--ck-primary)]'
                          }`}
                        >
                          {item.isPurchased && <Check className="w-4 h-4" />}
                        </button>

                        <div className="min-w-0 space-y-1">
                          <span
                            className={`block font-semibold text-sm sm:text-base ${
                              item.isPurchased ? 'line-through text-[var(--ck-text-muted)]' : 'text-[var(--ck-text)]'
                            }`}
                          >
                            {item.name}
                          </span>
                          <p className="text-xs text-[var(--ck-text-muted)]">
                            {item.priceSource} · Updated {item.priceUpdatedAt} ·{' '}
                            <span className="font-mono-num">
                              {formatNaira(item.unitPriceMin)}–{formatNaira(item.unitPriceMax)}/{formatUnit(1, item.unit)}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between md:justify-end gap-3">
                        {/* Quantity & Unit Controls */}
                        <div className="no-print flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              void updateGroceryItem(
                                item.id,
                                { quantity: Math.max(qtyStep(item.unit), Number((item.quantity - qtyStep(item.unit)).toFixed(2))) },
                                `Updated ${item.name}`
                              )
                            }
                            aria-label={`Decrease quantity for ${item.name}`}
                            className="w-9 h-9 rounded-lg border border-[var(--ck-border)] bg-[var(--ck-bg)] font-bold text-sm hover:border-[var(--ck-border-strong)]"
                          >
                            −
                          </button>
                          <span className="font-mono-num text-sm font-semibold w-10 text-center">
                            {formatQty(item.quantity)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void updateGroceryItem(
                                item.id,
                                { quantity: Number((item.quantity + qtyStep(item.unit)).toFixed(2)) },
                                `Updated ${item.name}`
                              )
                            }
                            aria-label={`Increase quantity for ${item.name}`}
                            className="w-9 h-9 rounded-lg border border-[var(--ck-border)] bg-[var(--ck-bg)] font-bold text-sm hover:border-[var(--ck-border-strong)]"
                          >
                            +
                          </button>

                          <select
                            aria-label={`Unit for ${item.name}`}
                            value={item.unit}
                            onChange={(e) =>
                              void updateGroceryItem(
                                item.id,
                                { unit: e.target.value },
                                `Changed unit for ${item.name}`
                              )
                            }
                            className="rounded-lg border border-[var(--ck-border)] bg-[var(--ck-bg)] px-2.5 py-1.5 text-xs min-h-[36px]"
                          >
                            {Array.from(new Set([item.unit, ...units])).map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Line Total */}
                        <div className="text-right min-w-[122px]">
                          <p className="font-mono-num text-sm font-bold">
                            {formatNaira(item.lineTotalMin)}–{formatNaira(item.lineTotalMax)}
                          </p>
                          {item.isPurchased && (
                            <div className="no-print mt-1 flex items-center justify-end gap-1">
                              <span className="text-[11px] text-[var(--ck-text-muted)]">Paid ₦</span>
                              <BlurCommitFigureInput
                                id={`paid-${item.id}`}
                                initial={item.actualPaid ?? ''}
                                limits={FIGURE_LIMITS.paidNgn}
                                noun="Amount paid"
                                placeholder="0"
                                aria-label="Amount paid"
                                className="w-20 rounded-md border border-[var(--ck-border)] bg-[var(--ck-surface)] px-1.5 py-0.5 text-xs font-mono-num text-right"
                                onCommit={(val) => {
                                  void toggleMarketPurchase(item.id, true, val);
                                }}
                              />
                            </div>
                          )}
                        </div>

                        {/* Replace & Remove */}
                        <div className="no-print flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setReplaceTarget(item);
                              setRepName('');
                              setRepCatalogId('');
                              setRepQuery('');
                              repQty.reset(item.quantity);
                              setRepUnit(item.unit);
                              repMin.reset(item.unitPriceMin);
                              repMax.reset(item.unitPriceMax);
                            }}
                            className="px-3 py-1.5 rounded-lg border border-[var(--ck-border)] text-xs font-medium hover:bg-[var(--ck-surface-alt)] min-h-[36px]"
                          >
                            Replace
                          </button>
                          <button
                            type="button"
                            onClick={() => void removeGroceryItem(item.id)}
                            aria-label={`Remove ${item.name}`}
                            className="w-9 h-9 rounded-lg border border-[var(--ck-border)] flex items-center justify-center text-[var(--ck-danger)] hover:bg-[var(--ck-danger-bg)]"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>

      {/* Add Custom Item Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <form
            onSubmit={handleAddSubmit}
            className="ck-panel w-full max-w-md rounded-3xl p-6 space-y-4"
          >
            <h3 className="font-editorial text-xl font-bold">Add Custom Grocery Item</h3>

            <div>
              <label className="block text-xs font-semibold mb-1">Item Name</label>
              <input
                type="text"
                required
                value={customName}
                onChange={(e) => handleCustomNameChange(e.target.value)}
                placeholder="e.g. Locust Beans (Iru)"
                list="nigerian-food-suggestions"
                className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] px-3.5 py-2.5 text-sm min-h-[44px]"
              />
              <datalist id="nigerian-food-suggestions">
                {FOOD_CATALOG.map((f) => (
                  <option key={f.id} value={f.name} />
                ))}
              </datalist>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Category</label>
                <select
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value as GroceryCategory)}
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] px-3 py-2 text-sm min-h-[42px]"
                >
                  {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Unit</label>
                <select
                  value={customUnit}
                  onChange={(e) => handleCustomUnitChange(e.target.value)}
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] px-3 py-2 text-sm min-h-[42px]"
                >
                  {Array.from(
                    new Set([customUnit, ...(catalogFood(customName)?.supportedUnits ?? []), 'derica', 'mudu', 'paint rubber', 'bunch', 'tuber', 'pieces', 'cups', 'sachet', 'bottle', 'kg', 'grams', 'litre', 'bag', 'half bag', 'keg', 'crate'])
                  ).map(
                    (u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Quantity</label>
                <FigureInput
                  id="custom-qty"
                  field={customQty}
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] px-3 py-2 text-sm font-mono-num min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Min Unit ₦</label>
                <FigureInput
                  id="custom-price-min"
                  field={customPriceMin}
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] px-3 py-2 text-sm font-mono-num min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Max Unit ₦</label>
                <FigureInput
                  id="custom-price-max"
                  field={customPriceMax}
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] px-3 py-2 text-sm font-mono-num min-h-[42px]"
                />
              </div>
            </div>

            {customOverBudget > 0 && activePlan && (
              <p role="status" className="rounded-xl border border-[var(--ck-danger)] p-3 text-xs font-medium text-[var(--ck-danger)]">
                Adding this could take your list to {formatNaira(activePlan.totalBudget + customOverBudget)}, which is{' '}
                {formatNaira(customOverBudget)} over your {formatNaira(activePlan.totalBudget)} budget. You can still add it.
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 rounded-xl border border-[var(--ck-border)] text-sm font-medium min-h-[42px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!customQty.isValid || !customPriceMin.isValid || !customPriceMax.isValid}
                className="ck-btn-lift px-5 py-2 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[42px] disabled:opacity-60"
              >
                Add to list
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Replace Item Modal */}
      {replaceTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <form
            onSubmit={handleReplaceSubmit}
            className="ck-panel w-full max-w-md rounded-3xl p-6 space-y-4"
          >
            <h3 className="font-editorial text-xl font-bold">Replace {replaceTarget.name}</h3>

            <div className="space-y-2">
              <label htmlFor="rep-item-search" className="block text-xs font-semibold">
                Replacement item
              </label>
              <input
                id="rep-item-search"
                type="search"
                value={repQuery}
                onChange={(e) => setRepQuery(e.target.value)}
                placeholder="Search the catalog…"
                autoComplete="off"
                className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] px-3.5 py-2.5 text-sm min-h-[44px]"
              />
              <select
                id="rep-item"
                required
                value={repCatalogId}
                onChange={(e) => {
                  const id = e.target.value;
                  setRepCatalogId(id);
                  const food = FOOD_CATALOG.find((item) => item.id === id);
                  if (food) {
                    setRepName(food.name);
                    setRepUnit(food.defaultUnit);
                  }
                }}
                aria-label="Choose a replacement item"
                className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] px-3.5 py-2.5 text-sm min-h-[44px]"
              >
                <option value="">
                  {replacementChoices.sameCategory.length + replacementChoices.otherItems.length === 0
                    ? 'No matching items'
                    : 'Select an item'}
                </option>
                {replacementChoices.sameCategory.length > 0 && (
                  <optgroup label={`Same category · ${replaceTarget.category}`}>
                    {replacementChoices.sameCategory.map((food) => (
                      <option key={food.id} value={food.id}>
                        {food.name}
                      </option>
                    ))}
                  </optgroup>
                )}
                {replacementChoices.otherItems.length > 0 && (
                  <optgroup label={replacementChoices.sameCategory.length ? 'Other items' : 'All items'}>
                    {replacementChoices.otherItems.map((food) => (
                      <option key={food.id} value={food.id}>
                        {food.name} · {food.category}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Quantity</label>
                <FigureInput
                  id="rep-qty"
                  field={repQty}
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] px-3 py-2 text-sm font-mono-num min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Unit</label>
                <select
                  value={repUnit}
                  onChange={(e) => setRepUnit(e.target.value)}
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] px-3 py-2 text-sm min-h-[42px]"
                >
                  {Array.from(new Set([repUnit, ...getSupportedUnitsForItem(repName || replaceTarget.name)])).map(
                    (unit) => (
                      <option key={unit} value={unit}>
                        {unit}
                      </option>
                    )
                  )}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Min Unit ₦</label>
                <FigureInput
                  id="rep-price-min"
                  field={repMin}
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] px-3 py-2 text-sm font-mono-num min-h-[42px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Max Unit ₦</label>
                <FigureInput
                  id="rep-price-max"
                  field={repMax}
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] px-3 py-2 text-sm font-mono-num min-h-[42px]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setRepCatalogId('');
                  setRepQuery('');
                  setReplaceTarget(null);
                }}
                className="px-4 py-2 rounded-xl border border-[var(--ck-border)] text-sm font-medium min-h-[42px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!repCatalogId || !repQty.isValid || !repMin.isValid || !repMax.isValid}
                className="ck-btn-lift px-5 py-2 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[42px] disabled:opacity-60"
              >
                Save replacement
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
