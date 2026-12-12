import React, { useEffect, useRef, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { NIGERIAN_PANTRY_STAPLES } from '../data/nigerianCatalog';
import { useAuth } from '../context/AuthContext';

/**
 * The staples you always have at home. This is the one place to edit them:
 * plans and the grocery list leave these out, alongside the amounts in Kitchen Stock.
 */
export const AlwaysHavePicker: React.FC<{ onChanged?: () => void }> = ({ onChanged }) => {
  const { profile, isGuest, saveUserProfile } = useAuth();
  const [items, setItems] = useState<string[]>(profile?.pantryItems || []);
  // Taps can come faster than saves, so each tap builds on the latest list, not the last render's.
  const latest = useRef(items);
  const [newItem, setNewItem] = useState('');
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    const fromProfile = profile?.pantryItems || [];
    latest.current = fromProfile;
    setItems(fromProfile);
  }, [profile?.pantryItems]);

  const save = async (next: string[], okText: string) => {
    latest.current = next;
    setItems(next);
    try {
      await saveUserProfile({ pantryItems: next });
      setNotice({ kind: 'ok', text: isGuest ? `${okText} Sign up with email to keep it.` : okText });
      onChanged?.();
    } catch {
      setNotice({ kind: 'error', text: 'Could not save your staples. Please try again.' });
    }
    setTimeout(() => setNotice(null), 3500);
  };

  const toggle = (item: string) => {
    const cur = latest.current;
    const has = cur.includes(item);
    const next = has ? cur.filter((p) => p !== item) : [...cur, item];
    const label = item.split('(')[0].trim();
    void save(next, has ? `${label} is off your always-have list.` : `${label} is on your always-have list.`);
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newItem.trim();
    setNewItem('');
    if (!trimmed || latest.current.some((p) => p.toLowerCase() === trimmed.toLowerCase())) return;
    void save([...latest.current, trimmed], `${trimmed} is on your always-have list.`);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {Array.from(new Set([...NIGERIAN_PANTRY_STAPLES, ...items])).map((item) => {
          const active = items.includes(item);
          return (
            <button
              key={item}
              type="button"
              aria-pressed={active}
              onClick={() => toggle(item)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium min-h-[38px] transition-colors ${
                active
                  ? 'bg-[var(--ck-success-bg)] border-[var(--ck-primary)] text-[var(--ck-success-text)] font-semibold'
                  : 'border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)]'
              }`}
            >
              {active && <Check className="w-3.5 h-3.5" />}
              <span>{item.split('(')[0].trim()}</span>
            </button>
          );
        })}
      </div>

      <form onSubmit={add} className="flex gap-2 max-w-lg">
        <input
          type="text"
          value={newItem}
          onChange={(e) => setNewItem(e.target.value)}
          placeholder="Add a staple, e.g. Ogbono, Curry, Peak Milk"
          aria-label="Add a staple you always have"
          className="flex-1 min-w-0 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2 text-xs min-h-[40px]"
        />
        <button
          type="submit"
          className="ck-btn-lift inline-flex items-center gap-1 px-4 py-2 rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] text-xs font-semibold min-h-[40px]"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add</span>
        </button>
      </form>

      {notice && (
        <p
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`text-xs font-semibold ${notice.kind === 'error' ? 'text-[var(--ck-danger)]' : 'text-[var(--ck-primary)]'}`}
        >
          {notice.text}
        </p>
      )}
    </div>
  );
};
