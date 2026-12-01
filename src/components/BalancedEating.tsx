import React, { useMemo, useState } from 'react';
import { Apple, Beef, Check, Leaf, Wheat } from 'lucide-react';
import { usePlan } from '../context/PlanContext';
import { useAuth } from '../context/AuthContext';
import { formatNaira } from '../lib/plannerEngine';
import {
  affordableChoices,
  cheaperSwaps,
  planBalance,
  PLATE_LABEL,
  type PlateGroup,
} from '../lib/nutrition';
import { categoryFor } from '../lib/kitchenStock';

const ICON: Record<PlateGroup, React.ElementType> = { energy: Wheat, protein: Beef, vegFruit: Leaf };
const short = (name: string) => name.split('(')[0].trim();

function useDiet() {
  const { activePlan } = usePlan();
  const { profile } = useAuth();
  return {
    dietType: activePlan?.dietType ?? profile?.dietType ?? 'none',
    allergies: activePlan?.allergies ?? profile?.allergies ?? [],
    dislikes: activePlan?.dislikes ?? profile?.dislikes ?? [],
    marketId: activePlan?.marketId ?? profile?.preferredMarketId ?? '',
  };
}

/** Meals page: does each day have energy, protein and vegetables/fruit? */
export const DayBalanceStrip: React.FC = () => {
  const { meals, marketPrices } = usePlan();
  const { dietType, allergies, dislikes, marketId } = useDiet();
  const days = useMemo(() => planBalance(meals), [meals]);
  const cheapest = useMemo(
    () => affordableChoices(marketId, dietType, allergies, dislikes, marketPrices),
    [marketId, dietType, allergies, dislikes, marketPrices]
  );
  if (days.length === 0) return null;
  const balanced = days.filter((d) => d.balanced).length;
  const tipFor = (g: PlateGroup) => {
    const pick = cheapest.find((c) => (g === 'protein' ? c.group === 'protein' : c.group === 'vegFruit'));
    return pick ? `add ${pick.portion} (about ${formatNaira(pick.costPerPortion)})` : null;
  };

  return (
    <section aria-label="Balanced eating" className="ck-panel rounded-3xl p-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-editorial font-bold text-lg">Balanced eating</h2>
        <span
          className={`px-3 py-1 rounded-xl text-xs font-semibold ${
            balanced === days.length ? 'bg-[var(--ck-success-bg)] text-[var(--ck-success-text)]' : 'bg-[var(--ck-warn-bg)] text-[var(--ck-warn-text)]'
          }`}
        >
          {balanced} of {days.length} days balanced
        </span>
      </div>
      <p className="text-xs text-[var(--ck-text-muted)]">
        Each day should have an energy food, a protein and vegetables or fruit. On a tight budget, swap to a cheaper food
        in the same group (e.g. chicken → eggs or panla fish) rather than leaving one out.
      </p>
      <ul className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {days.map((d) => (
          <li
            key={d.dayIndex}
            className={`rounded-2xl border p-2.5 text-xs space-y-1.5 ${
              d.balanced ? 'border-[var(--ck-border)]' : 'border-[var(--ck-accent)]'
            }`}
          >
            <p className="font-semibold">{d.dayLabel}</p>
            <div className="flex gap-1.5">
              {(['energy', 'protein', 'vegFruit'] as PlateGroup[]).map((g) => {
                const Icon = ICON[g];
                const ok = d.covered.includes(g);
                return (
                  <span
                    key={g}
                    title={`${PLATE_LABEL[g]}: ${ok ? 'yes' : 'missing'}`}
                    aria-label={`${PLATE_LABEL[g]}: ${ok ? 'yes' : 'missing'}`}
                    className={`w-7 h-7 rounded-lg inline-flex items-center justify-center ${
                      ok ? 'bg-[var(--ck-success-bg)] text-[var(--ck-success-text)]' : 'bg-[var(--ck-danger-bg)] text-[var(--ck-danger-text)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                );
              })}
            </div>
            {!d.balanced && (
              <p className="text-[11px] text-[var(--ck-text-muted)] leading-snug">
                Missing {d.missing.map((g) => PLATE_LABEL[g].toLowerCase()).join(' and ')}
                {tipFor(d.missing[0]) ? `: ${tipFor(d.missing[0])}` : ''}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};

/** Grocery list: cheaper food from the same group, so the diet stays balanced. */
export const CheaperSwapsCard: React.FC = () => {
  const { groceryItems, marketPrices, replaceGroceryItem } = usePlan();
  const { dietType, allergies, dislikes, marketId } = useDiet();
  const [applying, setApplying] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const swaps = useMemo(
    () => cheaperSwaps(groceryItems, marketId, dietType, allergies, dislikes, marketPrices).slice(0, 4),
    [groceryItems, marketId, dietType, allergies, dislikes, marketPrices]
  );
  if (swaps.length === 0 && !done) return null;

  const apply = async (s: (typeof swaps)[number]) => {
    const item = groceryItems.find((g) => g.name === s.fromItem);
    if (!item) return;
    setApplying(s.fromItem);
    try {
      await replaceGroceryItem(item.id, {
        name: s.toItem,
        category: categoryFor(s.toItem),
        quantity: s.quantity,
        unit: s.unit,
        unitPriceMin: s.unitPriceMin,
        unitPriceMax: s.unitPriceMax,
      });
      setDone(`Swapped ${short(s.fromItem)} for ${short(s.toItem)}. Use Undo above to change it back.`);
    } finally {
      setApplying(null);
    }
  };

  return (
    <section aria-label="Cheaper, still balanced" className="ck-panel rounded-3xl p-5 space-y-3">
      <div className="flex items-center gap-2">
        <Apple className="w-4 h-4 text-[var(--ck-primary)]" />
        <h2 className="font-editorial font-bold text-lg">Cheaper, still balanced</h2>
      </div>
      {done && (
        <p role="status" className="text-xs font-medium text-[var(--ck-primary)]">
          {done}
        </p>
      )}
      <ul className="space-y-2">
        {swaps.map((s) => (
          <li key={s.fromItem} className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--ck-border)] p-3">
            <div className="flex-1 min-w-[200px] text-sm">
              <p className="font-semibold">
                {short(s.fromItem)} → {s.quantity} {s.unit} {short(s.toItem)}
              </p>
              <p className="text-xs text-[var(--ck-text-muted)]">
                {s.why} Save about {formatNaira(s.saveMin)}–{formatNaira(s.saveMax)}.
              </p>
            </div>
            <button
              type="button"
              disabled={applying !== null}
              onClick={() => void apply(s)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-xs font-semibold min-h-[38px] disabled:opacity-60"
            >
              <Check className="w-3.5 h-3.5" />
              {applying === s.fromItem ? 'Swapping…' : 'Use this'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};
