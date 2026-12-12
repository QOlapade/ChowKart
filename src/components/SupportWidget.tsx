import React, { useEffect, useId, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { LifeBuoy, X } from 'lucide-react';
import { SupportForm } from './SupportForm';
import { showsHelpBubble } from '../lib/helpBubble';

export const SupportWidget: React.FC = () => {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const panelId = useId();

  // On some pages the bubble would cover buttons people need. There the launcher is left out,
  // and the header's Help button still opens the panel.
  const showLauncher = showsHelpBubble(pathname);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        launcherRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const first = panelRef.current?.querySelector<HTMLElement>('button, input, textarea, select, a[href]');
    first?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    const openHelp = () => setOpen(true);
    window.addEventListener('ck:open-help', openHelp);
    return () => window.removeEventListener('ck:open-help', openHelp);
  }, []);

  if (!showLauncher && !open) return null;

  return (
    <div className="ck-support-fab no-print fixed z-40 right-4 flex flex-col items-end gap-3 pointer-events-none">
      {open && (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-modal="false"
          aria-labelledby={`${panelId}-title`}
          className="ck-panel pointer-events-auto w-[min(100vw-2rem,22rem)] rounded-[1.5rem] p-4 shadow-[0_18px_40px_-18px_rgba(24,18,12,0.45)]"
        >
          <div className="flex items-start justify-between gap-3 mb-3">
            <div>
              <p id={`${panelId}-title`} className="font-editorial text-lg font-bold leading-tight">
                How may we help?
              </p>
              <p className="text-xs text-[var(--ck-text-muted)] mt-0.5">Send a message and we will get back to you.</p>
            </div>
            <button
              type="button"
              aria-label="Close help"
              onClick={() => {
                setOpen(false);
                launcherRef.current?.focus();
              }}
              className="p-2 rounded-xl text-[var(--ck-text-muted)] hover:bg-[var(--ck-surface-alt)] hover:text-[var(--ck-text)] min-h-[40px] min-w-[40px] inline-flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <SupportForm idPrefix="help-bubble" compact defaultTopic="other" />
        </div>
      )}

      {showLauncher && (
        <div className="ck-support-launcher pointer-events-auto flex items-end gap-2">
          {!open && (
            <p className="hidden sm:block max-w-[14rem] ck-panel rounded-2xl px-3.5 py-2.5 text-xs font-semibold leading-snug shadow-sm">
              We&apos;re here! How may we help you today?
            </p>
          )}
          <button
            ref={launcherRef}
            type="button"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={open ? 'Close help' : "We're here! How may we help you today?"}
            onClick={() => setOpen((v) => !v)}
            className="ck-btn-lift w-14 h-14 rounded-full bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] shadow-[0_12px_24px_-10px_rgba(24,18,12,0.45)] inline-flex items-center justify-center shrink-0"
          >
            {open ? <X className="w-6 h-6" /> : <LifeBuoy className="w-6 h-6" />}
          </button>
        </div>
      )}
    </div>
  );
};
