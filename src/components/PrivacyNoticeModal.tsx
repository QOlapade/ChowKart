import React, { useEffect, useState } from 'react';
import { ShieldCheck, X } from 'lucide-react';

interface PrivacyNoticeModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Plain-English Nigeria Data Protection Act (NDPA 2023) privacy notice modal.
 */
export const PrivacyNoticeModal: React.FC<PrivacyNoticeModalProps> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ndpa-privacy-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="ck-panel w-full max-w-xl max-h-[85vh] overflow-y-auto rounded-3xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[var(--ck-primary)] shrink-0" />
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ck-primary)]">
                NDPA 2023 Privacy Notice
              </p>
              <h2 id="ndpa-privacy-title" className="font-editorial text-xl font-bold">
                How ChowKart Protects Your Data
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close privacy notice"
            className="p-2 rounded-xl border border-[var(--ck-border)] hover:bg-[var(--ck-surface-alt)] min-h-[38px] min-w-[38px] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs leading-relaxed text-[var(--ck-text-muted)]">
          <p>
            ChowKart processes your personal data in line with the{' '}
            <strong className="text-[var(--ck-text)]">Nigeria Data Protection Act (NDPA) 2023</strong>. We collect only
            what is needed to plan meals, track budgets, and keep your grocery list working offline.
          </p>

          <div className="rounded-2xl border border-[var(--ck-border)] bg-[var(--ck-surface)] p-3.5 space-y-1.5">
            <p className="font-semibold text-[var(--ck-text)]">1. Data we collect &amp; why</p>
            <ul className="list-disc pl-4 space-y-1">
              <li>
                <strong className="text-[var(--ck-text)]">Account &amp; household details:</strong> your name, email,
                Nigerian state/area, preferred market, household size, budget, pantry, allergies, and dislikes.
              </li>
              <li>
                <strong className="text-[var(--ck-text)]">Plans &amp; stock:</strong> your saved grocery lists, meal
                schedules, kitchen stock, and optional Chowie chat threads.
              </li>
              <li>
                <strong className="text-[var(--ck-text)]">Optional device location (GPS):</strong> if you tap{' '}
                <em>Use my location</em>, your coordinates are matched locally on your device to suggest your Nigerian
                state and neighbourhood — raw GPS coordinates are never stored on our servers.
              </li>
            </ul>
          </div>

          <div className="rounded-2xl border border-[var(--ck-border)] bg-[var(--ck-surface)] p-3.5 space-y-1.5">
            <p className="font-semibold text-[var(--ck-text)]">2. Isolation, offline cache &amp; AI privacy</p>
            <ul className="list-disc pl-4 space-y-1">
              <li>
                Your cloud records are protected by strict per-account database isolation (Row Level Security). No other
                shopper can view or edit your plans, pantry, or stock.
              </li>
              <li>
                Your active plan and pending market ticks are cached in your browser&apos;s IndexedDB and{' '}
                <code>localStorage</code> so Market Mode works offline.
              </li>
              <li>
                When you message Chowie, requests are sent with <code>store: false</code> so the AI provider does not
                retain your prompts for model training. You can inspect or erase Chowie&apos;s saved memory at any time.
              </li>
            </ul>
          </div>

          <div className="rounded-2xl border border-[var(--ck-border)] bg-[var(--ck-surface)] p-3.5 space-y-1.5">
            <p className="font-semibold text-[var(--ck-text)]">3. Your NDPA rights &amp; account deletion</p>
            <p>
              Under the NDPA 2023 you have the right to access, correct, or erase your personal data and withdraw
              consent at any time. You can permanently delete your account and all associated cloud &amp; local data
              directly from <strong className="text-[var(--ck-text)]">Profile Settings → Privacy, Data &amp; Account</strong>.
            </p>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={onClose}
            className="ck-btn-lift px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-xs font-semibold min-h-[42px]"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};

export const PrivacyNoticeTrigger: React.FC<{
  label?: string;
  className?: string;
}> = ({ label = 'NDPA Privacy Notice', className = 'text-xs font-semibold text-[var(--ck-primary)] hover:underline' }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {label}
      </button>
      <PrivacyNoticeModal open={open} onClose={() => setOpen(false)} />
    </>
  );
};
