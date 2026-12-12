import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Check, Wifi, WifiOff } from 'lucide-react';
import { usePlan } from '../context/PlanContext';
import { FigureInput } from '../components/FigureInput.js';
import { useFigureInput } from '../hooks/useFigureInput.js';
import { useOnlineStatus } from '../hooks/usePWA';
import { FIGURE_LIMITS } from '../lib/figureInput.js';
import { formatNaira, recalculateGroceryTotals, formatQtyUnit, sortGroceryItems } from '../lib/plannerEngine';
import { groupBySection } from '../lib/marketModeSections';
import type { GroceryItem } from '../types/chowkart';

export const MarketModePage: React.FC = () => {
  const { activePlan, groceryItems, toggleMarketPurchase, syncState, pendingSyncCount } = usePlan();
  const isOnline = useOnlineStatus();

  const [tab, setTab] = useState<'remaining' | 'purchased' | 'all'>('remaining');
  const [priceModalItem, setPriceModalItem] = useState<GroceryItem | null>(null);
  const paidInput = useFigureInput({ initial: '', ...FIGURE_LIMITS.paidNgn, noun: 'Amount paid' });

  const totals = useMemo(() => {
    if (!activePlan) return null;
    return recalculateGroceryTotals(groceryItems, activePlan.totalBudget);
  }, [activePlan, groceryItems]);

  const displayed = useMemo(() => {
    const items =
      tab === 'remaining'
        ? groceryItems.filter((i) => !i.isPurchased)
        : tab === 'purchased'
          ? groceryItems.filter((i) => i.isPurchased)
          : groceryItems;
    return groupBySection(sortGroceryItems(items));
  }, [groceryItems, tab]);

  if (!activePlan || !totals) {
    return (
      <div className="space-y-4 py-6 max-w-lg mx-auto">
        <Link to="/home" className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--ck-primary)]">
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Kitchen</span>
        </Link>
        <div className="ck-panel rounded-3xl p-8 text-center space-y-4">
          <h1 className="font-editorial text-2xl font-bold">No active list for Market Mode</h1>
          <p className="text-sm text-[var(--ck-text-muted)]">
            Generate a plan first so your shopping basket is cached for offline market stalls.
          </p>
          <Link
            to="/planner"
            className="ck-btn-lift inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px]"
          >
            Create a Plan
          </Link>
        </div>
      </div>
    );
  }

  const remainingBudgetAfterActual = activePlan.totalBudget - totals.actualSpentTotal;

  const openPricePrompt = (item: GroceryItem) => {
    const mid = Math.round((item.lineTotalMin + item.lineTotalMax) / 2);
    setPriceModalItem(item);
    paidInput.reset(item.actualPaid ?? mid);
  };

  const confirmPurchaseWithPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!priceModalItem) return;
    if (!paidInput.submit()) return;
    await toggleMarketPurchase(priceModalItem.id, true, paidInput.value);
    setPriceModalItem(null);
  };

  return (
    <div className="space-y-5 max-w-3xl mx-auto">
      {/* Focused Header */}
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/grocery-list"
          className="ck-btn-lift inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] text-sm font-semibold min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Exit Market Mode</span>
        </Link>

        <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ck-text-muted)]">
          {isOnline ? (
            <>
              <Wifi className="w-3.5 h-3.5 text-[var(--ck-primary)]" />
              <span>{syncState === 'syncing' ? 'Syncing…' : 'Saved & Synced'}</span>
            </>
          ) : (
            <>
              <WifiOff className="w-3.5 h-3.5 text-[var(--ck-accent)]" />
              <span>Offline ({pendingSyncCount} queued)</span>
            </>
          )}
        </div>
      </div>

      {/* Compact summary: stays in view while scrolling the list */}
      <section
        aria-label="Market Mode summary"
        className="sticky top-[calc(68px+env(safe-area-inset-top))] z-20 ck-panel rounded-2xl border-2 border-[var(--ck-primary)] px-4 py-3 shadow-lg"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--ck-primary)] truncate">{activePlan.marketName}</p>
            <h1 className="font-editorial text-xl font-bold leading-tight">
              {totals.purchasedCount} of {groceryItems.length} bought
            </h1>
          </div>
          <div className="text-right shrink-0">
            <p className="text-sm text-[var(--ck-text-muted)]">Cash left</p>
            <p
              className="font-mono-num text-xl font-bold"
              style={{
                color: remainingBudgetAfterActual < 0 ? 'var(--ck-danger)' : 'var(--ck-primary)',
              }}
            >
              {formatNaira(remainingBudgetAfterActual)}
            </p>
          </div>
        </div>
        <p className="mt-1.5 text-sm text-[var(--ck-text-muted)]">
          Spent {formatNaira(totals.actualSpentTotal)} · Expected {formatNaira(totals.estimatedMinTotal)}–
          {formatNaira(totals.estimatedMaxTotal)}
        </p>
      </section>

      {/* Large Touch Filter Tabs */}
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            { id: 'remaining', label: `To buy (${groceryItems.filter((i) => !i.isPurchased).length})` },
            { id: 'purchased', label: `Bought (${totals.purchasedCount})` },
            { id: 'all', label: `All (${groceryItems.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-pressed={tab === t.id}
            className={`py-3 rounded-xl text-sm font-bold border min-h-[48px] transition-colors ${
              tab === t.id
                ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] border-[var(--ck-primary)]'
                : 'bg-[var(--ck-surface)] border-[var(--ck-border)] text-[var(--ck-text)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Checklist, grouped by market section */}
      {displayed.length === 0 ? (
        <div className="ck-panel rounded-3xl p-8 text-center text-base text-[var(--ck-text-muted)]">
          {tab === 'remaining' ? 'Everything on your list has been bought!' : 'No items in this view.'}
        </div>
      ) : (
        displayed.map((group) => (
          <section key={group.section} aria-labelledby={`mm-${group.key}`} className="space-y-2">
            <h2
              id={`mm-${group.key}`}
              className="text-sm font-bold uppercase tracking-wide text-[var(--ck-text-muted)] px-1"
            >
              {group.section} · {group.items.length}
            </h2>
            <div className="ck-panel rounded-3xl divide-y divide-[var(--ck-border)] overflow-hidden">
              {group.items.map((item) => {
                const estMid = Math.round((item.lineTotalMin + item.lineTotalMax) / 2);
                const variance =
                  item.actualPaid !== null && item.actualPaid !== undefined ? item.actualPaid - estMid : null;
                return (
                  <div
                    key={item.id}
                    className="p-4 sm:px-5 flex items-center justify-between gap-3 hover:bg-[var(--ck-bg)]/45 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (item.isPurchased) {
                          void toggleMarketPurchase(item.id, false, null);
                        } else {
                          openPricePrompt(item);
                        }
                      }}
                      className="flex items-center gap-3.5 text-left flex-1 min-h-[54px]"
                    >
                      <span
                        className={`w-9 h-9 rounded-xl border-2 flex items-center justify-center shrink-0 transition-colors ${
                          item.isPurchased
                            ? 'bg-[var(--ck-primary)] border-[var(--ck-primary)] text-white'
                            : 'border-[var(--ck-primary)] bg-[var(--ck-bg)]'
                        }`}
                      >
                        {item.isPurchased && <Check className="w-5 h-5" />}
                      </span>

                      <span className="min-w-0">
                        <span
                          className={`block font-bold text-base ${
                            item.isPurchased ? 'line-through text-[var(--ck-text-muted)]' : ''
                          }`}
                        >
                          {item.name}
                        </span>
                        <span className="block text-sm text-[var(--ck-text-muted)] mt-0.5">
                          {formatQtyUnit(item.quantity, item.unit)} · Est. {formatNaira(item.lineTotalMin)}–
                          {formatNaira(item.lineTotalMax)}
                        </span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openPricePrompt(item)}
                      className="px-3.5 py-2.5 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] text-right shrink-0 min-h-[48px] hover:border-[var(--ck-primary)]"
                    >
                      {item.isPurchased && item.actualPaid !== null ? (
                        <>
                          <span className="block font-mono-num text-sm font-bold">
                            Paid {formatNaira(item.actualPaid)}
                          </span>
                          {variance !== null && (
                            <span
                              className="block font-mono-num text-sm"
                              style={{
                                color: variance <= 0 ? 'var(--ck-primary)' : 'var(--ck-danger)',
                              }}
                            >
                              {variance <= 0 ? `${formatNaira(Math.abs(variance))} under` : `${formatNaira(variance)} over`}
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-sm font-semibold text-[var(--ck-primary)]">Record ₦</span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        ))
      )}

      {/* Actual Price Entry Modal */}
      {priceModalItem && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-xs p-4">
          <form
            onSubmit={confirmPurchaseWithPrice}
            className="ck-panel w-full max-w-sm rounded-3xl p-6 space-y-4"
          >
            <div>
              <p className="text-sm text-[var(--ck-text-muted)]">
                Expected: {formatNaira(priceModalItem.lineTotalMin)}–{formatNaira(priceModalItem.lineTotalMax)}
              </p>
              <h3 className="font-editorial text-xl font-bold mt-0.5">{priceModalItem.name}</h3>
            </div>

            <div>
              <label htmlFor="actual-paid-input" className="block text-sm font-semibold mb-1.5">
                Actual amount paid at stall (₦)
              </label>
              <FigureInput
                id="actual-paid-input"
                field={paidInput}
                autoFocus
                className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] px-4 py-3 text-xl font-mono-num font-bold min-h-[52px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setPriceModalItem(null)}
                className="py-3 rounded-xl border border-[var(--ck-border)] text-sm font-semibold min-h-[48px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!paidInput.isValid}
                className="ck-btn-lift py-3 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[48px] disabled:opacity-60"
              >
                Mark Purchased
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
