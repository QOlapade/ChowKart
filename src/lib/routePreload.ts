/**
 * Warms the code for the pages people open from the landing page, so tapping
 * Create Account, Sign in or Preview Planner doesn't wait on a download.
 * Vite shares one module per path, so the real lazy route reuses this load.
 * Failures are ignored here; the route itself still retries and reports.
 */
const loaders = {
  auth: () => import('../pages/AuthPages'),
  planner: () => import('../pages/PlannerPage'),
} as const;

export type PreloadTarget = keyof typeof loaders;

const started = new Set<PreloadTarget>();

export function preloadRoute(target: PreloadTarget): void {
  if (started.has(target)) return;
  started.add(target);
  loaders[target]().catch(() => {
    // Let a later hover or tap try again.
    started.delete(target);
  });
}

/** Starts the landing page's likely next pages once the browser is idle. */
export function preloadLandingRoutes(): () => void {
  if (typeof window === 'undefined') return () => {};
  const run = () => {
    preloadRoute('auth');
    preloadRoute('planner');
  };
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  if (w.requestIdleCallback) {
    const id = w.requestIdleCallback(run, { timeout: 2500 });
    return () => w.cancelIdleCallback?.(id);
  }
  const id = window.setTimeout(run, 1200);
  return () => window.clearTimeout(id);
}
