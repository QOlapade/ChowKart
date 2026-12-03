import React, { useEffect, useState } from 'react';
import { Brain, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fromRow, supabase } from '../lib/supabase';

interface Memory {
  id: string;
  fact: string;
  category: string;
  createdAt: string;
}

const CATEGORY_LABEL: Record<string, string> = {
  household: 'Household',
  preferences: 'Likes & habits',
  health_diet: 'Health & diet',
  budget: 'Budget',
  shopping: 'Shopping',
  other: 'Other',
};

/** Profile: everything Chowie has been asked to remember, with delete (privacy). */
export const ChowieMemoryPanel: React.FC = () => {
  const { user, isGuest } = useAuth();
  const [memories, setMemories] = useState<Memory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);

  useEffect(() => {
    setMemories([]);
    setError(null);
    setConfirmAll(false);
    if (!user || isGuest) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    const uid = user.uid;
    setLoading(true);
    void supabase
      .from('chowie_memories')
      .select('id,fact,category,created_at')
      .eq('user_id', uid)
      .order('created_at', { ascending: false })
      .then(({ data, error: err }) => {
        if (cancelled) return;
        if (err) setError('Could not load what Chowie remembers.');
        else setMemories((data || []).map((r) => fromRow<Memory>(r)));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.uid, isGuest]);

  const forget = async (ids: string[]) => {
    if (!user || isGuest || ids.length === 0) return;
    const uid = user.uid;
    setError(null);
    const { data, error: err } = await supabase
      .from('chowie_memories')
      .delete()
      .eq('user_id', uid)
      .in('id', ids)
      .select('id');
    if (err || !data || data.length === 0) {
      setError('Could not delete. Please try again.');
    } else {
      const deleted = new Set((data as Array<{ id: string }>).map((r) => r.id));
      setMemories((prev) => prev.filter((m) => !deleted.has(m.id)));
    }
    setConfirmAll(false);
  };

  return (
    <section id="chowie-memory" className="ck-panel rounded-3xl p-6 space-y-4 scroll-mt-24">
      <div className="flex items-center gap-2">
        <Brain className="w-5 h-5 text-[var(--ck-primary)]" />
        <h2 className="font-editorial text-xl font-bold">What Chowie remembers</h2>
      </div>
      <p className="text-xs text-[var(--ck-text-muted)]">
        Chowie already sees what you've filled in on ChowKart (profile, plans, grocery list, meals and kitchen stock). Below
        are the extra things you told Chowie in chat that it keeps for next time. Delete anything you don't want it to
        remember.
      </p>

      {isGuest || !user ? (
        <p className="text-sm">Sign up to let Chowie remember things between chats.</p>
      ) : loading ? (
        <div className="h-16 rounded-2xl bg-[var(--ck-surface-alt)] animate-pulse" />
      ) : memories.length === 0 ? (
        <p className="text-sm text-[var(--ck-text-muted)]">
          Nothing yet. Tell Chowie things like "my son doesn't eat okra" or "remember we get paid on the 25th".
        </p>
      ) : (
        <>
          <ul className="divide-y divide-[var(--ck-border)] rounded-2xl border border-[var(--ck-border)]">
            {memories.map((m) => (
              <li key={m.id} className="flex items-start gap-3 p-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm">{m.fact}</p>
                  <p className="text-[11px] text-[var(--ck-text-muted)]">
                    {CATEGORY_LABEL[m.category] || 'Other'} · saved {String(m.createdAt).slice(0, 10)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void forget([m.id])}
                  aria-label={`Forget: ${m.fact}`}
                  className="p-2 rounded-lg text-[var(--ck-danger)] hover:bg-[var(--ck-danger-bg)]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
          {confirmAll ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span>Forget all {memories.length} things Chowie remembers?</span>
              <button
                type="button"
                onClick={() => void forget(memories.map((m) => m.id))}
                className="px-3 py-1.5 rounded-lg bg-[var(--ck-danger)] text-white font-semibold"
              >
                Yes, forget everything
              </button>
              <button type="button" onClick={() => setConfirmAll(false)} className="px-3 py-1.5 rounded-lg border border-[var(--ck-border)]">
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => setConfirmAll(true)} className="text-xs font-semibold text-[var(--ck-danger)] hover:underline">
              Forget everything
            </button>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-xs text-[var(--ck-danger)]">
          {error}
        </p>
      )}
    </section>
  );
};
