import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Check,
  History,
  MessageSquarePlus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { FOOD_CATALOG, SAMPLE_MEAL_TEMPLATES } from '../data/nigerianCatalog';
import { useAuth } from '../context/AuthContext';
import { useCatalog } from '../context/CatalogContext';
import { usePlan } from '../context/PlanContext';
import { useOnlineStatus } from '../hooks/usePWA';
import {
  applyButtonLabel,
  buildChowieSendPlan,
  consumeLocalThreadSkip,
  matchGroceryLine,
  matchMealSlot,
  type FailedChowieTurn,
} from '../lib/chowieChatHelpers';
import {
  checkProposedActionSafety,
  normalizeSafetyList,
  resolveSafeMealTemplate,
  type SafetyProfile,
} from '../lib/dietarySafety';
import { apiUrl } from '../lib/apiBase';
import { dayLabelsFor } from '../lib/planningDays';
import { assertDbMutation, fromRow, supabase, throwDbError, toRow } from '../lib/supabase';
import { formatNaira } from '../lib/plannerEngine';
import { ChowieComposer } from '../components/ChowieComposer';
import { ChowieMarkdown } from '../components/ChowieMarkdown';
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
  const [sending, setSending] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastFailedTurn, setLastFailedTurn] = useState<FailedChowieTurn | null>(null);
  const [applyingActionMsgId, setApplyingActionMsgId] = useState<string | null>(null);
  const [chowieOff, setChowieOff] = useState(false);
  // Phones: past chats stay folded away so the chat is the first thing on screen.
  const [historyOpen, setHistoryOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch(apiUrl('/api/health'))
      .then(async (res) => (res.ok ? ((await res.json()) as { chowieConfigured?: boolean }) : null))
      .then((data) => {
        if (!cancelled && data?.chowieConfigured === false) setChowieOff(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // One-shot skip for a thread just created in this tab; cleared immediately on first read.
  const locallyCreatedThreadRef = useRef<string | null>(null);

  // Load the user's chat threads (reset immediately when switching accounts or logging out)
  useEffect(() => {
    locallyCreatedThreadRef.current = null;
    setThreads([]);
    setActiveThreadId(null);
    setMessages([]);
    setMemoryNote(null);
    setLastError(null);
    setLastFailedTurn(null);

    if (!user || isGuest) {
      return;
    }
    let cancelled = false;
    const uid = user.uid;
    void supabase
      .from('chowie_threads')
      .select('*')
      .eq('user_id', uid)
      .order('updated_at', { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error('Could not load Chowie threads', error.message);
          return;
        }
        const list = (data || []).map((r) => fromRow<ChowieThread>(r));
        setThreads(list);
        setActiveThreadId(list[0]?.id ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, isGuest]);

  // Load the messages of the open thread
  useEffect(() => {
    if (!user || isGuest) return;
    const { skipFetch, nextLocalThreadId } = consumeLocalThreadSkip(
      locallyCreatedThreadRef.current,
      activeThreadId
    );
    locallyCreatedThreadRef.current = nextLocalThreadId;
    if (skipFetch || !activeThreadId) return;

    let cancelled = false;
    const uid = user.uid;
    void supabase
      .from('chowie_messages')
      .select('*')
      .eq('user_id', uid)
      .eq('thread_id', activeThreadId)
      .order('created_at', { ascending: true })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error) {
          console.error('Could not load Chowie messages', error.message);
          return;
        }
        setMessages((data || []).map((r) => fromRow<ChowieMessage>(r)));
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, isGuest, activeThreadId]);

  const touchThread = useCallback((threadId: string, messageCount: number) => {
    setThreads((prev) => {
      const found = prev.find((t) => t.id === threadId);
      if (!found) return prev;
      return [{ ...found, messageCount, updatedAt: new Date().toISOString() }, ...prev.filter((t) => t.id !== threadId)];
    });
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const [memoryNote, setMemoryNote] = useState<string | null>(null);

  const startNewThread = () => {
    locallyCreatedThreadRef.current = null;
    setActiveThreadId(null);
    setMessages([]);
    setLastError(null);
    setLastFailedTurn(null);
  };

  const clearCurrentThread = async () => {
    locallyCreatedThreadRef.current = null;
    setLastFailedTurn(null);
    if (!user || isGuest || !activeThreadId) {
      setMessages([]);
      return;
    }
    try {
      const res = await supabase
        .from('chowie_threads')
        .delete()
        .eq('user_id', user.uid)
        .eq('id', activeThreadId)
        .select('id');
      assertDbMutation(res, 'delete', 'chowie_threads', { exactRows: 1 });
      setThreads((prev) => prev.filter((t) => t.id !== activeThreadId));
      setActiveThreadId(null);
      setMessages([]);
    } catch {
      setLastError('Could not delete this chat. Please try again.');
    }
  };

  const sendMessage = useCallback(
    async (text: string, options?: { isRetry?: boolean; clearInput?: () => void }) => {
      const content = text.trim();
      if (!content || sending || chowieOff) return;
      if (!isOnline) {
        setLastError('Chowie requires an internet connection. Your saved grocery list works offline.');
        return;
      }
      if (!user || isGuest) {
        setLastError('Please sign in or create a free account to chat with Chowie.');
        return;
      }

      const plan = buildChowieSendPlan({
        content,
        messages,
        activeThreadId,
        failedTurn: lastFailedTurn,
        isRetry: Boolean(options?.isRetry),
      });

      setLastError(null);
      setLastFailedTurn(null);
      options?.clearInput?.();
      setSending(true);

      let threadId = plan.targetThreadId;
      let userMessageSaved = plan.skipUserInsert;
      const userMsgId = `msg_${Date.now()}_u`;
      const userMessage: ChowieMessage = {
        id: userMsgId,
        threadId: threadId || 'guest_thread',
        userId: user?.uid || 'guest',
        role: 'user',
        content,
      };

      try {
        if (!plan.skipUserInsert) {
          if (user && !isGuest) {
            if (!threadId) {
              threadId = `thr_${Date.now()}`;
              const newThread: ChowieThread = {
                id: threadId,
                userId: user.uid,
                title: content.slice(0, 60),
                planId: activePlan?.id || null,
                messageCount: 1,
              };
              const { error } = await supabase.from('chowie_threads').insert(toRow(newThread));
              throwDbError(error, 'create', 'chowie_threads');
              locallyCreatedThreadRef.current = threadId;
              setThreads((prev) => [{ ...newThread, updatedAt: new Date().toISOString() }, ...prev]);
              setActiveThreadId(threadId);
              setMessages([]);
            } else {
              const res = await supabase
                .from('chowie_threads')
                .update({ message_count: messages.length + 1 })
                .eq('user_id', user.uid)
                .eq('id', threadId)
                .select('id');
              assertDbMutation(res, 'update', 'chowie_threads', { exactRows: 1 });
              touchThread(threadId, messages.length + 1);
            }

            const { error: msgError } = await supabase
              .from('chowie_messages')
              .insert(toRow({ ...userMessage, threadId, actionStatus: 'none' }));
            throwDbError(msgError, 'save', 'chowie_messages');
          }
          userMessageSaved = true;
          setMessages((prev) => [...prev, { ...userMessage, threadId: threadId || userMessage.threadId }]);
        }

        const token = user && !isGuest ? await getIdToken() : null;
        const res = await fetch(apiUrl('/api/chowie/chat'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          // Chowie loads everything the user saved in the app on the server, from their own account.
          body: JSON.stringify({
            messages: plan.historyForApi,
            activePlanId: activePlan?.id ?? null,
            threadId,
          }),
        });

        const data = (await res.json().catch(() => ({}))) as {
          reply?: string;
          proposedActions?: ProposedChowieAction[];
          memoriesSaved?: string[];
          memoriesForgotten?: string[];
          error?: string;
          message?: string;
        };

        if (!res.ok) {
          if (data.error === 'CHOWIE_DISABLED') {
            setChowieOff(true);
            setSending(false);
            return;
          }
          setLastError(data.message || 'Chowie could not respond right now.');
          setLastFailedTurn({ prompt: content, userMessageSaved, threadId });
          setSending(false);
          return;
        }

        const saved = Array.isArray(data.memoriesSaved) ? data.memoriesSaved : [];
        const forgotten = Array.isArray(data.memoriesForgotten) ? data.memoriesForgotten : [];
        setMemoryNote(
          saved.length + forgotten.length > 0
            ? [
                ...saved.map((f) => `Chowie will remember: ${f}`),
                ...forgotten.map((f) => `Chowie forgot: ${f}`),
              ].join(' · ')
            : null
        );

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
          const { error: aErr } = await supabase
            .from('chowie_messages')
            .insert(toRow({ ...assistantMsg, proposedActions: proposed }));
          throwDbError(aErr, 'save', 'chowie_messages');
          const countRes = await supabase
            .from('chowie_threads')
            .update({ message_count: plan.nextMessageCountAfterAssistant })
            .eq('user_id', user.uid)
            .eq('id', threadId)
            .select('id');
          assertDbMutation(countRes, 'update', 'chowie_threads', { exactRows: 1 });
          touchThread(threadId, plan.nextMessageCountAfterAssistant);
        }
        setMessages((prev) => [...prev, assistantMsg]);
      } catch (err) {
        setLastError(
          err instanceof Error ? err.message : 'Unable to reach Chowie right now. Check your connection.'
        );
        setLastFailedTurn({ prompt: content, userMessageSaved, threadId });
      } finally {
        setSending(false);
      }
    },
    [
      activePlan?.id,
      activeThreadId,
      getIdToken,
      isGuest,
      isOnline,
      lastFailedTurn,
      messages,
      sending,
      touchThread,
      user,
      chowieOff,
    ]
  );

  const { version: catalogVersion } = useCatalog();

  const sendFromComposer = useCallback(
    (text: string, clearInput: () => void) => void sendMessage(text, { clearInput }),
    [sendMessage]
  );

  const effectiveSafety: SafetyProfile = useMemo(
    () => ({
      dietType: activePlan?.dietType || profile?.dietType || 'none',
      allergies: normalizeSafetyList([
        ...(profile?.allergies || []),
        ...(activePlan?.allergies || []),
      ]),
      dislikes: normalizeSafetyList([
        ...(profile?.dislikes || []),
        ...(activePlan?.dislikes || []),
      ]),
      healthConditions: profile?.healthConditions || [],
    }),
    [
      activePlan?.allergies,
      activePlan?.dietType,
      activePlan?.dislikes,
      profile?.allergies,
      profile?.dietType,
      profile?.dislikes,
      profile?.healthConditions,
    ]
  );

  const getBlockedProposalReason = useCallback(
    (actions: ProposedChowieAction[] | undefined): string | null => {
      if (!actions || actions.length === 0) return null;
      // Depend on catalogVersion so live DB starter/custom recipes are checked once loaded.
      void catalogVersion;
      for (const act of actions) {
        const res = checkProposedActionSafety(act, effectiveSafety, SAMPLE_MEAL_TEMPLATES, FOOD_CATALOG);
        if (!res.safe) {
          return res.reason || 'This suggestion conflicts with your allergies, diet, or dislikes.';
        }
      }
      return null;
    },
    [catalogVersion, effectiveSafety]
  );

  const applyProposedActions = async (msg: ChowieMessage) => {
    if (!msg.proposedActions || msg.proposedActions.length === 0) return;
    if (!user || isGuest) {
      setLastError('Sign in to apply Chowie changes to your saved plan.');
      return;
    }

    const blockedReason = getBlockedProposalReason(msg.proposedActions);
    if (blockedReason) {
      setLastError(`Blocked for your safety: ${blockedReason}`);
      return;
    }

    setLastError(null);
    setApplyingActionMsgId(msg.id);
    // Lines and meals a card named that aren't on the plan: said out loud instead of silently skipped.
    const missed: string[] = [];
    let applied = 0;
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
          applied += 1;
        } else if (act.type === 'propose_remove_grocery_item') {
          const match = matchGroceryLine(groceryItems, p.itemName);
          if (match) {
            await removeGroceryItem(match.id);
            applied += 1;
          } else missed.push(String(p.itemName || 'an item'));
        } else if (act.type === 'propose_replace_grocery_item') {
          const match = matchGroceryLine(groceryItems, p.oldItemName);
          if (!match) missed.push(String(p.oldItemName || 'an item'));
          if (match) {
            await replaceGroceryItem(match.id, {
              name: String(p.newItemName || 'Replacement'),
              category: (p.newCategory as GroceryCategory) || match.category,
              quantity: Number(p.quantity) || match.quantity,
              unit: String(p.unit || match.unit),
              unitPriceMin: Number(p.estimatedUnitMin) || 300,
              unitPriceMax: Number(p.estimatedUnitMax) || 500,
            });
            applied += 1;
          }
        } else if (act.type === 'propose_adjust_quantity') {
          const match = matchGroceryLine(groceryItems, p.itemName);
          if (match) {
            await updateGroceryItem(
              match.id,
              { quantity: Math.max(0.5, Number(p.newQuantity) || match.quantity) },
              `Chowie adjusted ${match.name}`
            );
            applied += 1;
          } else missed.push(String(p.itemName || 'an item'));
        } else if (act.type === 'propose_swap_meal') {
          const period = String(p.period || '').trim();
          // Only the slot the card names: swapping another day's meal would change what they didn't agree to.
          const mealMatch = matchMealSlot(meals, p.dayLabel, period);
          const resolved = resolveSafeMealTemplate(
            String(p.newMealName || ''),
            period,
            effectiveSafety,
            SAMPLE_MEAL_TEMPLATES,
            FOOD_CATALOG
          );
          if (!resolved.ok || !resolved.template) {
            throw new Error(
              `Blocked for your safety: ${resolved.reason || 'That meal is not a verified safe recipe.'}`
            );
          }
          if (!mealMatch) {
            missed.push(`${String(p.dayLabel || 'that day')} ${period || 'meal'}`.trim());
            continue;
          }
          await replacePlannedMeal(mealMatch.id, resolved.template);
          applied += 1;
        } else if (act.type === 'propose_adjust_meal_servings') {
          const mealMatch = matchMealSlot(meals, p.dayLabel, p.period);
          if (mealMatch) {
            await updateMealServings(mealMatch.id, Number(p.newServings) || mealMatch.servings);
            applied += 1;
          } else missed.push(`${String(p.dayLabel || 'that day')} ${String(p.period || 'meal')}`.trim());
        } else if (act.type === 'propose_regenerate_plan') {
          const nextDays = Number(p.newDurationDays) || activePlan?.durationDays || 5;
          await regenerateEntirePlan({
            durationDays: nextDays,
            selectedDays: dayLabelsFor(nextDays, activePlan?.selectedDays),
            totalBudget: Number(p.targetBudgetNgn) || activePlan?.totalBudget,
            focusMode:
              p.focusMode === 'stretch_budget' ||
              p.focusMode === 'high_protein' ||
              p.focusMode === 'quick_student'
                ? p.focusMode
                : 'balanced',
          });
          applied += 1;
        }
      }

      const missedNote = missed.length
        ? `Couldn't find ${missed.join(', ')} in your plan, so ${missed.length === 1 ? 'that change was' : 'those changes were'} left out. Ask Chowie again with the exact name.`
        : null;
      if (applied === 0) {
        setLastError(missedNote || 'Nothing in this card matched your plan, so nothing changed.');
        return;
      }

      if (activeThreadId) {
        const res = await supabase
          .from('chowie_messages')
          .update({ action_status: 'applied' })
          .eq('user_id', user.uid)
          .eq('thread_id', activeThreadId)
          .eq('id', msg.id)
          .select('id');
        assertDbMutation(res, 'update', 'chowie_messages', { exactRows: 1 });
      }
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, actionStatus: 'applied' } : m)));
      if (missedNote) setLastError(`Applied the rest. ${missedNote}`);
    } catch (err) {
      setLastError(
        err instanceof Error ? err.message : 'Could not apply all proposed changes. Please retry.'
      );
    } finally {
      setApplyingActionMsgId(null);
    }
  };

  const dismissProposedActions = async (msg: ChowieMessage) => {
    try {
      if (user && !isGuest && activeThreadId) {
        const res = await supabase
          .from('chowie_messages')
          .update({ action_status: 'dismissed' })
          .eq('user_id', user.uid)
          .eq('thread_id', activeThreadId)
          .eq('id', msg.id)
          .select('id');
        assertDbMutation(res, 'update', 'chowie_messages', { exactRows: 1 });
      }
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, actionStatus: 'dismissed' } : m)));
    } catch {
      setLastError('Could not update that suggestion right now. Please try again.');
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-4 lg:gap-6 items-start">
      {/* Phones: a compact bar keeps the chat first, with past chats behind a toggle. */}
      <div className="lg:hidden flex items-center gap-2">
        <h1 className="font-editorial text-xl font-bold flex-1 min-w-0 truncate">Chowie</h1>
        <button
          type="button"
          onClick={() => setHistoryOpen((open) => !open)}
          aria-expanded={historyOpen}
          aria-controls="chowie-history"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--ck-border)] text-xs font-semibold min-h-[42px]"
        >
          <History className="w-4 h-4" />
          <span>{historyOpen ? 'Hide past chats' : 'Past chats'}</span>
        </button>
        <button
          type="button"
          onClick={() => {
            startNewThread();
            setHistoryOpen(false);
          }}
          aria-label="New chat"
          className="inline-flex items-center justify-center px-3 py-2 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-xs font-semibold min-h-[42px]"
        >
          <MessageSquarePlus className="w-4 h-4" />
        </button>
      </div>

      {/* Atelier Threads Sidebar */}
      <aside
        id="chowie-history"
        className={`${historyOpen ? 'block' : 'hidden'} lg:block lg:col-span-4 ck-panel rounded-3xl overflow-hidden`}
      >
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
                    onClick={() => {
                      setLastError(null);
                      setLastFailedTurn(null);
                      setActiveThreadId(t.id);
                      setHistoryOpen(false);
                    }}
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
          {chowieOff && (
            <div className="space-y-2 max-w-xl py-4">
              <h2 className="font-editorial text-2xl font-bold leading-snug">Chowie is off</h2>
              <p className="text-sm text-[var(--ck-text-muted)] leading-relaxed">
                Chat is turned off on this server. Your meal plan, grocery list, and kitchen stock still work.
              </p>
            </div>
          )}

          {!chowieOff && messages.length === 0 && (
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
                className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] whitespace-pre-wrap'
                    : 'bg-[var(--ck-bg)] border border-[var(--ck-border)] text-[var(--ck-text)]'
                }`}
              >
                {msg.role === 'assistant' ? <ChowieMarkdown content={msg.content} /> : msg.content}
              </div>

              {msg.role === 'assistant' && msg.proposedActions && msg.proposedActions.length > 0 && (() => {
                const blockedReason =
                  msg.actionStatus !== 'applied' && msg.actionStatus !== 'dismissed'
                    ? getBlockedProposalReason(msg.proposedActions)
                    : null;
                return (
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

                    {blockedReason && (
                      <p
                        role="alert"
                        className="rounded-xl border border-[var(--ck-danger)] px-3 py-2 text-xs font-semibold"
                        style={{ backgroundColor: 'var(--ck-danger-bg)', color: 'var(--ck-danger-text)' }}
                      >
                        Blocked for your safety: {blockedReason}
                      </p>
                    )}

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
                          disabled={applyingActionMsgId === msg.id || Boolean(blockedReason)}
                          onClick={() => void applyProposedActions(msg)}
                          className="ck-btn-lift inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-xs font-semibold min-h-[40px] disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{applyingActionMsgId === msg.id ? 'Applying…' : applyButtonLabel(msg.proposedActions || [])}</span>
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
                );
              })()}
            </div>
          ))}

          {sending && (
            <div className="flex items-center gap-2 text-xs text-[var(--ck-text-muted)]">
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--ck-primary)]" />
              <span>Chowie is thinking through your budget and list…</span>
            </div>
          )}

          {memoryNote && (
            <p role="status" className="mx-1 rounded-xl border border-[var(--ck-primary)] px-3 py-2 text-xs font-medium text-[var(--ck-primary)]">
              {memoryNote}{' '}
              <Link to="/profile#chowie-memory" className="underline font-semibold">
                Manage
              </Link>
            </p>
          )}
          {lastError && (
            <div
              role="alert"
              className="rounded-2xl border border-[var(--ck-danger)] p-4 text-xs space-y-2"
              style={{ backgroundColor: 'var(--ck-danger-bg)', color: 'var(--ck-danger-text)' }}
            >
              <p className="font-semibold">{lastError}</p>
              {lastFailedTurn && (
                <button
                  type="button"
                  onClick={() => void sendMessage(lastFailedTurn.prompt, { isRetry: true })}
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

        {!chowieOff && (
        <ChowieComposer sending={sending} initialText={searchParams.get('q') ?? ''} onSend={sendFromComposer} />
        )}
      </section>
    </div>
  );
};
