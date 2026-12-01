import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Check,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { SAMPLE_MEAL_TEMPLATES } from '../data/nigerianCatalog';
import { useAuth } from '../context/AuthContext';
import { usePlan } from '../context/PlanContext';
import { useOnlineStatus } from '../hooks/usePWA';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatNaira, recalculateGroceryTotals } from '../lib/plannerEngine';
import type {
  ChowieMessage,
  ChowieThread,
  GroceryCategory,
  ProposedChowieAction,
} from '../types/chowkart';

const SUGGESTED_QUESTIONS = [
  'What can I cook with ₦3,000 for two days?',
  'Can you make my current plan cheaper?',
  'What can I substitute for chicken or Titus fish?',
  'How do I bargain better at my local Nigerian market?',
  'Explain why my grocery list costs this much.',
];

export const ChowiePage: React.FC = () => {
  const { user, profile, isGuest, getIdToken } = useAuth();
  const {
    activePlan,
    groceryItems,
    meals,
    addCustomGroceryItem,
    removeGroceryItem,
    replaceGroceryItem,
    updateGroceryItem,
    replacePlannedMeal,
    updateMealServings,
    regenerateEntirePlan,
  } = usePlan();
  const isOnline = useOnlineStatus();
  const [searchParams] = useSearchParams();

  const [threads, setThreads] = useState<ChowieThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChowieMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const [applyingActionMsgId, setApplyingActionMsgId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const q = searchParams.get('q');
    if (q) setInput(q);
  }, [searchParams]);

  // Subscribe to threads for authenticated users
  useEffect(() => {
    if (!user || isGuest) {
      setThreads([]);
      return;
    }
    const path = `users/${user.uid}/chowieThreads`;
    const q = query(collection(db, 'users', user.uid, 'chowieThreads'), orderBy('updatedAt', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ChowieThread);
        setThreads(list);
        if (list.length > 0 && !activeThreadId) {
          setActiveThreadId(list[0].id);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return () => unsub();
  }, [user, isGuest, activeThreadId]);

  // Subscribe to messages of active thread
  useEffect(() => {
    if (!user || isGuest || !activeThreadId) return;
    const path = `users/${user.uid}/chowieThreads/${activeThreadId}/messages`;
    const q = query(
      collection(db, 'users', user.uid, 'chowieThreads', activeThreadId, 'messages'),
      orderBy('createdAt', 'asc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setMessages(snap.docs.map((d) => d.data() as ChowieMessage));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, path)
    );
    return () => unsub();
  }, [user, isGuest, activeThreadId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const userContextPayload = useMemo(() => {
    const totals = activePlan ? recalculateGroceryTotals(groceryItems, activePlan.totalBudget) : null;
    return {
      location: profile?.locationState
        ? `${profile.locationArea}, ${profile.locationState}`
        : activePlan?.locationArea || 'Nigeria',
      preferredMarket: profile?.preferredMarketName || activePlan?.marketName || 'Local Market',
      household: {
        adults: activePlan?.householdAdults ?? profile?.householdAdults ?? 1,
        children: activePlan?.householdChildren ?? profile?.householdChildren ?? 0,
      },
      dietType: activePlan?.dietType ?? profile?.dietType ?? 'none',
      allergies: activePlan?.allergies ?? profile?.allergies ?? [],
      dislikes: activePlan?.dislikes ?? profile?.dislikes ?? [],
      pantryItems: activePlan?.pantryItems ?? profile?.pantryItems ?? [],
      activePlan: activePlan
        ? {
            title: activePlan.title,
            totalBudgetNgn: activePlan.totalBudget,
            durationDays: activePlan.durationDays,
            estimatedMinTotalNgn: totals?.estimatedMinTotal ?? activePlan.estimatedMinTotal,
            estimatedMaxTotalNgn: totals?.estimatedMaxTotal ?? activePlan.estimatedMaxTotal,
            remainingAtMaxEstimateNgn: totals?.remainingAtMaxEstimate ?? 0,
            groceryItems: groceryItems.map((g) => ({
              name: g.name,
              category: g.category,
              quantity: g.quantity,
              unit: g.unit,
              lineTotalMin: g.lineTotalMin,
              lineTotalMax: g.lineTotalMax,
              isPurchased: g.isPurchased,
            })),
            meals: meals.map((m) => ({
              day: m.dayLabel,
              period: m.period,
              name: m.name,
              servings: m.servings,
              estRangeNgn: [m.estimatedCostMin, m.estimatedCostMax],
            })),
          }
        : null,
    };
  }, [activePlan, groceryItems, meals, profile]);

  const startNewThread = () => {
    setActiveThreadId(null);
    setMessages([]);
    setLastError(null);
  };

  const clearCurrentThread = async () => {
    if (!user || isGuest || !activeThreadId) {
      setMessages([]);
      return;
    }
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'chowieThreads', activeThreadId));
      setActiveThreadId(null);
      setMessages([]);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${user.uid}/chowieThreads/${activeThreadId}`);
    }
  };

  const sendMessage = useCallback(
    async (textOverride?: string) => {
      const content = (textOverride ?? input).trim();
      if (!content || sending) return;
      if (!isOnline) {
        setLastError('Chowie requires an internet connection. Your saved grocery list works offline.');
        return;
      }
      if (!user || isGuest) {
        setLastError('Please sign in or create a free account to chat with Chowie.');
        return;
      }

      setLastError(null);
      setLastFailedPrompt(null);
      if (!textOverride) setInput('');
      setSending(true);

      let threadId = activeThreadId;
      const userMsgId = `msg_${Date.now()}_u`;
      const userMessage: ChowieMessage = {
        id: userMsgId,
        threadId: threadId || 'guest_thread',
        userId: user?.uid || 'guest',
        role: 'user',
        content,
      };

      const historyForApi = [...messages, userMessage].map((m) => ({
        role: m.role,
        content: m.content,
      }));

      try {
        if (user && !isGuest) {
          if (!threadId) {
            threadId = `thr_${Date.now()}`;
            const threadRef = doc(db, 'users', user.uid, 'chowieThreads', threadId);
            await setDoc(threadRef, {
              id: threadId,
              userId: user.uid,
              title: content.slice(0, 60),
              planId: activePlan?.id || null,
              messageCount: 1,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            setActiveThreadId(threadId);
          } else {
            await updateDoc(doc(db, 'users', user.uid, 'chowieThreads', threadId), {
              messageCount: messages.length + 1,
              updatedAt: serverTimestamp(),
            });
          }

          await setDoc(
            doc(db, 'users', user.uid, 'chowieThreads', threadId, 'messages', userMsgId),
            {
              id: userMsgId,
              threadId,
              userId: user.uid,
              role: 'user',
              content,
              actionStatus: 'none',
              createdAt: serverTimestamp(),
            }
          );
        } else {
          setMessages((prev) => [...prev, userMessage]);
        }

        const token = user && !isGuest ? await getIdToken() : null;
        const res = await fetch('/api/chowie/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            messages: historyForApi,
            context: userContextPayload,
          }),
        });

        const data = (await res.json()) as {
          reply?: string;
          proposedActions?: ProposedChowieAction[];
          error?: string;
          message?: string;
        };

        if (!res.ok) {
          setLastError(data.message || 'Chowie could not respond right now.');
          setLastFailedPrompt(content);
          setSending(false);
          return;
        }

        const assistantMsgId = `msg_${Date.now()}_a`;
        const proposed = Array.isArray(data.proposedActions) ? data.proposedActions : [];
        const assistantMsg: ChowieMessage = {
          id: assistantMsgId,
          threadId: threadId || 'guest_thread',
          userId: user?.uid || 'guest',
          role: 'assistant',
          content: data.reply || 'Here is what I found for your plan.',
          proposedActions: proposed,
          actionStatus: proposed.length > 0 ? 'pending' : 'none',
        };

        if (user && !isGuest && threadId) {
          await setDoc(
            doc(db, 'users', user.uid, 'chowieThreads', threadId, 'messages', assistantMsgId),
            {
              ...assistantMsg,
              createdAt: serverTimestamp(),
            }
          );
          await updateDoc(doc(db, 'users', user.uid, 'chowieThreads', threadId), {
            messageCount: messages.length + 2,
            updatedAt: serverTimestamp(),
          });
        } else {
          setMessages((prev) => [...prev, assistantMsg]);
        }
      } catch (err) {
        setLastError(
          err instanceof Error ? err.message : 'Unable to reach Chowie right now. Check your connection.'
        );
        setLastFailedPrompt(content);
      } finally {
        setSending(false);
      }
    },
    [
      activePlan?.id,
      activeThreadId,
      getIdToken,
      input,
      isGuest,
      isOnline,
      messages,
      sending,
      user,
      userContextPayload,
    ]
  );

  const applyProposedActions = async (msg: ChowieMessage) => {
    if (!msg.proposedActions || msg.proposedActions.length === 0) return;
    if (!user || isGuest) {
      setLastError('Sign in to apply Chowie changes to your saved plan.');
      return;
    }

    setApplyingActionMsgId(msg.id);
    try {
      for (const act of msg.proposedActions) {
        const p = act.payload;
        if (act.type === 'propose_add_grocery_item') {
          await addCustomGroceryItem({
            name: String(p.name || 'New Item'),
            category: (p.category as GroceryCategory) || 'Other Essentials',
            quantity: Number(p.quantity) || 1,
            unit: String(p.unit || 'pieces'),
            unitPriceMin: Number(p.estimatedUnitMin) || 300,
            unitPriceMax: Number(p.estimatedUnitMax) || 500,
          });
        } else if (act.type === 'propose_remove_grocery_item') {
          const nameLower = String(p.itemName || '').toLowerCase();
          const match = groceryItems.find((g) => g.name.toLowerCase().includes(nameLower));
          if (match) await removeGroceryItem(match.id);
        } else if (act.type === 'propose_replace_grocery_item') {
          const oldLower = String(p.oldItemName || '').toLowerCase();
          const match = groceryItems.find((g) => g.name.toLowerCase().includes(oldLower));
          if (match) {
            await replaceGroceryItem(match.id, {
              name: String(p.newItemName || 'Replacement'),
              category: (p.newCategory as GroceryCategory) || match.category,
              quantity: Number(p.quantity) || match.quantity,
              unit: String(p.unit || match.unit),
              unitPriceMin: Number(p.estimatedUnitMin) || 300,
              unitPriceMax: Number(p.estimatedUnitMax) || 500,
            });
          }
        } else if (act.type === 'propose_adjust_quantity') {
          const nameLower = String(p.itemName || '').toLowerCase();
          const match = groceryItems.find((g) => g.name.toLowerCase().includes(nameLower));
          if (match) {
            await updateGroceryItem(
              match.id,
              { quantity: Math.max(0.5, Number(p.newQuantity) || match.quantity) },
              `Chowie adjusted ${match.name}`
            );
          }
        } else if (act.type === 'propose_swap_meal') {
          const dayLower = String(p.dayLabel || '').toLowerCase();
          const period = String(p.period || '');
          const mealMatch =
            meals.find((m) => m.dayLabel.toLowerCase() === dayLower && m.period === period) ||
            meals.find((m) => m.period === period);
          const tplMatch =
            SAMPLE_MEAL_TEMPLATES.find((t) =>
              t.name.toLowerCase().includes(String(p.newMealName || '').toLowerCase())
            ) || SAMPLE_MEAL_TEMPLATES[0];
          if (mealMatch && tplMatch) {
            await replacePlannedMeal(mealMatch.id, tplMatch);
          }
        } else if (act.type === 'propose_adjust_meal_servings') {
          const dayLower = String(p.dayLabel || '').toLowerCase();
          const period = String(p.period || '');
          const mealMatch = meals.find(
            (m) => m.dayLabel.toLowerCase() === dayLower && m.period === period
          );
          if (mealMatch) {
            await updateMealServings(mealMatch.id, Number(p.newServings) || mealMatch.servings);
          }
        } else if (act.type === 'propose_regenerate_plan') {
          await regenerateEntirePlan({
            durationDays: Number(p.newDurationDays) || activePlan?.durationDays,
            totalBudget: Number(p.targetBudgetNgn) || activePlan?.totalBudget,
            focusMode:
              p.focusMode === 'stretch_budget' || p.focusMode === 'high_protein'
                ? p.focusMode
                : 'balanced',
          });
        }
      }

      if (activeThreadId) {
        await updateDoc(
          doc(db, 'users', user.uid, 'chowieThreads', activeThreadId, 'messages', msg.id),
          { actionStatus: 'applied' }
        );
      }
    } finally {
      setApplyingActionMsgId(null);
    }
  };

  const dismissProposedActions = async (msg: ChowieMessage) => {
    if (user && !isGuest && activeThreadId) {
      await updateDoc(
        doc(db, 'users', user.uid, 'chowieThreads', activeThreadId, 'messages', msg.id),
        { actionStatus: 'dismissed' }
      );
    } else {
      setMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, actionStatus: 'dismissed' } : m))
      );
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      {/* Atelier Threads Sidebar */}
      <aside className="lg:col-span-4 ck-panel rounded-3xl overflow-hidden">
        <div className="ck-woven-rule" />
        <div className="p-5 space-y-4">
          <div className="flex items-center gap-3.5">
            <img
              src="/src/assets/images/chowie_avatar_1795900706909.jpg"
              alt="Chowie culinary companion avatar"
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-2xl object-cover border border-[var(--ck-border)] shrink-0"
            />
            <div>
              <p className="text-xs font-semibold text-[var(--ck-primary)]">Culinary Companion</p>
              <h1 className="font-editorial text-xl font-bold">Chowie Studio</h1>
              <p className="text-xs text-[var(--ck-text-muted)]">Your Nigerian food-budget partner.</p>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={startNewThread}
              className="ck-btn-lift flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-xs font-semibold min-h-[42px]"
            >
              <MessageSquarePlus className="w-4 h-4" />
              <span>New chat</span>
            </button>
            {(activeThreadId || messages.length > 0) && (
              <button
                type="button"
                onClick={() => void clearCurrentThread()}
                aria-label="Clear conversation"
                className="px-3 py-2 rounded-xl border border-[var(--ck-border)] text-xs font-semibold text-[var(--ck-danger)] hover:bg-[var(--ck-danger-bg)] min-h-[42px]"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>

          {activePlan && (
            <div className="p-3.5 rounded-2xl bg-[var(--ck-bg)] border border-[var(--ck-border)] text-xs space-y-1">
              <p className="font-semibold text-[var(--ck-text)]">Active plan linked</p>
              <p className="text-[var(--ck-text-muted)]">
                {activePlan.title} · <span className="font-mono-num">{formatNaira(activePlan.totalBudget)}</span> ·{' '}
                {activePlan.marketName}
              </p>
            </div>
          )}

          <div className="space-y-2 pt-1 border-t border-[var(--ck-border)]">
            <p className="text-xs font-semibold text-[var(--ck-text-muted)]">Past Conversations</p>
            {isGuest ? (
              <p className="text-xs text-[var(--ck-text-muted)] leading-relaxed">
                <Link to="/register" className="underline font-semibold text-[var(--ck-primary)]">
                  Create an account
                </Link>{' '}
                to save Chowie threads and let Chowie update your plan with your confirmation.
              </p>
            ) : threads.length === 0 ? (
              <p className="text-xs text-[var(--ck-text-muted)]">No saved conversations yet.</p>
            ) : (
              <div className="space-y-1 max-h-60 overflow-y-auto">
                {threads.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveThreadId(t.id)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs font-medium truncate min-h-[40px] transition-colors ${
                      t.id === activeThreadId
                        ? 'bg-[var(--ck-surface-alt)] font-semibold text-[var(--ck-text)] border border-[var(--ck-border)]'
                        : 'text-[var(--ck-text-muted)] hover:bg-[var(--ck-bg)]'
                    }`}
                  >
                    {t.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Chat Canvas */}
      <section className="lg:col-span-8 ck-panel rounded-3xl flex flex-col min-h-[560px] max-h-[76vh] overflow-hidden">
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {messages.length === 0 && (
            <div className="space-y-5 py-4">
              <div className="space-y-2 max-w-xl">
                <h2 className="font-editorial text-2xl font-bold leading-snug">
                  Ask anything about your naira budget, local swaps, or market bargaining
                </h2>
                <p className="text-sm text-[var(--ck-text-muted)] leading-relaxed">
                  Chowie reads your active grocery basket, allergies, pantry items, and{' '}
                  {profile?.preferredMarketName || 'local market'} prices before replying.
                </p>
              </div>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => void sendMessage(q)}
                    className="ck-btn-lift text-left p-3.5 rounded-2xl border border-[var(--ck-border)] bg-[var(--ck-bg)] hover:bg-[var(--ck-surface-alt)] text-xs font-medium min-h-[46px] transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'} space-y-2.5`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)]'
                    : 'bg-[var(--ck-bg)] border border-[var(--ck-border)] text-[var(--ck-text)]'
                }`}
              >
                {msg.content}
              </div>

              {msg.role === 'assistant' && msg.proposedActions && msg.proposedActions.length > 0 && (
                <div className="max-w-[88%] w-full rounded-2xl border border-[var(--ck-accent)] bg-[var(--ck-surface)] p-4 space-y-3">
                  <p className="text-xs font-bold text-[var(--ck-accent)]">
                    Proposed Plan Update · Confirmation Required
                  </p>
                  <ul className="space-y-1.5 text-xs text-[var(--ck-text)]">
                    {msg.proposedActions.map((act) => (
                      <li key={act.id} className="p-3 rounded-xl bg-[var(--ck-bg)] border border-[var(--ck-border)]">
                        <span className="font-semibold block capitalize">
                          {act.type.replace('propose_', '').replace(/_/g, ' ')}
                        </span>
                        <span className="text-[var(--ck-text-muted)]">
                          {String(act.payload.reason || JSON.stringify(act.payload))}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {msg.actionStatus === 'applied' ? (
                    <p className="text-xs font-semibold text-[var(--ck-primary)]">
                      Changes applied to your plan.
                    </p>
                  ) : msg.actionStatus === 'dismissed' ? (
                    <p className="text-xs text-[var(--ck-text-muted)]">Proposal dismissed.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={applyingActionMsgId === msg.id}
                        onClick={() => void applyProposedActions(msg)}
                        className="ck-btn-lift inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-xs font-semibold min-h-[40px]"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{applyingActionMsgId === msg.id ? 'Applying…' : 'Confirm & Apply'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void dismissProposedActions(msg)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[var(--ck-border)] text-xs font-semibold min-h-[40px]"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Dismiss</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-[var(--ck-text-muted)]">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--ck-primary)]" />
              <span>Chowie is thinking through your budget and list…</span>
            </div>
          )}

          {lastError && (
            <div
              role="alert"
              className="rounded-2xl border border-[var(--ck-danger)] p-4 text-xs space-y-2"
              style={{ backgroundColor: 'var(--ck-danger-bg)', color: 'var(--ck-danger-text)' }}
            >
              <p className="font-semibold">{lastError}</p>
              {lastFailedPrompt && (
                <button
                  type="button"
                  onClick={() => void sendMessage(lastFailedPrompt)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--ck-surface)] text-[var(--ck-text)] border border-[var(--ck-border)] font-semibold"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="p-3.5 sm:p-4 border-t border-[var(--ck-border)] bg-[var(--ck-surface)] flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Chowie (e.g. What can I cook with ₦3,000?)"
            className="flex-1 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] px-4 py-2.5 text-sm min-h-[46px] focus:outline-none focus:border-[var(--ck-primary)]"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            aria-label="Send message to Chowie"
            className="ck-btn-lift px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] font-semibold text-sm min-h-[46px] inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </section>
    </div>
  );
};
