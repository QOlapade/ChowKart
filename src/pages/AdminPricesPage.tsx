import React, { useCallback, useEffect, useState } from 'react';
import { BadgeCheck, Check, Flag, ShieldAlert, Store, X } from 'lucide-react';
import { DEFAULT_MARKET_ID, FOOD_CATALOG, NIGERIAN_STATES } from '../data/nigerianCatalog';
import { useAuth } from '../context/AuthContext';
import { usePlan } from '../context/PlanContext';
import { assertDbMutation, fromRow, supabase, toRow } from '../lib/supabase';
import { FigureInput } from '../components/FigureInput.js';
import { useFigureInput } from '../hooks/useFigureInput.js';
import { FIGURE_LIMITS } from '../lib/figureInput.js';
import {
  canonicalMarketPriceId,
  computePriceTrend,
  findMatchingMarket,
  isSamplePrice,
  normalizeFoodKey,
} from '../lib/marketPrices';
import { formatNaira } from '../lib/plannerEngine';
import type { GroceryCategory, MarketPrice, PriceContribution } from '../types/chowkart';

export const AdminPricesPage: React.FC = () => {
  const { isAdmin, user } = useAuth();
  const { markets, marketPrices, refreshMarketsAndPrices } = usePlan();

  const [tab, setTab] = useState<'moderation' | 'prices' | 'markets'>('markets');
  const [contributions, setContributions] = useState<PriceContribution[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Admin Add/Update Price Form
  const [mktId, setMktId] = useState(markets[0]?.id || DEFAULT_MARKET_ID);
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<GroceryCategory>('Grains & Staples');
  const [unit, setUnit] = useState('derica');
  const [recordedAt, setRecordedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const priceMin = useFigureInput({ initial: 1400, ...FIGURE_LIMITS.priceNgn, noun: 'Min price' });
  const priceMax = useFigureInput({ initial: 1650, ...FIGURE_LIMITS.priceNgn, noun: 'Max price' });
  const [verificationStatus, setVerificationStatus] = useState<
    'Verified Price' | 'Partner Supermarket' | 'Sample Price'
  >('Partner Supermarket');

  // Backend Store & Market Partner Onboarding Form
  const [newMktName, setNewMktName] = useState('');
  const [newMktType, setNewMktType] = useState<'Open Market' | 'Supermarket' | 'Mini-Mart'>('Supermarket');
  const [newMktState, setNewMktState] = useState('Lagos');
  const [newMktArea, setNewMktArea] = useState('');
  const [newMktAddress, setNewMktAddress] = useState('');
  const [newMktPartnerStatus, setNewMktPartnerStatus] = useState<'Partnered' | 'Pending' | 'Baseline'>('Partnered');
  const newMktVendors = useFigureInput({ initial: 1, ...FIGURE_LIMITS.vendorCount, noun: 'Verified stalls' });

  const loadContributions = useCallback(async () => {
    const { data, error } = await supabase
      .from('price_contributions')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      console.error('Could not load price reports', error.message);
      return;
    }
    setContributions((data || []).map((r) => fromRow<PriceContribution>(r)));
  }, []);

  useEffect(() => {
    if (!isAdmin || !user) return;
    void loadContributions();
  }, [isAdmin, user, loadContributions]);

  if (!isAdmin) {
    return (
      <div className="ck-panel rounded-3xl border-[var(--ck-danger)] p-10 text-center space-y-3 max-w-lg mx-auto mt-6">
        <ShieldAlert className="w-10 h-10 text-[var(--ck-danger)] mx-auto" />
        <h1 className="font-editorial text-2xl font-bold">Administrator Access Required</h1>
        <p className="text-sm text-[var(--ck-text-muted)]">
          This store onboarding and price moderation console is restricted to verified ChowKart operations administrators.
        </p>
      </div>
    );
  }

  const findExistingPriceForMarket = (targetMarketId: string, foodName: string): MarketPrice | undefined => {
    const key = normalizeFoodKey(foodName);
    const matches = marketPrices.filter(
      (p) => p.marketId === targetMarketId && normalizeFoodKey(p.foodItemName) === key
    );
    return matches.find((p) => !isSamplePrice(p)) || matches[0];
  };

  const syncMarketLastUpdated = async (marketId: string, currentLastUpdated: string | undefined, nextDate: string) => {
    if (!nextDate || (currentLastUpdated && nextDate <= currentLastUpdated)) return;
    const { data, error } = await supabase
      .from('markets')
      .update({ last_updated: nextDate })
      .eq('id', marketId)
      .select('id');
    if (error || !data || data.length === 0) {
      console.warn('Could not bump market last_updated:', error?.message || 'market row not found in DB');
    }
  };

  const moderateContribution = async (
    c: PriceContribution,
    status: 'approved' | 'rejected' | 'flagged'
  ) => {
    try {
      const matchedMarket = status === 'approved' ? findMatchingMarket(c.marketName, markets) : undefined;
      if (status === 'approved' && !matchedMarket) {
        setStatusMsg(
          `Cannot approve yet: no onboarded store or market matches "${c.marketName}". Onboard it in the "Onboard Partner Store" tab first.`
        );
        return;
      }

      const modRes = await supabase
        .from('price_contributions')
        .update({ moderation_status: status })
        .eq('id', c.id)
        .select('id');
      assertDbMutation(modRes, 'update', 'price_contributions', { exactRows: 1 });
      setContributions((prev) => prev.map((x) => (x.id === c.id ? { ...x, moderationStatus: status } : x)));

      if (status === 'approved' && matchedMarket) {
        const trimmedItem = c.itemName.trim();
        const existing = findExistingPriceForMarket(matchedMarket.id, trimmedItem);
        const catalogItem = FOOD_CATALOG.find((f) => normalizeFoodKey(f.name) === normalizeFoodKey(trimmedItem));
        const { previousPriceAvg, priceTrend } = computePriceTrend(
          c.priceMin,
          c.priceMax,
          c.unit,
          existing,
          catalogItem
        );
        const priceId =
          existing && !isSamplePrice(existing)
            ? existing.id
            : canonicalMarketPriceId(matchedMarket.id, trimmedItem);

        const priceRes = await supabase
          .from('market_prices')
          .upsert(
            toRow({
              id: priceId,
              marketId: matchedMarket.id,
              marketName: matchedMarket.name,
              locationArea: c.locationArea || `${matchedMarket.area}, ${matchedMarket.state}`,
              foodItemName: catalogItem?.name || trimmedItem,
              category: c.category || catalogItem?.category || 'Grains & Staples',
              unit: c.unit,
              priceMin: c.priceMin,
              priceMax: c.priceMax,
              previousPriceAvg,
              priceTrend,
              verificationStatus: 'Verified Price',
              sourceLabel: `Verified Price · ${matchedMarket.name}`,
              recordedAt: c.dateObserved,
            })
          )
          .select('id');
        assertDbMutation(priceRes, 'save', 'market_prices', { exactRows: 1 });
        await syncMarketLastUpdated(matchedMarket.id, matchedMarket.lastUpdated, c.dateObserved);
        await refreshMarketsAndPrices();
      }
      setStatusMsg(`Submission for ${c.itemName} marked as ${status}.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? `Could not save: ${err.message}` : 'Could not save. Please try again.');
    }
  };

  const handleSaveAdminPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = itemName.trim();
    if (!trimmedName) return;
    const minOk = priceMin.submit();
    const maxOk = priceMax.submit();
    if (!minOk || !maxOk) return;
    const mkt = markets.find((m) => m.id === mktId) || markets[0];
    if (!mkt) return;
    const catalogItem = FOOD_CATALOG.find((f) => normalizeFoodKey(f.name) === normalizeFoodKey(trimmedName));
    const canonicalName = catalogItem?.name || trimmedName;
    const existing = findExistingPriceForMarket(mkt.id, canonicalName);
    const safeMin = priceMin.value!;
    const safeMax = Math.max(safeMin, priceMax.value!);
    const { previousPriceAvg, priceTrend } = computePriceTrend(safeMin, safeMax, unit, existing, catalogItem);
    const id =
      existing && !isSamplePrice(existing)
        ? existing.id
        : canonicalMarketPriceId(mkt.id, canonicalName);
    const saveDate = recordedAt || new Date().toISOString().slice(0, 10);

    try {
      const res = await supabase
        .from('market_prices')
        .upsert(
          toRow({
            id,
            marketId: mkt.id,
            marketName: mkt.name,
            locationArea: `${mkt.area}, ${mkt.state}`,
            foodItemName: canonicalName,
            category,
            unit,
            priceMin: safeMin,
            priceMax: safeMax,
            previousPriceAvg,
            priceTrend,
            verificationStatus,
            sourceLabel: `${verificationStatus} · ${mkt.name}`,
            recordedAt: saveDate,
          })
        )
        .select('id');
      assertDbMutation(res, 'save', 'market_prices', { exactRows: 1 });
      await syncMarketLastUpdated(mkt.id, mkt.lastUpdated, saveDate);
      await refreshMarketsAndPrices();
      setItemName('');
      setStatusMsg(
        `Published ${verificationStatus.toLowerCase()} for ${canonicalName} at ${mkt.name} (${priceTrend}).`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? `Could not save: ${err.message}` : 'Could not save. Please try again.');
    }
  };

  const handleSaveMarket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMktName.trim() || !newMktArea.trim()) return;
    if (!newMktVendors.submit()) return;
    const stateMeta = NIGERIAN_STATES.find((s) => s.state === newMktState);
    const id = `mkt_${Date.now()}`;
    try {
      const res = await supabase
        .from('markets')
        .upsert(
          toRow({
            id,
            name: newMktName.trim(),
            type: newMktType,
            state: newMktState,
            city: stateMeta?.capitalOrHub || newMktState,
            area: newMktArea.trim(),
            ...(newMktAddress.trim() ? { address: newMktAddress.trim() } : {}),
            partnerStatus: newMktPartnerStatus,
            isVerified: newMktPartnerStatus === 'Partnered',
            verifiedVendorsCount: newMktVendors.value!,
            lastUpdated: new Date().toISOString().slice(0, 10),
          })
        )
        .select('id');
      assertDbMutation(res, 'save', 'markets', { exactRows: 1 });
      await refreshMarketsAndPrices();
      setNewMktName('');
      setNewMktArea('');
      setNewMktAddress('');
      setStatusMsg(`${newMktName.trim()} (${newMktState}) onboarded to ChowKart nationwide directory.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? `Could not save: ${err.message}` : 'Could not save. Please try again.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold text-[var(--ck-primary)]">Operations &amp; Store Onboarding</p>
        <h1 className="font-editorial text-2xl sm:text-3xl font-bold mt-1">
          Partner Store &amp; Price Moderation Desk
        </h1>
        <p className="text-sm text-[var(--ck-text-muted)] mt-1">
          Onboard agreeing supermarkets and local markets across all 36 states + FCT Abuja, publish official store prices, and review community submissions.
        </p>
      </div>

      {statusMsg && (
        <div
          role="status"
          className="rounded-2xl border border-[var(--ck-primary)] px-4 py-3 text-xs font-medium"
          style={{ backgroundColor: 'var(--ck-success-bg)', color: 'var(--ck-success-text)' }}
        >
          {statusMsg}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'markets', label: `Onboard Partner Store (${markets.length})` },
            { id: 'prices', label: `Publish Store Price (${marketPrices.length})` },
            { id: 'moderation', label: `Community Submissions (${contributions.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-4 py-2.5 rounded-xl text-xs font-semibold border min-h-[42px] transition-colors ${
              tab === t.id
                ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] border-[var(--ck-primary)]'
                : 'border-[var(--ck-border)] bg-[var(--ck-surface)] text-[var(--ck-text-muted)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'markets' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveMarket}
            className="ck-panel rounded-3xl p-6 grid sm:grid-cols-2 gap-4"
          >
            <div className="sm:col-span-2 flex items-center gap-2.5">
              <Store className="w-5 h-5 text-[var(--ck-primary)]" />
              <h2 className="font-editorial text-xl font-bold">Onboard Agreeing Supermarket or Market</h2>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Store or Market Name</label>
              <input
                type="text"
                required
                value={newMktName}
                onChange={(e) => setNewMktName(e.target.value)}
                placeholder="e.g. Spar Abuja (Wuse II) or Ariaria Food Market"
                className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Venue Type</label>
              <select
                value={newMktType}
                onChange={(e) =>
                  setNewMktType(e.target.value as 'Open Market' | 'Supermarket' | 'Mini-Mart')
                }
                className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
              >
                <option value="Supermarket">Supermarket</option>
                <option value="Open Market">Open Market</option>
                <option value="Mini-Mart">Mini-Mart</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">State / FCT</label>
              <select
                value={newMktState}
                onChange={(e) => setNewMktState(e.target.value)}
                className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
              >
                {NIGERIAN_STATES.map((s) => (
                  <option key={s.state} value={s.state}>
                    {s.state} ({s.capitalOrHub})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">District / Neighbourhood</label>
              <input
                type="text"
                required
                value={newMktArea}
                onChange={(e) => setNewMktArea(e.target.value)}
                placeholder="e.g. Wuse II, New Haven, Bodija"
                className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5">Street / Landmark Address (optional)</label>
              <input
                type="text"
                value={newMktAddress}
                onChange={(e) => setNewMktAddress(e.target.value)}
                placeholder="e.g. Aminu Kano Crescent, Plot 14"
                className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1.5">Partnership Status</label>
                <select
                  value={newMktPartnerStatus}
                  onChange={(e) =>
                    setNewMktPartnerStatus(e.target.value as 'Partnered' | 'Pending' | 'Baseline')
                  }
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3 py-2.5 text-xs min-h-[44px]"
                >
                  <option value="Partnered">Official Partner</option>
                  <option value="Pending">Agreement Pending</option>
                  <option value="Baseline">Sample Baseline</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1.5">Verified Stalls / Branches</label>
                <FigureInput
                  id="new-market-vendors"
                  field={newMktVendors}
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3 py-2.5 text-sm font-mono-num min-h-[44px]"
                />
              </div>
            </div>

            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={!newMktVendors.isValid}
                className="ck-btn-lift px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px] disabled:opacity-60"
              >
                Onboard Store to Directory
              </button>
            </div>
          </form>

          <section className="ck-panel rounded-3xl overflow-hidden">
            <div className="p-5 border-b border-[var(--ck-border)]">
              <h3 className="font-editorial text-lg font-bold">Onboarded Directory ({markets.length})</h3>
            </div>
            <div className="divide-y divide-[var(--ck-border)] max-h-96 overflow-y-auto">
              {markets.map((m) => (
                <div key={m.id} className="p-4 sm:px-5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-semibold text-sm flex items-center gap-1.5">
                      <span>{m.name}</span>
                      {m.isVerified && <BadgeCheck className="w-4 h-4 text-[var(--ck-primary)]" />}
                    </p>
                    <p className="text-[var(--ck-text-muted)]">
                      {m.type} · {m.area}, {m.state}
                      {m.address ? ` · ${m.address}` : ''}
                    </p>
                  </div>
                  <span className="font-semibold text-[var(--ck-primary)]">
                    {m.partnerStatus || (m.isVerified ? 'Verified' : 'Baseline')}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'prices' && (
        <form
          onSubmit={handleSaveAdminPrice}
          className="ck-panel rounded-3xl p-6 grid sm:grid-cols-2 gap-4"
        >
          <h2 className="sm:col-span-2 font-editorial text-xl font-bold">Publish Partner Store or Market Price</h2>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Store / Market</label>
            <select
              value={mktId}
              onChange={(e) => setMktId(e.target.value)}
              className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
            >
              {markets.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.state})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Food Item Name</label>
            <input
              type="text"
              required
              list="admin-food-catalog-list"
              value={itemName}
              onChange={(e) => {
                const next = e.target.value;
                setItemName(next);
                const hit = FOOD_CATALOG.find(
                  (f) => normalizeFoodKey(f.name) === normalizeFoodKey(next)
                );
                if (hit) {
                  setCategory(hit.category);
                  setUnit(hit.defaultUnit);
                }
              }}
              placeholder="e.g. Honey Beans (Oloyin)"
              className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
            />
            <datalist id="admin-food-catalog-list">
              {FOOD_CATALOG.map((f) => (
                <option key={f.id} value={f.name} />
              ))}
            </datalist>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as GroceryCategory)}
              className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
            >
              {['Grains & Staples', 'Vegetables', 'Proteins', 'Oils & Seasonings', 'Fruits', 'Other Essentials'].map(
                (c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                )
              )}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Unit &amp; Verification Label</label>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3 py-2 text-sm min-h-[44px]"
              />
              <select
                value={verificationStatus}
                onChange={(e) =>
                  setVerificationStatus(
                    e.target.value as 'Verified Price' | 'Partner Supermarket' | 'Sample Price'
                  )
                }
                className="rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-2.5 py-2 text-xs min-h-[44px]"
              >
                <option value="Partner Supermarket">Partner Supermarket</option>
                <option value="Verified Price">Verified Price</option>
                <option value="Sample Price">Sample Price</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Min Price (₦)</label>
            <FigureInput
              id="admin-price-min"
              field={priceMin}
              className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm font-mono-num min-h-[44px]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Max Price (₦)</label>
            <FigureInput
              id="admin-price-max"
              field={priceMax}
              className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm font-mono-num min-h-[44px]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5">Date Observed</label>
            <input
              type="date"
              required
              value={recordedAt}
              onChange={(e) => setRecordedAt(e.target.value)}
              className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={!priceMin.isValid || !priceMax.isValid}
              className="ck-btn-lift px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px] disabled:opacity-60"
            >
              Publish Price Record
            </button>
          </div>
        </form>
      )}

      {tab === 'moderation' && (
        <div className="ck-panel rounded-3xl divide-y divide-[var(--ck-border)] overflow-hidden">
          {contributions.length === 0 ? (
            <p className="p-8 text-sm text-[var(--ck-text-muted)]">No community price submissions yet.</p>
          ) : (
            contributions.map((c) => (
              <div key={c.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="font-semibold text-sm sm:text-base">
                    {c.itemName} · {c.unit}
                  </p>
                  <p className="text-xs text-[var(--ck-text-muted)]">
                    {c.marketName} ({c.locationArea}) · Observed {c.dateObserved} · Status:{' '}
                    <span className="font-semibold text-[var(--ck-text)]">{c.moderationStatus}</span>
                  </p>
                  <p className="font-mono-num text-sm font-bold">
                    {formatNaira(c.priceMin)}–{formatNaira(c.priceMax)}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void moderateContribution(c, 'approved')}
                    className="ck-btn-lift inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-xs font-semibold min-h-[40px]"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void moderateContribution(c, 'flagged')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--ck-border)] text-xs font-semibold min-h-[40px]"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>Flag</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void moderateContribution(c, 'rejected')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[var(--ck-danger)] text-[var(--ck-danger)] text-xs font-semibold min-h-[40px]"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
