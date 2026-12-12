import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Bell, ChevronDown, CookingPot, Minus, Package, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { DEFAULT_MARKET_ID, FOOD_CATALOG } from '../data/nigerianCatalog';
import { AlwaysHavePicker } from '../components/AlwaysHavePicker';
import { CookFromStock } from '../components/CookFromStock.js';
import { BlurCommitFigureInput, FigureInput } from '../components/FigureInput.js';
import { useAuth } from '../context/AuthContext.js';
import { usePlan } from '../context/PlanContext.js';
import { useCatalog } from '../context/CatalogContext';
import { useStock } from '../context/StockContext';
import { useFigureInput } from '../hooks/useFigureInput.js';
import { FIGURE_LIMITS } from '../lib/figureInput.js';
import { cookedPots } from '../lib/potMode';
import { formatNaira, formatQtyUnit, formatUnit } from '../lib/plannerEngine.js';
import { suggestMealsFromStock } from '../lib/stockSuggestions.js';
import { listSyncMessage } from '../lib/listSync';
import {
  batchStatus,
  canonicalItemName,
  daysUntil,
  defaultExpiry,
  defaultUnitFor,
  staplesBeyondStock,
  todayISO,
  unitsFor,
  type StockGroup,
  type StockItem,
  type StockStatus,
} from '../lib/kitchenStock';

const STATUS_STYLE: Record<StockStatus, { label: string; className: string }> = {
  expired: { label: 'Expired', className: 'bg-[var(--ck-danger)] text-white' },
  expiring: { label: 'Use soon', className: 'bg-[var(--ck-accent)] text-[var(--ck-accent-fg)]' },
  low: { label: 'Running low', className: 'bg-[var(--ck-warn-bg)] text-[var(--ck-warn-text)]' },
  ok: { label: 'In stock', className: 'bg-[var(--ck-success-bg)] text-[var(--ck-success-text)]' },
  empty: { label: 'Used up', className: 'bg-[var(--ck-surface-alt)] text-[var(--ck-text-muted)]' },
};

const COUNT_UNITS = new Set(['pieces', 'tuber', 'sachet', 'pack', 'bottle', 'bunch', 'heap']);
const stepFor = (unit: string) => (COUNT_UNITS.has(unit) ? 1 : 0.5);

function formatDate(d: string | null): string {
  if (!d) return 'no date';
  return new Date(d).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function formatUseByText(d: string | null): string {
  const days = daysUntil(d);
  if (days === null) return 'No use-by date';
  if (days < 0) return `Expired ${formatDate(d)}`;
  if (days === 0) return 'Use today';
  if (days === 1) return 'Use by tomorrow';
  return `Use by ${formatDate(d)} (${days} days)`;
}

const fmtQty = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(n < 10 ? 2 : 1).replace(/0+$/, '').replace(/\.$/, ''));

const input =
  'w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3 py-2 text-sm min-h-[42px]';

