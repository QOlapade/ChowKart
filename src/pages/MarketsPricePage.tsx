import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Plus, Search, Store, TrendingDown, TrendingUp } from 'lucide-react';
import { DEFAULT_MARKET_ID, FOOD_CATALOG, NIGERIAN_STATES, NIGERIAN_UNIT_GUIDE } from '../data/nigerianCatalog';
import { FigureInput } from '../components/FigureInput.js';
import { MarketFreshness } from '../components/MarketFreshness';
import { useFigureInput } from '../hooks/useFigureInput.js';
import { isOlderThan14Days } from '../lib/marketFreshness';
import { defaultMarketState } from '../lib/marketArea';
import { isSamplePrice, MAX_VERIFIED_VENDORS_PER_MARKET } from '../lib/marketPrices';
import { useAuth } from '../context/AuthContext';
import { usePlan } from '../context/PlanContext';
import { fromRow, supabase, throwDbError, toRow } from '../lib/supabase';
import { FIGURE_LIMITS } from '../lib/figureInput.js';
import { formatNaira } from '../lib/plannerEngine';
import type { GroceryCategory, MarketVendor } from '../types/chowkart';

export const MarketsPricePage: React.FC = () => {
  const { user, profile, isGuest } = useAuth();
  const { markets, marketPrices } = usePlan();

  const [stateFilter, setStateFilterRaw] = useState<string>(() => defaultMarketState(profile, markets));
  // Follow the profile's state until the user picks one; the profile can load after this page.
  const stateTouched = useRef(false);
  const setStateFilter = (value: string) => {
    stateTouched.current = true;
    setStateFilterRaw(value);
  };
  useEffect(() => {
    if (!stateTouched.current) setStateFilterRaw(defaultMarketState(profile, markets));
  }, [profile, markets]);
  const [venueFilter, setVenueFilter] = useState<'All' | 'Open Market' | 'Supermarket' | 'Mini-Mart'>('All');
  const [selectedMarketId, setSelectedMarketId] = useState(
    profile?.preferredMarketId || markets[0]?.id || DEFAULT_MARKET_ID
  );
  const [search, setSearch] = useState('');
  const [showContribute, setShowContribute] = useState(false);
  const [verifiedVendors, setVerifiedVendors] = useState<MarketVendor[]>([]);

  const [contribMarket, setContribMarket] = useState('');
  const [contribArea, setContribArea] = useState('');
  const [contribItem, setContribItem] = useState('');
  const [contribUnit, setContribUnit] = useState('derica');
  const contribMin = useFigureInput({ initial: 1400, ...FIGURE_LIMITS.priceNgn, noun: 'Low price' });
  const contribMax = useFigureInput({ initial: 1650, ...FIGURE_LIMITS.priceNgn, noun: 'High price' });
  const [contribDate, setContribDate] = useState(new Date().toISOString().slice(0, 10));
  const [contribNotes, setContribNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void supabase
      .from('vendors')
      .select('*')
      .eq('is_verified', true)
      .order('name')
      .then(({ data, error }) => {
        if (!active || error || !data) return;
        setVerifiedVendors(data.map((r) => fromRow<MarketVendor>(r)));
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleMarkets = useMemo(() => {
    return markets.filter((m) => {
      if (stateFilter !== 'All' && m.state !== stateFilter) return false;
      if (venueFilter !== 'All' && m.type !== venueFilter) return false;
      return true;
    });
  }, [markets, stateFilter, venueFilter]);

  const selectedMarket =
    visibleMarkets.find((m) => m.id === selectedMarketId) || visibleMarkets[0] || null;

  const selectedMarketVendors = useMemo(() => {
    if (!selectedMarket) return [];
    return verifiedVendors
      .filter((v) => v.marketId === selectedMarket.id)
      .slice(0, MAX_VERIFIED_VENDORS_PER_MARKET);
  }, [verifiedVendors, selectedMarket]);

  const filteredPrices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return marketPrices
      .filter((p) => {
        if (p.marketId !== selectedMarket?.id) return false;
        if (q && !p.foodItemName.toLowerCase().includes(q) && !p.category.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => Number(isSamplePrice(a)) - Number(isSamplePrice(b)));
  }, [marketPrices, search, selectedMarket]);

  const handleSubmitContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || isGuest) return;
    const minOk = contribMin.submit();
    const maxOk = contribMax.submit();
    if (!minOk || !maxOk) return;
    setSubmitting(true);
    setSubmitStatus(null);
    const id = `pc_${Date.now()}`;
    const cat =
      (FOOD_CATALOG.find((f) => f.name === contribItem)?.category as GroceryCategory) ||
      'Grains & Staples';

    try {
      const { error: idError } = await supabase.from('price_contributions').insert(
        toRow({
          id,
          submittedByUid: user.uid,
          marketName: contribMarket.trim(),
          locationArea: contribArea.trim(),
          itemName: contribItem.trim(),
          category: cat,
          unit: contribUnit,
          priceMin: contribMin.value!,
          priceMax: Math.max(contribMin.value!, contribMax.value!),
          dateObserved: contribDate,
          notes: contribNotes.trim().slice(0, 300),
          moderationStatus: 'pending',
        })
      );
      throwDbError(idError, 'save', 'price_contributions');
      setSubmitStatus(
        'Thank you! Your price observation was submitted for team review and is labelled pending until verified.'
      );
      setContribNotes('');
      setShowContribute(false);
    } catch (err) {
      setSubmitStatus(err instanceof Error ? `Could not send your price: ${err.message}` : 'Could not send your price. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Editorial Nationwide Market Banner */}
      <section className="ck-panel rounded-3xl overflow-hidden grid lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between space-y-5">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[var(--ck-primary)]">
              Nationwide Nigerian Price Intelligence · 36 States + FCT
            </p>
            <h1 className="font-editorial text-2xl sm:text-3xl font-bold leading-tight">
              Compare local open markets &amp; major supermarkets before you shop
            </h1>
            <p className="text-sm text-[var(--ck-text-muted)] leading-relaxed max-w-xl">
              Explore regional baselines alongside onboarded supermarkets (Shoprite, Spar, Market Square, Prince Ebeano, Next Cash &amp; Carry, Sahad Stores, Justrite, Bokku) in authentic dericas, mudus, paint rubbers, and tubers.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (!showContribute && selectedMarket) {
                  setContribMarket(selectedMarket.name);
                  setContribArea(`${selectedMarket.area}, ${selectedMarket.state}`);
                }
                setShowContribute((s) => !s);
              }}
              className="ck-btn-lift inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-xs font-semibold min-h-[44px]"
            >
              <Plus className="w-4 h-4" />
              <span>{showContribute ? 'Close Observation Form' : 'Report a Store or Market Price'}</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[190px] lg:min-h-full overflow-hidden border-t lg:border-t-0 lg:border-l border-[var(--ck-border)]">
          <img
            src="/src/assets/images/market_abundance_lagos_1795903313068.jpg"
            alt="Vibrant sunlit Nigerian market produce display"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </section>

      {/* Transparency + Unit Reference Strip */}
      <div className="grid lg:grid-cols-12 gap-4">
        <div
          className="lg:col-span-6 rounded-2xl border border-[var(--ck-border)] p-4 sm:px-5 text-xs space-y-1.5"
          style={{ backgroundColor: 'var(--ck-warn-bg)', color: 'var(--ck-warn-text)' }}
        >
          <p className="font-bold">Sample Price vs Partner Store Transparency</p>
          <p className="leading-relaxed">
            Entries labelled <strong>Sample Price</strong> are baseline reference ranges, not live vendor feeds. Partner supermarkets and verified markets onboarded by our operations team carry official <strong>Partner Supermarket</strong> or <strong>Verified Price</strong> status.
          </p>
        </div>

        <div className="lg:col-span-6 ck-panel rounded-2xl p-4 sm:px-5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          {NIGERIAN_UNIT_GUIDE.map((u) => (
            <div key={u.unit} className="space-y-0.5">
              <p className="font-bold text-[var(--ck-primary)]">{u.unit}</p>
              <p className="text-[11px] text-[var(--ck-text-muted)] leading-snug">{u.approx}</p>
            </div>
          ))}
        </div>
      </div>

      {submitStatus && (
        <div
          role="status"
          className="rounded-2xl border border-[var(--ck-primary)] p-4 text-xs font-medium"
          style={{ backgroundColor: 'var(--ck-success-bg)', color: 'var(--ck-success-text)' }}
        >
          {submitStatus}
        </div>
      )}

      {/* Community Price Contribution Form */}
      {showContribute && (
        <section className="ck-panel rounded-3xl p-6 space-y-4">
          <h2 className="font-editorial text-xl font-bold">Submit a Local Price Observation</h2>
          {!user || isGuest ? (
            <p className="text-sm text-[var(--ck-text-muted)]">
              Please{' '}
              <Link to="/register" className="underline font-semibold text-[var(--ck-primary)]">
                sign up with your email
              </Link>{' '}
              or{' '}
              <Link to="/login" className="underline font-semibold text-[var(--ck-primary)]">
                sign in
              </Link>{' '}
              to submit price observations anywhere in Nigeria.
            </p>
          ) : (
            <form onSubmit={handleSubmitContribution} className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">Market or Supermarket Name</label>
                <input
                  type="text"
                  required
                  value={contribMarket}
                  onChange={(e) => setContribMarket(e.target.value)}
                  placeholder="e.g. Wuse Market, Shoprite Ikeja, or Spar Enugu"
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">City &amp; State</label>
                <input
                  type="text"
                  required
                  value={contribArea}
                  onChange={(e) => setContribArea(e.target.value)}
                  placeholder="e.g. Garki, FCT Abuja"
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Food Item</label>
                <input
                  type="text"
                  required
                  value={contribItem}
                  onChange={(e) => setContribItem(e.target.value)}
                  list="catalog-items-list"
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
                />
                <datalist id="catalog-items-list">
                  {FOOD_CATALOG.map((f) => (
                    <option key={f.id} value={f.name} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Unit</label>
                <select
                  value={contribUnit}
                  onChange={(e) => setContribUnit(e.target.value)}
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
                >
                  {['derica', 'mudu', 'paint rubber', 'bunch', 'tuber', 'pieces', 'cups', 'sachet', 'bottle', 'kg'].map(
                    (u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Observed Low Price (₦)</label>
                <FigureInput
                  id="contrib-price-min"
                  field={contribMin}
                  required
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm font-mono-num min-h-[44px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Observed High Price (₦)</label>
                <FigureInput
                  id="contrib-price-max"
                  field={contribMax}
                  required
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm font-mono-num min-h-[44px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Date Observed</label>
                <input
                  type="date"
                  required
                  value={contribDate}
                  onChange={(e) => setContribDate(e.target.value)}
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Notes (optional)</label>
                <input
                  type="text"
                  value={contribNotes}
                  onChange={(e) => setContribNotes(e.target.value)}
                  placeholder="e.g. Morning stall near main gate"
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>
              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={submitting || !contribMin.isValid || !contribMax.isValid}
                  className="ck-btn-lift px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px]"
                >
                  {submitting ? 'Submitting…' : 'Submit for Moderation'}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Nationwide Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter markets by Nigerian State"
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            className="rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] px-3.5 py-2 text-sm font-semibold min-h-[44px]"
          >
            <option value="All">All Nigerian States ({markets.length} venues)</option>
            {NIGERIAN_STATES.map((s) => (
              <option key={s.state} value={s.state}>
                {s.state}
              </option>
            ))}
          </select>

          {(['All', 'Open Market', 'Supermarket', 'Mini-Mart'] as const).map((vt) => (
            <button
              key={vt}
              type="button"
              onClick={() => setVenueFilter(vt)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border min-h-[40px] transition-colors ${
                venueFilter === vt
                  ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] border-[var(--ck-primary)]'
                  : 'bg-[var(--ck-surface)] border-[var(--ck-border)] text-[var(--ck-text-muted)]'
              }`}
            >
              {vt}
            </button>
          ))}
        </div>
      </div>

      {/* Market Selector Cards */}
      {visibleMarkets.length === 0 ? (
        <div className="ck-panel rounded-3xl p-8 text-center space-y-2">
          <Store className="w-8 h-8 text-[var(--ck-primary)] mx-auto" />
          <p className="font-editorial text-lg font-bold">No onboarded stores yet in {stateFilter}</p>
          <p className="text-xs text-[var(--ck-text-muted)] max-w-md mx-auto">
            Our partner operations team is actively onboarding agreeing supermarkets and local markets across all 36 states. You can still plan with custom store names in the Planner or submit a local price observation above!
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {visibleMarkets.map((mkt) => {
            const active = mkt.id === selectedMarket?.id;
            return (
              <button
                key={mkt.id}
                type="button"
                onClick={() => setSelectedMarketId(mkt.id)}
                className={`ck-btn-lift text-left p-4 rounded-2xl border transition-colors space-y-1.5 ${
                  active
                    ? 'border-[var(--ck-primary)] bg-[var(--ck-success-bg)]/60'
                    : 'border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-editorial font-bold text-base leading-snug">{mkt.name}</span>
                  {mkt.isVerified && <BadgeCheck className="w-4 h-4 text-[var(--ck-primary)] shrink-0" />}
                </div>
                <p className="text-xs text-[var(--ck-text-muted)]">
                  {mkt.type} · {mkt.state}
                </p>
                <p className="text-[11px] text-[var(--ck-text-muted)]">
                  {mkt.area}
                  {mkt.partnerStatus === 'Partnered' ? ' · Official Partner' : ''}
                  {mkt.verifiedVendorsCount > 0
                    ? ` · ${mkt.verifiedVendorsCount} verified vendor${mkt.verifiedVendorsCount === 1 ? '' : 's'}`
                    : ''}
                </p>
                <MarketFreshness marketId={mkt.id} />
              </button>
            );
          })}
        </div>
      )}

      {/* Price Ledger */}
      {selectedMarket && (
        <section className="ck-panel rounded-3xl overflow-hidden">
          <div className="p-5 border-b border-[var(--ck-border)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-editorial font-bold text-xl">
                {selectedMarket.name} ({selectedMarket.state}) Price Guide
              </h2>
              <p className="text-xs text-[var(--ck-text-muted)] mt-0.5">
                Showing {filteredPrices.length} staples in local Nigerian units
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-[var(--ck-text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter staples…"
                className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] pl-9 pr-3 py-2 text-xs min-h-[40px]"
              />
            </div>
          </div>

          {selectedMarketVendors.length > 0 && (
            <div className="px-5 py-3.5 border-b border-[var(--ck-border)] bg-[var(--ck-success-bg)]/45 space-y-2">
              <p className="text-xs font-bold text-[var(--ck-success-text)] flex items-center gap-1.5">
                <BadgeCheck className="w-4 h-4 text-[var(--ck-primary)]" />
                <span>
                  Verified Vendors at {selectedMarket.name} ({selectedMarketVendors.length}/{MAX_VERIFIED_VENDORS_PER_MARKET})
                </span>
              </p>
              <div className="flex flex-wrap gap-2">
                {selectedMarketVendors.map((v) => (
                  <div
                    key={v.id}
                    className="rounded-xl border border-[var(--ck-primary)]/30 bg-[var(--ck-surface)] px-3 py-2 text-xs"
                  >
                    <p className="font-semibold flex items-center gap-1">
                      <BadgeCheck className="w-3.5 h-3.5 text-[var(--ck-primary)] shrink-0" />
                      <span>{v.name}</span>
                    </p>
                    {(v.stallLocation || v.specialty) && (
                      <p className="text-[11px] text-[var(--ck-text-muted)]">
                        {[v.specialty, v.stallLocation].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="divide-y divide-[var(--ck-border)]">
            {filteredPrices.map((p) => {
              const outdated = isOlderThan14Days(p.recordedAt);
              return (
                <div
                  key={p.id}
                  className="p-4 sm:px-5 flex flex-wrap items-center justify-between gap-3 hover:bg-[var(--ck-bg)]/45 transition-colors"
                >
                  <div className="space-y-0.5">
                    <p className="font-semibold text-sm sm:text-base">{p.foodItemName}</p>
                    <p className="text-xs text-[var(--ck-text-muted)]">
                      Per {p.unit} · {p.verificationStatus} · Recorded {p.recordedAt}
                      {outdated ? ' · Possibly outdated (>14 days)' : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-4">
                    {p.priceTrend === 'increased' && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ck-danger)]">
                        <TrendingUp className="w-3.5 h-3.5" />
                        Increased
                      </span>
                    )}
                    {p.priceTrend === 'reduced' && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ck-primary)]">
                        <TrendingDown className="w-3.5 h-3.5" />
                        Reduced
                      </span>
                    )}
                    <span className="font-mono-num text-sm sm:text-base font-bold">
                      {formatNaira(p.priceMin)}–{formatNaira(p.priceMax)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
