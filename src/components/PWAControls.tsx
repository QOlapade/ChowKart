import React, { useState } from 'react';
import { Download, RefreshCw, WifiOff } from 'lucide-react';
import { usePlan } from '../context/PlanContext';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ck-text)] hover:bg-[var(--ck-surface-alt)] transition-colors min-h-[40px] whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4 text-[var(--ck-primary)]" />
        {compact ? 'Install' : 'Install ChowKart'}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ck-text)] hover:bg-[var(--ck-surface-alt)] transition-colors min-h-[40px] whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 text-[var(--ck-primary)]" />
          Install App
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-2xl border border-[var(--ck-border)] bg-[var(--ck-surface)] p-6 space-y-4">
              <h3 className="text-lg font-bold text-[var(--ck-text)]">Install ChowKart on iOS</h3>
              <ol className="space-y-2 text-sm text-[var(--ck-text-muted)] list-decimal pl-5">
                <li>Tap the Share icon in Safari at the bottom of your screen.</li>
                <li>Scroll down and tap Add to Home Screen.</li>
                <li>Tap Add to use ChowKart offline at the market.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-xl bg-[var(--ck-primary)] py-2.5 text-sm font-semibold text-[var(--ck-primary-fg)] min-h-[44px]"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { syncState, pendingSyncCount } = usePlan();

  if (isOnline && syncState !== 'syncing' && pendingSyncCount === 0) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print border-b border-[var(--ck-border)] px-4 py-2 text-xs font-medium flex items-center justify-center gap-2"
      style={{
        backgroundColor: !isOnline ? 'var(--ck-warn-bg)' : 'var(--ck-success-bg)',
        color: !isOnline ? 'var(--ck-warn-text)' : 'var(--ck-success-text)',
      }}
    >
      {!isOnline ? (
        <>
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>
            Offline mode — using saved grocery list. Live prices and Chowie AI require internet.
          </span>
        </>
      ) : (
        <>
          <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
          <span>Syncing {pendingSyncCount > 0 ? `${pendingSyncCount} offline update(s)` : 'plan'}…</span>
        </>
      )}
    </div>
  );
};
