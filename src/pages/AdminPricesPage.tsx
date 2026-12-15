import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Check, Flag, Pencil, Search, ShieldAlert, Store, Trash2, X } from 'lucide-react';
import { DEFAULT_MARKET_ID, FOOD_CATALOG, NIGERIAN_STATES, SAMPLE_MARKETS } from '../data/nigerianCatalog';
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
  MAX_VERIFIED_VENDORS_PER_MARKET,
  normalizeFoodKey,
  validatePriceObservation,
} from '../lib/marketPrices';
import { formatNaira } from '../lib/plannerEngine';
import type { GroceryCategory, Market, MarketPrice, MarketVendor, PriceContribution } from '../types/chowkart';

const SAMPLE_MARKET_IDS = new Set(SAMPLE_MARKETS.map((m) => m.id));

export const AdminPricesPage: React.FC = () => {
  const { isAdmin, user } = useAuth();
  const { markets, marketPrices, refreshMarketsAndPrices } = usePlan();

  const [tab, setTab] = useState<'moderation' | 'prices' | 'markets' | 'vendors'>('markets');
  const [contributions, setContributions] = useState<PriceContribution[]>([]);
  const [pendingTeamPrices, setPendingTeamPrices] = useState<MarketPrice[]>([]);
  const [vendors, setVendors] = useState<MarketVendor[]>([]);
  const [dbMarketIds, setDbMarketIds] = useState<Set<string>>(() => new Set());
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Admin Add/Update Price Form (supports FR-16 Save as Pending vs Approve & Publish)
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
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
  const [priceSearch, setPriceSearch] = useState('');
  const [priceMarketFilter, setPriceMarketFilter] = useState<string>('ALL');
  const [liveOnlyPrices, setLiveOnlyPrices] = useState(false);

  // Backend Store & Market Partner Onboarding Form
  const [editingMarketId, setEditingMarketId] = useState<string | null>(null);
  const [marketSearch, setMarketSearch] = useState('');
  const [newMktName, setNewMktName] = useState('');
  const [newMktType, setNewMktType] = useState<'Open Market' | 'Supermarket' | 'Mini-Mart'>('Supermarket');
  const [newMktState, setNewMktState] = useState('Lagos');
  const [newMktArea, setNewMktArea] = useState('');
  const [newMktAddress, setNewMktAddress] = useState('');
  const [newMktPartnerStatus, setNewMktPartnerStatus] = useState<'Partnered' | 'Pending' | 'Baseline'>('Partnered');
  const newMktVendors = useFigureInput({ initial: 0, ...FIGURE_LIMITS.vendorCount, noun: 'Verified stalls' });

  // Verified Vendors Form (FR-20: up to 5 verified vendors per market)
  const [editingVendorId, setEditingVendorId] = useState<string | null>(null);
  const [vendorMarketId, setVendorMarketId] = useState(markets[0]?.id || DEFAULT_MARKET_ID);
  const [vendorName, setVendorName] = useState('');
  const [vendorStall, setVendorStall] = useState('');
  const [vendorSpecialty, setVendorSpecialty] = useState('');
  const [vendorPhone, setVendorPhone] = useState('');
  const [vendorVerified, setVendorVerified] = useState(true);

  const loadContributions = useCallback(async () => {
    const [contribRes, dbMktsRes, pendingPricesRes, vendorsRes] = await Promise.all([
      supabase.from('price_contributions').select('*').order('created_at', { ascending: false }),
      supabase.from('markets').select('id'),
      supabase
        .from('market_prices')
        .select('*')
        .eq('approval_status', 'pending')
        .order('created_at', { ascending: false }),
      supabase.from('vendors').select('*').order('created_at', { ascending: false }),
    ]);
    if (contribRes.error) {
      console.error('Could not load price reports', contribRes.error.message);
    } else {
      setContributions((contribRes.data || []).map((r) => fromRow<PriceContribution>(r)));
    }
    if (!dbMktsRes.error && dbMktsRes.data) {
      setDbMarketIds(new Set(dbMktsRes.data.map((r) => String((r as { id: string }).id))));
    }
    if (!pendingPricesRes.error && pendingPricesRes.data) {
      setPendingTeamPrices(pendingPricesRes.data.map((r) => fromRow<MarketPrice>(r)));
    }
    if (!vendorsRes.error && vendorsRes.data) {
      setVendors(vendorsRes.data.map((r) => fromRow<MarketVendor>(r)));
    }
  }, []);

  useEffect(() => {
    if (!isAdmin || !user) return;
    void loadContributions();
  }, [isAdmin, user, loadContributions]);

  const filteredDirectoryMarkets = useMemo(() => {
    const q = marketSearch.trim().toLowerCase();
    if (!q) return markets;
    return markets.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.state.toLowerCase().includes(q) ||
        m.area.toLowerCase().includes(q)
    );
  }, [markets, marketSearch]);

  const filteredLedgerPrices = useMemo(() => {
    const q = priceSearch.trim().toLowerCase();
    return marketPrices
      .filter((p) => {
        if (liveOnlyPrices && isSamplePrice(p)) return false;
        if (priceMarketFilter !== 'ALL' && p.marketId !== priceMarketFilter) return false;
        if (
          q &&
          !p.foodItemName.toLowerCase().includes(q) &&
          !p.marketName.toLowerCase().includes(q) &&
          !p.category.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => Number(isSamplePrice(a)) - Number(isSamplePrice(b)) || a.foodItemName.localeCompare(b.foodItemName));
  }, [marketPrices, liveOnlyPrices, priceMarketFilter, priceSearch]);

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

  const resetMarketForm = () => {
    setEditingMarketId(null);
    setNewMktName('');
    setNewMktType('Supermarket');
    setNewMktState('Lagos');
    setNewMktArea('');
    setNewMktAddress('');
    setNewMktPartnerStatus('Partnered');
    newMktVendors.reset(1);
  };

  const startEditMarket = (m: Market) => {
    setEditingMarketId(m.id);
    setNewMktName(m.name);
    setNewMktType(m.type);
    setNewMktState(m.state);
    setNewMktArea(m.area);
    setNewMktAddress(m.address || '');
    setNewMktPartnerStatus(m.partnerStatus || (m.isVerified ? 'Partnered' : 'Baseline'));
    newMktVendors.reset(m.verifiedVendorsCount ?? 0);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteMarket = async (m: Market) => {
    const isBaseline = SAMPLE_MARKET_IDS.has(m.id);
    const ok = window.confirm(
      isBaseline
        ? `Revert "${m.name}" to built-in baseline? This removes the live database record and any published prices linked to it.`
        : `Delete "${m.name}" (${m.state}) and all its published prices from the directory?`
    );
    if (!ok) return;
    try {
      const res = await supabase.from('markets').delete().eq('id', m.id).select('id');
      assertDbMutation(res, 'delete', 'markets', { exactRows: 1 });
      if (editingMarketId === m.id) resetMarketForm();
      await Promise.all([refreshMarketsAndPrices(), loadContributions()]);
      setStatusMsg(
        isBaseline
          ? `Reverted "${m.name}" to built-in baseline.`
          : `Deleted "${m.name}" from the directory.`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? `Could not delete: ${err.message}` : 'Could not delete market.');
    }
  };

  const resetPriceForm = () => {
    setEditingPriceId(null);
    setItemName('');
    setRecordedAt(new Date().toISOString().slice(0, 10));
  };

  const startEditPrice = (p: MarketPrice) => {
    setEditingPriceId(isSamplePrice(p) ? null : p.id);
    setMktId(p.marketId);
    setItemName(p.foodItemName);
    setCategory(p.category);
    setUnit(p.unit);
    priceMin.reset(p.priceMin);
    priceMax.reset(p.priceMax);
    setRecordedAt(p.recordedAt || new Date().toISOString().slice(0, 10));
    setVerificationStatus(
      p.verificationStatus === 'Partner Supermarket' ||
        p.verificationStatus === 'Verified Price' ||
        p.verificationStatus === 'Sample Price'
        ? p.verificationStatus
        : 'Verified Price'
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeletePrice = async (p: MarketPrice) => {
    const ok = window.confirm(
      `Delete the published price for "${p.foodItemName}" at ${p.marketName}?`
    );
    if (!ok) return;
    try {
      const res = await supabase.from('market_prices').delete().eq('id', p.id).select('id');
      assertDbMutation(res, 'delete', 'market_prices', { exactRows: 1 });
      if (editingPriceId === p.id) resetPriceForm();
      await refreshMarketsAndPrices();
      setStatusMsg(`Deleted published price for ${p.foodItemName} at ${p.marketName}.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? `Could not delete: ${err.message}` : 'Could not delete price.');
    }
  };

  const moderateContribution = async (
    c: PriceContribution,
    status: 'approved' | 'rejected' | 'flagged'
  ) => {
    try {
      if (status === 'approved') {
        const validation = validatePriceObservation(c.priceMin, c.priceMax, c.dateObserved);
        if (!validation.valid) {
          setStatusMsg(`Cannot approve ${c.itemName}: ${validation.reason}`);
          return;
        }
      }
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

  const saveAdminPrice = async (approvalStatus: 'pending' | 'approved') => {
    const trimmedName = itemName.trim();
    if (!trimmedName) return;
    const minOk = priceMin.submit();
    const maxOk = priceMax.submit();
    if (!minOk || !maxOk) return;
    const mkt = markets.find((m) => m.id === mktId);
    if (!mkt) {
      setStatusMsg('Cannot save price: select a valid onboarded market. Prices are never assigned to a different market automatically.');
      return;
    }
    const catalogItem = FOOD_CATALOG.find((f) => normalizeFoodKey(f.name) === normalizeFoodKey(trimmedName));
    const canonicalName = catalogItem?.name || trimmedName;
    const editingExisting = editingPriceId ? marketPrices.find((p) => p.id === editingPriceId) : undefined;
    if (editingExisting && (
      editingExisting.marketId !== mkt.id ||
      normalizeFoodKey(editingExisting.foodItemName) !== normalizeFoodKey(canonicalName)
    )) {
      setStatusMsg('Cannot save this edit: the market and food item must match the original price record. Start a new price entry instead.');
      return;
    }
    const existing = editingExisting || findExistingPriceForMarket(mkt.id, canonicalName);
    const safeMin = priceMin.value!;
    const safeMax = Math.max(safeMin, priceMax.value!);
    const { previousPriceAvg, priceTrend } = computePriceTrend(safeMin, safeMax, unit, existing, catalogItem);
    // Keep pending drafts on a separate ID so existing approved shopper prices stay uninterrupted until approved.
    const id =
      approvalStatus === 'pending'
        ? editingPriceId && editingPriceId.startsWith('mp_pending_')
          ? editingPriceId
          : `mp_pending_${Date.now()}`
        : editingPriceId && !editingPriceId.startsWith('mp_pending_')
        ? editingPriceId
        : existing && !isSamplePrice(existing)
        ? existing.id
        : canonicalMarketPriceId(mkt.id, canonicalName);
    const saveDate = recordedAt || new Date().toISOString().slice(0, 10);
    const validation = validatePriceObservation(safeMin, safeMax, saveDate);
    if (!validation.valid) {
      setStatusMsg(`Cannot save price: ${validation.reason}`);
      return;
    }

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
            approvalStatus,
            submittedBy: user?.uid || null,
            approvedBy: approvalStatus === 'approved' ? user?.uid || null : null,
            approvedAt: approvalStatus === 'approved' ? new Date().toISOString() : null,
            sourceLabel: `${verificationStatus} · ${mkt.name}`,
            recordedAt: saveDate,
          })
        )
        .select('id');
      assertDbMutation(res, 'save', 'market_prices', { exactRows: 1 });
      if (approvalStatus === 'approved') {
        await syncMarketLastUpdated(mkt.id, mkt.lastUpdated, saveDate);
      }
      await Promise.all([refreshMarketsAndPrices(), loadContributions()]);
      const wasEdit = Boolean(editingPriceId);
      resetPriceForm();
      setStatusMsg(
        approvalStatus === 'pending'
          ? `Saved "${canonicalName}" at ${mkt.name} as pending approval (hidden from shoppers until approved).`
          : `${wasEdit ? 'Updated' : 'Published'} ${verificationStatus.toLowerCase()} for ${canonicalName} at ${mkt.name} (${priceTrend}).`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? `Could not save: ${err.message}` : 'Could not save. Please try again.');
    }
  };

  const handleSaveAdminPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveAdminPrice('approved');
  };

  const reviewTeamPrice = async (p: MarketPrice, decision: 'approved' | 'rejected') => {
    try {
      if (decision === 'rejected') {
        const res = await supabase
          .from('market_prices')
          .update({ approval_status: 'rejected' })
          .eq('id', p.id)
          .select('id');
        assertDbMutation(res, 'update', 'market_prices', { exactRows: 1 });
        await loadContributions();
        setStatusMsg(`Rejected pending price for ${p.foodItemName} at ${p.marketName}.`);
        return;
      }

      const validation = validatePriceObservation(p.priceMin, p.priceMax, p.recordedAt);
      if (!validation.valid) {
        setStatusMsg(`Cannot approve ${p.foodItemName}: ${validation.reason}`);
        return;
      }
      const mkt = markets.find((m) => m.id === p.marketId);
      if (!mkt) {
        setStatusMsg(`Cannot approve ${p.foodItemName}: its original market is no longer available.`);
        return;
      }
      const catalogItem = FOOD_CATALOG.find(
        (f) => normalizeFoodKey(f.name) === normalizeFoodKey(p.foodItemName)
      );
      const existingApproved = findExistingPriceForMarket(p.marketId, p.foodItemName);
      const { previousPriceAvg, priceTrend } = computePriceTrend(
        p.priceMin,
        p.priceMax,
        p.unit,
        existingApproved,
        catalogItem
      );
      const canonicalId =
        existingApproved && !isSamplePrice(existingApproved)
          ? existingApproved.id
          : canonicalMarketPriceId(p.marketId, p.foodItemName);

      const upsertRes = await supabase
        .from('market_prices')
        .upsert(
          toRow({
            id: canonicalId,
            marketId: p.marketId,
            marketName: p.marketName,
            locationArea: p.locationArea,
            foodItemName: catalogItem?.name || p.foodItemName,
            category: p.category,
            unit: p.unit,
            priceMin: p.priceMin,
            priceMax: p.priceMax,
            previousPriceAvg,
            priceTrend,
            verificationStatus: p.verificationStatus,
            approvalStatus: 'approved',
            submittedBy: p.submittedBy || null,
            approvedBy: user?.uid || null,
            approvedAt: new Date().toISOString(),
            sourceLabel: p.sourceLabel || `${p.verificationStatus} · ${p.marketName}`,
            recordedAt: p.recordedAt,
          })
        )
        .select('id');
      assertDbMutation(upsertRes, 'save', 'market_prices', { exactRows: 1 });

      if (p.id !== canonicalId) {
        const delPendingRes = await supabase
          .from('market_prices')
          .delete()
          .eq('id', p.id)
          .select('id');
        assertDbMutation(delPendingRes, 'delete', 'market_prices', { exactRows: 1 });
      }
      if (mkt) {
        await syncMarketLastUpdated(mkt.id, mkt.lastUpdated, p.recordedAt);
      }
      await Promise.all([refreshMarketsAndPrices(), loadContributions()]);
      setStatusMsg(`Approved & published ${p.foodItemName} at ${p.marketName} (${priceTrend}).`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? `Could not review price: ${err.message}` : 'Could not update price.');
    }
  };

  const resetVendorForm = () => {
    setEditingVendorId(null);
    setVendorName('');
    setVendorStall('');
    setVendorSpecialty('');
    setVendorPhone('');
    setVendorVerified(true);
  };

  const startEditVendor = (v: MarketVendor) => {
    setEditingVendorId(v.id);
    setVendorMarketId(v.marketId);
    setVendorName(v.name);
    setVendorStall(v.stallLocation || '');
    setVendorSpecialty(v.specialty || '');
    setVendorPhone(v.phone || '');
    setVendorVerified(v.isVerified);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorName.trim()) return;
    const marketVerifiedCount = vendors.filter(
      (v) => v.marketId === vendorMarketId && v.isVerified && v.id !== editingVendorId
    ).length;
    if (vendorVerified && marketVerifiedCount >= MAX_VERIFIED_VENDORS_PER_MARKET) {
      setStatusMsg(
        `FR-20 limit reached: a market can have at most ${MAX_VERIFIED_VENDORS_PER_MARKET} verified vendors. Unverify or remove one first.`
      );
      return;
    }
    const id = editingVendorId || `vnd_${Date.now()}`;
    const wasEdit = Boolean(editingVendorId);
    try {
      const res = await supabase
        .from('vendors')
        .upsert(
          toRow({
            id,
            marketId: vendorMarketId,
            name: vendorName.trim(),
            stallLocation: vendorStall.trim(),
            specialty: vendorSpecialty.trim(),
            phone: vendorPhone.trim() || null,
            isVerified: vendorVerified,
          })
        )
        .select('id');
      assertDbMutation(res, 'save', 'vendors', { exactRows: 1 });
      await Promise.all([refreshMarketsAndPrices(), loadContributions()]);
      const savedName = vendorName.trim();
      resetVendorForm();
      setStatusMsg(`${wasEdit ? 'Updated' : 'Added'} vendor "${savedName}".`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? `Could not save vendor: ${err.message}` : 'Could not save vendor.');
    }
  };

  const handleToggleVendorVerified = async (v: MarketVendor) => {
    const nextVerified = !v.isVerified;
    if (nextVerified) {
      const count = vendors.filter((x) => x.marketId === v.marketId && x.isVerified && x.id !== v.id).length;
      if (count >= MAX_VERIFIED_VENDORS_PER_MARKET) {
        setStatusMsg(
          `FR-20 limit reached: this market already has ${MAX_VERIFIED_VENDORS_PER_MARKET} verified vendors.`
        );
        return;
      }
    }
    try {
      const res = await supabase
        .from('vendors')
        .update({ is_verified: nextVerified })
        .eq('id', v.id)
        .select('id');
      assertDbMutation(res, 'update', 'vendors', { exactRows: 1 });
      await Promise.all([refreshMarketsAndPrices(), loadContributions()]);
      setStatusMsg(nextVerified ? `Verified "${v.name}".` : `Removed verified badge from "${v.name}".`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? `Could not update vendor: ${err.message}` : 'Could not update vendor.');
    }
  };

  const handleDeleteVendor = async (v: MarketVendor) => {
    if (!window.confirm(`Delete vendor "${v.name}"?`)) return;
    try {
      const res = await supabase.from('vendors').delete().eq('id', v.id).select('id');
      assertDbMutation(res, 'delete', 'vendors', { exactRows: 1 });
      if (editingVendorId === v.id) resetVendorForm();
      await Promise.all([refreshMarketsAndPrices(), loadContributions()]);
      setStatusMsg(`Deleted vendor "${v.name}".`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? `Could not delete vendor: ${err.message}` : 'Could not delete vendor.');
    }
  };

  const handleSaveMarket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMktName.trim() || !newMktArea.trim()) return;
    if (!newMktVendors.submit()) return;
    const stateMeta = NIGERIAN_STATES.find((s) => s.state === newMktState);
    const id = editingMarketId || `mkt_${Date.now()}`;
    const wasEdit = Boolean(editingMarketId);
    const savedName = newMktName.trim();
    const savedState = newMktState;
    try {
      const res = await supabase
        .from('markets')
        .upsert(
          toRow({
            id,
            name: savedName,
            type: newMktType,
            state: savedState,
            city: stateMeta?.capitalOrHub || savedState,
            area: newMktArea.trim(),
            address: newMktAddress.trim() || null,
            partnerStatus: newMktPartnerStatus,
            isVerified: newMktPartnerStatus === 'Partnered',
            verifiedVendorsCount: newMktVendors.value!,
            lastUpdated: new Date().toISOString().slice(0, 10),
          })
        )
        .select('id');
      assertDbMutation(res, 'save', 'markets', { exactRows: 1 });
      await Promise.all([refreshMarketsAndPrices(), loadContributions()]);
      resetMarketForm();
      setStatusMsg(
        wasEdit
          ? `Updated ${savedName} (${savedState}) in the ChowKart directory.`
          : `${savedName} (${savedState}) onboarded to ChowKart nationwide directory.`
      );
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
          Onboard, edit, or remove agreeing supermarkets and local markets across all 36 states + FCT Abuja, manage store prices, and review community submissions.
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
            { id: 'markets', label: `Stores & Markets (${markets.length})` },
            {
              id: 'prices',
              label:
                pendingTeamPrices.length > 0
                  ? `Store Prices (${marketPrices.length} · ${pendingTeamPrices.length} pending)`
                  : `Store Prices (${marketPrices.length})`,
            },
            { id: 'vendors', label: `Verified Vendors (${vendors.length})` },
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
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <Store className="w-5 h-5 text-[var(--ck-primary)]" />
                <h2 className="font-editorial text-xl font-bold">
                  {editingMarketId ? 'Edit Partner Store or Market' : 'Onboard Agreeing Supermarket or Market'}
                </h2>
              </div>
              {editingMarketId && (
                <button
                  type="button"
                  onClick={resetMarketForm}
                  className="px-3 py-1.5 rounded-xl border border-[var(--ck-border)] text-xs font-semibold"
                >
                  Cancel edit
                </button>
              )}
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

            <div className="sm:col-span-2 flex justify-end gap-2">
              {editingMarketId && (
                <button
                  type="button"
                  onClick={resetMarketForm}
                  className="px-4 py-2.5 rounded-xl border border-[var(--ck-border)] text-sm font-semibold min-h-[44px]"
                >
                  Cancel
                </button>
              )}
              <button
                type="submit"
                disabled={!newMktVendors.isValid}
                className="ck-btn-lift px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px] disabled:opacity-60"
              >
                {editingMarketId ? 'Save Store Changes' : 'Onboard Store to Directory'}
              </button>
            </div>
          </form>

          <section className="ck-panel rounded-3xl overflow-hidden">
            <div className="p-5 border-b border-[var(--ck-border)] flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-editorial text-lg font-bold">
                Onboarded Directory ({filteredDirectoryMarkets.length})
              </h3>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-[var(--ck-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={marketSearch}
                  onChange={(e) => setMarketSearch(e.target.value)}
                  placeholder="Search stores or states…"
                  aria-label="Search stores or states"
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] pl-9 pr-3 py-2 text-xs min-h-[38px]"
                />
              </div>
            </div>
            <div className="divide-y divide-[var(--ck-border)] max-h-[28rem] overflow-y-auto">
              {filteredDirectoryMarkets.map((m) => {
                const inDb = dbMarketIds.has(m.id);
                const isBaseline = SAMPLE_MARKET_IDS.has(m.id);
                return (
                  <div key={m.id} className="p-4 sm:px-5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-sm flex items-center gap-1.5">
                        <span>{m.name}</span>
                        {m.isVerified && <BadgeCheck className="w-4 h-4 text-[var(--ck-primary)]" />}
                        <span className="px-2 py-0.5 rounded-md bg-[var(--ck-surface-alt)] text-[10px] font-semibold text-[var(--ck-text-muted)]">
                          {inDb ? 'Live DB' : 'Built-in'}
                        </span>
                      </p>
                      <p className="text-[var(--ck-text-muted)]">
                        {m.type} · {m.area}, {m.state}
                        {m.address ? ` · ${m.address}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--ck-primary)] mr-1">
                        {m.partnerStatus || (m.isVerified ? 'Verified' : 'Baseline')}
                      </span>
                      <button
                        type="button"
                        onClick={() => startEditMarket(m)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--ck-border)] hover:bg-[var(--ck-surface-alt)] font-semibold min-h-[36px]"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      {inDb && (
                        <button
                          type="button"
                          onClick={() => void handleDeleteMarket(m)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--ck-danger)] text-[var(--ck-danger)] hover:bg-[var(--ck-danger-bg)] font-semibold min-h-[36px]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>{isBaseline ? 'Revert' : 'Delete'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {tab === 'prices' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveAdminPrice}
            className="ck-panel rounded-3xl p-6 grid sm:grid-cols-2 gap-4"
          >
            <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial text-xl font-bold">
                {editingPriceId ? 'Edit Published Store or Market Price' : 'Publish Partner Store or Market Price'}
              </h2>
              {editingPriceId && (
                <button
                  type="button"
                  onClick={resetPriceForm}
                  className="px-3 py-1.5 rounded-xl border border-[var(--ck-border)] text-xs font-semibold"
                >
                  Cancel edit
                </button>
              )}
            </div>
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
            <div className="sm:col-span-2 flex flex-wrap justify-end gap-2">
              {editingPriceId && (
                <button
                  type="button"
                  onClick={resetPriceForm}
                  className="px-4 py-2.5 rounded-xl border border-[var(--ck-border)] text-sm font-semibold min-h-[44px]"
                >
                  Cancel
                </button>
              )}
              <button
                type="button"
                disabled={!priceMin.isValid || !priceMax.isValid || !itemName.trim()}
                onClick={() => void saveAdminPrice('pending')}
                className="px-4 py-2.5 rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)] text-sm font-semibold min-h-[44px] disabled:opacity-60"
              >
                Save for Approval (Pending)
              </button>
              <button
                type="submit"
                disabled={!priceMin.isValid || !priceMax.isValid}
                className="ck-btn-lift px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px] disabled:opacity-60"
              >
                {editingPriceId ? 'Approve & Update' : 'Approve & Publish Now'}
              </button>
            </div>
          </form>

          {/* FR-16: Pending Team Prices awaiting approval (hidden from shoppers) */}
          {pendingTeamPrices.length > 0 && (
            <section className="ck-panel rounded-3xl overflow-hidden border-[var(--ck-accent)]">
              <div className="p-5 border-b border-[var(--ck-border)]">
                <h3 className="font-editorial text-lg font-bold">
                  Pending Team Prices Awaiting Approval ({pendingTeamPrices.length})
                </h3>
                <p className="text-xs text-[var(--ck-text-muted)]">
                  Hidden from shoppers until approved (FR-16). Approving promotes the entry to the live market ledger and updates trends.
                </p>
              </div>
              <div className="divide-y divide-[var(--ck-border)]">
                {pendingTeamPrices.map((p) => (
                  <div key={p.id} className="p-4 sm:px-5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <p className="font-semibold text-sm flex items-center gap-2">
                        <span>{p.foodItemName}</span>
                        <span
                          className="px-2 py-0.5 rounded-md text-[10px] font-bold"
                          style={{ backgroundColor: 'var(--ck-warn-bg)', color: 'var(--ck-warn-text)' }}
                        >
                          Pending Approval
                        </span>
                      </p>
                      <p className="text-[var(--ck-text-muted)]">
                        {p.marketName} · per {p.unit} · Observed {p.recordedAt}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num font-bold text-sm mr-1">
                        {formatNaira(p.priceMin)}–{formatNaira(p.priceMax)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void reviewTeamPrice(p, 'approved')}
                        className="ck-btn-lift inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] font-semibold min-h-[36px]"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void reviewTeamPrice(p, 'rejected')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--ck-danger)] text-[var(--ck-danger)] font-semibold min-h-[36px]"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Manage Published & Baseline Prices */}
          <section className="ck-panel rounded-3xl overflow-hidden">
            <div className="p-5 border-b border-[var(--ck-border)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-editorial text-lg font-bold">
                    Price Records ({filteredLedgerPrices.length})
                  </h3>
                  <p className="text-xs text-[var(--ck-text-muted)]">
                    Edit any staple to publish or update a live price, or delete live database rows.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={liveOnlyPrices}
                    onChange={(e) => setLiveOnlyPrices(e.target.checked)}
                    className="w-4 h-4 accent-[var(--ck-primary)]"
                  />
                  <span>Live DB prices only</span>
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Filter price records by store"
                  value={priceMarketFilter}
                  onChange={(e) => setPriceMarketFilter(e.target.value)}
                  className="rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3 py-2 text-xs min-h-[38px]"
                >
                  <option value="ALL">All stores ({markets.length})</option>
                  {markets.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.state})
                    </option>
                  ))}
                </select>
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-[var(--ck-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={priceSearch}
                    onChange={(e) => setPriceSearch(e.target.value)}
                    placeholder="Search food item or store…"
                    aria-label="Search price records"
                    className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] pl-9 pr-3 py-2 text-xs min-h-[38px]"
                  />
                </div>
              </div>
            </div>
            <div className="divide-y divide-[var(--ck-border)] max-h-[28rem] overflow-y-auto">
              {filteredLedgerPrices.length === 0 ? (
                <p className="p-6 text-xs text-[var(--ck-text-muted)]">
                  No price records match this filter.
                </p>
              ) : (
                filteredLedgerPrices.slice(0, 120).map((p) => {
                  const live = !isSamplePrice(p);
                  return (
                    <div key={p.id} className="p-4 sm:px-5 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="space-y-0.5">
                        <p className="font-semibold text-sm flex items-center gap-2">
                          <span>{p.foodItemName}</span>
                          <span className="px-2 py-0.5 rounded-md bg-[var(--ck-surface-alt)] text-[10px] font-semibold text-[var(--ck-text-muted)]">
                            {live ? 'Live DB' : 'Sample'}
                          </span>
                        </p>
                        <p className="text-[var(--ck-text-muted)]">
                          {p.marketName} · per {p.unit} · {p.verificationStatus} · {p.recordedAt}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num font-bold text-sm mr-1">
                          {formatNaira(p.priceMin)}–{formatNaira(p.priceMax)}
                        </span>
                        <button
                          type="button"
                          onClick={() => startEditPrice(p)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--ck-border)] hover:bg-[var(--ck-surface-alt)] font-semibold min-h-[36px]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        {live && (
                          <button
                            type="button"
                            onClick={() => void handleDeletePrice(p)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--ck-danger)] text-[var(--ck-danger)] hover:bg-[var(--ck-danger-bg)] font-semibold min-h-[36px]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}

      {tab === 'vendors' && (() => {
        const marketVendors = vendors.filter((v) => v.marketId === vendorMarketId);
        const verifiedCount = marketVendors.filter((v) => v.isVerified).length;
        return (
          <div className="space-y-6">
            <form onSubmit={handleSaveVendor} className="ck-panel rounded-3xl p-6 grid sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-xl font-bold flex items-center gap-2">
                    <BadgeCheck className="w-5 h-5 text-[var(--ck-primary)]" />
                    <span>{editingVendorId ? 'Edit Verified Vendor' : 'Add Verified Market Vendor'}</span>
                  </h2>
                  <p className="text-xs text-[var(--ck-text-muted)] mt-0.5">
                    Each market supports up to {MAX_VERIFIED_VENDORS_PER_MARKET} verified vendors (FR-20). Verified counts sync to market badges automatically.
                  </p>
                </div>
                <span className="px-3 py-1.5 rounded-xl bg-[var(--ck-surface-alt)] text-xs font-mono-num font-bold">
                  {verifiedCount} / {MAX_VERIFIED_VENDORS_PER_MARKET} verified in market
                </span>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">Market / Store</label>
                <select
                  value={vendorMarketId}
                  onChange={(e) => setVendorMarketId(e.target.value)}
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
                <label className="block text-xs font-semibold mb-1.5">Vendor / Stall Name</label>
                <input
                  type="text"
                  required
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="e.g. Mama Ibeji Grains & Beans"
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">Stall Location / Landmark</label>
                <input
                  type="text"
                  value={vendorStall}
                  onChange={(e) => setVendorStall(e.target.value)}
                  placeholder="e.g. Line B, Shop 14 near main gate"
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">Specialty Staples</label>
                <input
                  type="text"
                  value={vendorSpecialty}
                  onChange={(e) => setVendorSpecialty(e.target.value)}
                  placeholder="e.g. Local Rice, Oloyin Beans, Garri"
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">Contact Phone (optional)</label>
                <input
                  type="tel"
                  value={vendorPhone}
                  onChange={(e) => setVendorPhone(e.target.value)}
                  placeholder="e.g. 0803 000 0000"
                  className="w-full rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2.5 text-sm min-h-[44px]"
                />
              </div>

              <label className="flex items-center gap-2.5 self-end pb-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={vendorVerified}
                  onChange={(e) => setVendorVerified(e.target.checked)}
                  className="w-4 h-4 accent-[var(--ck-primary)]"
                />
                <span>Award Verified Vendor Badge (max {MAX_VERIFIED_VENDORS_PER_MARKET} per market)</span>
              </label>

              <div className="sm:col-span-2 flex justify-end gap-2">
                {editingVendorId && (
                  <button
                    type="button"
                    onClick={resetVendorForm}
                    className="px-4 py-2.5 rounded-xl border border-[var(--ck-border)] text-sm font-semibold min-h-[44px]"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  className="ck-btn-lift px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px]"
                >
                  {editingVendorId ? 'Save Vendor Changes' : 'Add Vendor'}
                </button>
              </div>
            </form>

            <section className="ck-panel rounded-3xl overflow-hidden">
              <div className="p-5 border-b border-[var(--ck-border)]">
                <h3 className="font-editorial text-lg font-bold">
                  Vendors in Selected Market ({marketVendors.length})
                </h3>
              </div>
              {marketVendors.length === 0 ? (
                <p className="p-6 text-xs text-[var(--ck-text-muted)]">
                  No vendors registered for this market yet. Add up to {MAX_VERIFIED_VENDORS_PER_MARKET} verified vendors above.
                </p>
              ) : (
                <div className="divide-y divide-[var(--ck-border)]">
                  {marketVendors.map((v) => (
                    <div key={v.id} className="p-4 sm:px-5 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="space-y-0.5">
                        <p className="font-semibold text-sm flex items-center gap-1.5">
                          <span>{v.name}</span>
                          {v.isVerified && <BadgeCheck className="w-4 h-4 text-[var(--ck-primary)]" />}
                        </p>
                        <p className="text-[var(--ck-text-muted)]">
                          {[v.specialty, v.stallLocation, v.phone].filter(Boolean).join(' · ') || 'No extra details'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleToggleVendorVerified(v)}
                          className="px-3 py-1.5 rounded-xl border border-[var(--ck-border)] hover:bg-[var(--ck-surface-alt)] font-semibold min-h-[36px]"
                        >
                          {v.isVerified ? 'Unverify' : 'Verify'}
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditVendor(v)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--ck-border)] hover:bg-[var(--ck-surface-alt)] font-semibold min-h-[36px]"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteVendor(v)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--ck-danger)] text-[var(--ck-danger)] hover:bg-[var(--ck-danger-bg)] font-semibold min-h-[36px]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        );
      })()}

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
