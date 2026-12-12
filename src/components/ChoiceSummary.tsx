import React, { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';

interface ChoiceSummaryProps {
  title: string;
  summary: string;
  /** Button text while the editor is closed. */
  editLabel?: string;
  /** A line under the summary, e.g. where the saved choice lives. */
  note?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Shows what is picked in one line with a button that opens the full picker,
 * so the same chip grids are not repeated open on every page (plan item 24).
 */
export const ChoiceSummary: React.FC<ChoiceSummaryProps> = ({ title, summary, editLabel = 'Change', note, children }) => {
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <div className="rounded-2xl border border-[var(--ck-border)] bg-[var(--ck-surface)] p-3.5 space-y-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold">{title}</p>
          <p className="text-sm text-[var(--ck-text-muted)] break-words">{summary}</p>
          {note && <p className="text-[11px] text-[var(--ck-text-muted)] mt-0.5">{note}</p>}
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen((v) => !v)}
          className="shrink-0 inline-flex items-center gap-1 px-3 rounded-xl border border-[var(--ck-border-strong)] text-xs font-semibold min-h-[44px]"
        >
          {open ? 'Done' : editLabel}
          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </div>
      {open && <div id={panel}>{children}</div>}
    </div>
  );
};