export const KitchenStockPage: React.FC = () => {
  const { profile } = useAuth();
  const { marketPrices, activePlan, meals, syncListWithStock } = usePlan();
  const { stock, groups, loading, addStock, updateStock, adjustQuantity, removeStock } = useStock();
  const pots = useMemo(() => cookedPots(meals), [meals]);
  // The budget meals are suggested against: the active plan's, else the saved default.
  const stockBudget = activePlan?.totalBudget || profile?.defaultBudgetNgn || 0;
  const { version: catalogVersion } = useCatalog();
  const cookFromStock = useMemo(
    () =>
      suggestMealsFromStock({
        stock,
        householdAdults: profile?.householdAdults || 1,
        householdChildren: profile?.householdChildren || 0,
        householdChildAges: profile?.householdChildAges,
        totalBudget: stockBudget || 18000,
        marketId: profile?.preferredMarketId || DEFAULT_MARKET_ID,
        dietType: profile?.dietType || 'none',
        allergies: profile?.allergies || [],
        dislikes: profile?.dislikes || [],
        healthConditions: profile?.healthConditions,
        pantryItems: profile?.pantryItems || [],
        allPrices: marketPrices,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- catalogVersion: recipes and foods changed
    [stock, profile, marketPrices, catalogVersion, stockBudget]
  );
  const stockBudgetLabel = stockBudget ? `your ${formatNaira(stockBudget)} budget` : 'your budget';
  const [filter, setFilter] = useState<'all' | 'attention'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  // Set when stock or staples change here, so the sync button can say the list is behind.
  const [listStale, setListStale] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // Add form
  const [name, setName] = useState('');
  const qty = useFigureInput({ initial: 1, ...FIGURE_LIMITS.stockQuantity, noun: 'Amount' });
  const [unit, setUnit] = useState('');
  const [boughtOn, setBoughtOn] = useState(todayISO());
  const [useBy, setUseBy] = useState<string>('');
  const [useByTouched, setUseByTouched] = useState(false);
  const lowAt = useFigureInput({ initial: '', ...FIGURE_LIMITS.stockLowAt, noun: 'Warning amount' });
  const [saving, setSaving] = useState(false);
  const [showAdd, setShowAdd] = useState(false);

  const canonical = canonicalItemName(name);
  const unitOptions = unitsFor(canonical);
  const effectiveUnit = unit && unitOptions.includes(unit) ? unit : defaultUnitFor(canonical);
  const suggestedUseBy = name.trim() ? defaultExpiry(canonical, boughtOn) : null;
  const effectiveUseBy = useByTouched ? useBy || null : suggestedUseBy;

  const nameOptions = useMemo(
    () => [...new Set([...FOOD_CATALOG.map((f) => f.name), ...FOOD_CATALOG.flatMap((f) => f.localAliases)])],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- FOOD_CATALOG changes with the catalogue version
    [catalogVersion]
  );

  const active = groups.filter((g) => g.status !== 'empty');
  const usedUp = groups.filter((g) => g.status === 'empty');
  const attention = active.filter((g) => g.status !== 'ok');
  const shown = filter === 'attention' ? attention : active;
  const staples = staplesBeyondStock(active.map((g) => g.itemName), profile?.pantryItems || []);
  const inStockCount = active.length + staples.length;

  const flash = (kind: 'ok' | 'error', text: string) => {
    setMessage({ kind, text });
    setTimeout(() => setMessage(null), 4000);
  };

  const run = async (fn: () => Promise<unknown>, okText?: string): Promise<boolean> => {
    try {
      await fn();
      if (okText) flash('ok', okText);
      setListStale(true);
      return true;
    } catch (err) {
      flash('error', err instanceof Error ? `Could not save: ${err.message}` : 'Could not save. Please try again.');
      return false;
    }
  };

  const handleSyncList = async () => {
    setSyncing(true);
    setSyncNote(null);
    try {
      const summary = await syncListWithStock();
      if (summary) setSyncNote({ kind: 'ok', text: listSyncMessage(summary) });
      setListStale(false);
    } catch (err) {
      setSyncNote({
        kind: 'error',
        text: err instanceof Error ? `Could not update the list: ${err.message}` : 'Could not update the list. Please try again.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const qtyOk = qty.submit();
    const lowOk = lowAt.submit();
    if (!qtyOk || !lowOk) return;
    setSaving(true);
    const saved = await run(
      () =>
        addStock({
          itemName: name,
          quantity: qty.value!,
          unit: effectiveUnit,
          purchasedOn: boughtOn,
          expiresOn: effectiveUseBy,
          lowStockAt: lowAt.value === null ? undefined : lowAt.value,
        }),
      `Added ${fmtQty(qty.value!)} ${effectiveUnit} of ${canonical}.`
    );
    setSaving(false);
    if (saved) {
      setName('');
      qty.reset(1);
      setUnit('');
      setUseBy('');
      setUseByTouched(false);
      lowAt.reset('');
      setShowAdd(false);
    }
  };

  const setGroupLowAt = (g: StockGroup, value: string) =>
    run(() =>
      Promise.all(g.batches.map((b) => updateStock(b.id, { lowStockAt: value === '' ? null : Math.max(0, Number(value)) })))
    );

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[var(--ck-primary)]">What's at home</p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold mt-1">Kitchen Stock</h1>
          <p className="text-sm text-[var(--ck-text-muted)] mt-1 max-w-xl">
            Food you tick off in Market Mode lands here automatically. Marking a meal as cooked uses it up. New plans
            only buy what you're missing and cook food that's about to expire first.
          </p>
        </div>
        <div className="flex gap-2 text-xs font-semibold">
          <span className="px-3 py-2 rounded-xl bg-[var(--ck-surface-alt)]">{inStockCount} {inStockCount === 1 ? "ingredient" : "ingredients"} in stock</span>
          {attention.length > 0 && (
            <span className="px-3 py-2 rounded-xl bg-[var(--ck-accent)] text-[var(--ck-accent-fg)]">
              {attention.length} need attention
            </span>
          )}
        </div>
      </header>

      {activePlan && (
        <section
          aria-labelledby="sync-list-heading"
          className={`ck-panel rounded-3xl p-5 space-y-3 ${listStale ? 'border border-[var(--ck-accent)]' : ''}`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="sync-list-heading" className="font-editorial font-bold text-lg">
                Sync stock to list
              </h2>
              <p className="text-xs text-[var(--ck-text-muted)] mt-1 max-w-xl">
                {listStale
                  ? 'Your stock changed. Sync it so your grocery list stops buying what you already have.'
                  : 'Takes what you have here and your always-have staples off your current grocery list, and puts back anything you have run out of.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleSyncList()}
              disabled={syncing}
              className="ck-btn-lift inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px] disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'Syncing…' : 'Sync stock to list'}
            </button>
          </div>
          {syncNote && (
            <p
              role={syncNote.kind === 'error' ? 'alert' : 'status'}
              className={`text-xs font-medium ${syncNote.kind === 'error' ? 'text-[var(--ck-danger)]' : 'text-[var(--ck-primary)]'}`}
            >
              {syncNote.text}{' '}
              {syncNote.kind === 'ok' && (
                <Link to="/grocery-list" className="underline font-semibold">
                  Open the list
                </Link>
              )}
            </p>
          )}
        </section>
      )}

      {pots.length > 0 && (
        <section aria-labelledby="cooked-pots" className="ck-panel rounded-3xl p-5 space-y-3">
          <div>
            <h2 id="cooked-pots" className="font-editorial text-xl font-bold inline-flex items-center gap-2">
              <CookingPot className="w-5 h-5 text-[var(--ck-primary)]" aria-hidden="true" />
              Cooked pots
            </h2>
            <p className="text-sm text-[var(--ck-text-muted)] mt-0.5">
              Food already cooked for later meals. Mark those meals as eaten on Meals and the pot clears.
            </p>
          </div>
          <ul className="space-y-2">
            {pots.map((pot) => (
              <li
                key={pot.mealId}
                className="rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] p-3 space-y-0.5"
              >
                <p className="text-sm font-semibold">{pot.name}</p>
                <p className="text-sm text-[var(--ck-text-muted)]">
                  Cooked {pot.cookedOn} · {pot.servingsLeft} serving{pot.servingsLeft === 1 ? '' : 's'} left for{' '}
                  {pot.waiting.map((w) => `${w.dayLabel} ${w.period.toLowerCase()}`).join(' and ')}
                </p>
              </li>
            ))}
          </ul>
          <Link
            to="/meals"
            className="inline-flex items-center text-sm font-semibold text-[var(--ck-primary)] hover:underline min-h-[44px]"
          >
            Open meals
          </Link>
        </section>
      )}

      <CookFromStock result={cookFromStock} budgetLabel={stockBudgetLabel} onStockPage stockLoading={loading} />

      {message && (
        <p
          role={message.kind === 'error' ? 'alert' : 'status'}
          className={`rounded-2xl border p-3 text-xs font-medium ${
            message.kind === 'error'
              ? 'border-[var(--ck-danger)] text-[var(--ck-danger)]'
              : 'border-[var(--ck-primary)] text-[var(--ck-primary)]'
          }`}
        >
          {message.text}
        </p>
      )}

      {/* Add stock: open by default only while the kitchen is empty */}
      {!showAdd && !(groups.length === 0 && !loading) ? (
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="ck-btn-lift w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[46px]"
        >
          <Plus className="w-4 h-4" /> Add food you have
        </button>
      ) : (
      <form onSubmit={handleAdd} className="ck-panel rounded-3xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-editorial font-bold text-lg">Add food you have</h2>
          {groups.length > 0 && (
            <button type="button" onClick={() => setShowAdd(false)} className="text-xs font-semibold text-[var(--ck-text-muted)] hover:underline">
              Close
            </button>
          )}
        </div>
        <div className="grid sm:grid-cols-12 gap-3">
          <label className="sm:col-span-5 text-xs font-semibold space-y-1.5">
            <span>Food</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              list="stock-food-names"
              placeholder="e.g. rice, garri, tomatoes, ugu"
              className={input}
              required
              maxLength={120}
            />
            <datalist id="stock-food-names">
              {nameOptions.map((n) => (
                <option key={n} value={n} />
              ))}
            </datalist>
          </label>
          <label className="sm:col-span-3 text-xs font-semibold space-y-1.5">
            <span>Amount</span>
            <FigureInput
              id="stock-qty"
              field={qty}
              className={`${input} font-mono-num`}
              required
            />
          </label>
          <label className="sm:col-span-4 text-xs font-semibold space-y-1.5">
            <span>Unit</span>
            <select value={effectiveUnit} onChange={(e) => setUnit(e.target.value)} className={input}>
              {unitOptions.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </label>
          <label className="sm:col-span-4 text-xs font-semibold space-y-1.5">
            <span>Bought on</span>
            <input type="date" value={boughtOn} max={todayISO()} onChange={(e) => setBoughtOn(e.target.value)} className={input} />
          </label>
          <label className="sm:col-span-4 text-xs font-semibold space-y-1.5">
            <span>Use by {!useByTouched && suggestedUseBy ? '(suggested)' : ''}</span>
            <input
              type="date"
              value={effectiveUseBy || ''}
              onChange={(e) => {
                setUseByTouched(true);
                setUseBy(e.target.value);
              }}
              className={input}
            />
          </label>
          <label className="sm:col-span-4 text-xs font-semibold space-y-1.5">
            <span>Warn me when down to (optional)</span>
            <FigureInput
              id="stock-low-at"
              field={lowAt}
              placeholder={`e.g. 1 ${formatUnit(1, effectiveUnit)}`}
              className={`${input} font-mono-num`}
            />
          </label>
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || !name.trim() || !qty.isValid || !lowAt.isValid}
            className="ck-btn-lift inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px] disabled:opacity-60"
          >
            <Plus className="w-4 h-4" />
            {saving ? 'Adding…' : 'Add to stock'}
          </button>
        </div>
      </form>
      )}

      {/* Filter */}
      <div className="flex gap-2">
        {(
          [
            ['all', `All (${active.length})`],
            ['attention', `Needs attention (${attention.length})`],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border min-h-[40px] ${
              filter === key
                ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] border-[var(--ck-primary)]'
                : 'bg-[var(--ck-surface)] border-[var(--ck-border)] text-[var(--ck-text-muted)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Stock list */}
      {loading ? (
        <div className="ck-panel rounded-3xl p-8 animate-pulse h-32" />
      ) : shown.length === 0 ? (
        <div className="ck-panel rounded-3xl p-8 text-center space-y-2">
          <Package className="w-8 h-8 text-[var(--ck-primary)] mx-auto" />
          <p className="font-editorial text-lg font-bold">
            {filter === 'attention' ? 'Nothing needs attention' : 'Your kitchen stock is empty'}
          </p>
          <p className="text-xs text-[var(--ck-text-muted)] max-w-md mx-auto">
            {filter === 'attention'
              ? 'No food is expired, about to expire or running low.'
              : 'Add what you have above, or tick items off in Market Mode while shopping and they will appear here.'}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((g) => {
            const style = STATUS_STYLE[g.status];
            const isOpen = open === g.itemName;
            return (
              <li key={g.itemName} className="ck-panel rounded-2xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : g.itemName)}
                  aria-expanded={isOpen}
                  className="w-full text-left p-4 flex items-center gap-3"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-sm">{g.itemName}</span>
                      <span className={`px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase tracking-wide ${style.className}`}>
                        {style.label}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--ck-text-muted)] mt-0.5">
                      {g.category} · {formatUseByText(g.nextExpiry)}
                      {g.batches.length > 1 ? ` · ${g.batches.length} batches` : ''}
                    </p>
                  </div>
                  <span className="font-mono-num font-semibold text-sm whitespace-nowrap">
                    {formatQtyUnit(g.total, g.unit)}
                  </span>
                  <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>

                {isOpen && (
                  <div className="border-t border-[var(--ck-border)] p-4 space-y-3 bg-[var(--ck-surface-alt)]/40">
                    {g.batches.map((b) => (
                      <BatchRow
                        key={b.id}
                        batch={b}
                        onChange={updateStock}
                        onAdjust={adjustQuantity}
                        onRemove={removeStock}
                        run={run}
                      />
                    ))}
                    <label className="flex flex-wrap items-center gap-2 text-xs font-semibold pt-1">
                      <Bell className="w-3.5 h-3.5 text-[var(--ck-primary)]" />
                      <span>Warn me when {g.itemName.split('(')[0].trim()} is down to</span>
                      <BlurCommitFigureInput
                        id={`stock-group-low-${g.itemName}`}
                        initial={g.lowStockAt ?? ''}
                        limits={FIGURE_LIMITS.stockLowAt}
                        noun="Warning amount"
                        className="w-20 rounded-lg border border-[var(--ck-border)] bg-[var(--ck-surface)] px-2 py-1 font-mono-num"
                        aria-label={`Low-stock warning level for ${g.itemName}`}
                        onCommit={(val) => void setGroupLowAt(g, val === null ? '' : String(val))}
                      />
                      <span className="text-[var(--ck-text-muted)]">{g.unit}</span>
                    </label>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {filter === 'all' && (
        <section aria-labelledby="always-have-heading" className="ck-panel rounded-3xl p-5 space-y-3">
          <div>
            <h2 id="always-have-heading" className="font-editorial font-bold text-lg">
              Staples you always have
            </h2>
            <p className="text-xs text-[var(--ck-text-muted)] mt-1 max-w-xl">
              Things you keep topped up without counting, like salt and seasoning. Plans and your grocery list leave them out.
              {staples.length > 0 && ` ${staples.length} of them aren't counted in the stock above.`}
            </p>
          </div>
          <AlwaysHavePicker onChanged={() => setListStale(true)} />
        </section>
      )}

      {usedUp.length > 0 && filter === 'all' && (
        <section className="space-y-2">
          <h2 className="text-xs font-semibold text-[var(--ck-text-muted)]">Used up ({usedUp.length})</h2>
          <ul className="flex flex-wrap gap-2">
            {usedUp.map((g) => (
              <li key={g.itemName} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--ck-border)] text-xs">
                <span>{g.itemName}</span>
                <button
                  type="button"
                  aria-label={`Remove ${g.itemName} from the list`}
                  onClick={() => {
                    if (!window.confirm(`Remove ${g.itemName} from stock?`)) return;
                    void run(() => Promise.all(g.batches.map((b) => removeStock(b.id))));
                  }}
                  className="p-0.5 rounded hover:bg-[var(--ck-surface-alt)]"
                >
                  <Trash2 className="w-3.5 h-3.5 text-[var(--ck-text-muted)]" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-xs text-[var(--ck-text-muted)]">
        Staples you always keep (salt, seasoning cubes…) are on your{' '}
        <Link to="/home" className="font-semibold text-[var(--ck-primary)] hover:underline">
          Kitchen page
        </Link>
        . They're counted as in stock here.
      </p>
    </div>
  );
};

const BatchRow: React.FC<{
  batch: StockItem;
  onChange: (id: string, patch: Partial<StockItem>) => Promise<void>;
  onAdjust: (id: string, delta: number) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
  run: (fn: () => Promise<unknown>, okText?: string) => Promise<boolean>;
}> = ({ batch, onChange, onAdjust, onRemove, run }) => {
  const status = batchStatus(batch);
  const step = stepFor(batch.unit);
  const adjust = (delta: number) => run(() => onAdjust(batch.id, delta));

  return (
    <div className="rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] p-3 flex flex-wrap items-center gap-3">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => void adjust(-step)}
          disabled={batch.quantity <= 0}
          aria-label={`Less ${batch.itemName}`}
          className="w-11 h-11 rounded-lg border border-[var(--ck-border)] inline-flex items-center justify-center disabled:opacity-40"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <span className="font-mono-num font-semibold text-sm min-w-[64px] text-center">
          {formatQtyUnit(batch.quantity, batch.unit)}
        </span>
        <button
          type="button"
          onClick={() => void adjust(step)}
          disabled={batch.quantity >= FIGURE_LIMITS.stockQuantity.max}
          aria-label={`More ${batch.itemName}`}
          className="w-11 h-11 rounded-lg border border-[var(--ck-border)] inline-flex items-center justify-center disabled:opacity-40"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="flex-1 min-w-[180px] text-xs text-[var(--ck-text-muted)] space-y-0.5">
        <p>
          Bought {formatDate(batch.purchasedOn)}
          {batch.source === 'market' ? ' · from Market Mode' : ''}
        </p>
        <label className="inline-flex items-center gap-1.5">
          {status === 'expired' || status === 'expiring' ? (
            <AlertTriangle className="w-3.5 h-3.5 text-[var(--ck-danger)]" />
          ) : null}
          <span>Use by</span>
          <input
            type="date"
            defaultValue={batch.expiresOn || ''}
            onBlur={(e) => {
              const v = e.target.value || null;
              if (v !== batch.expiresOn) void run(() => onChange(batch.id, { expiresOn: v }));
            }}
            className="rounded-lg border border-[var(--ck-border)] bg-[var(--ck-surface)] px-2 py-0.5"
          />
        </label>
      </div>
      <button
        type="button"
        onClick={() => {
          if (!window.confirm(`Remove ${batch.itemName} from stock?`)) return;
          void run(() => onRemove(batch.id), 'Removed from stock.');
        }}
        className="inline-flex items-center gap-1 px-3 rounded-lg text-sm font-semibold min-h-[44px] text-[var(--ck-danger)] hover:bg-[var(--ck-danger-bg)]"
      >
        <Trash2 className="w-3.5 h-3.5" /> Remove
      </button>
    </div>
  );
};
