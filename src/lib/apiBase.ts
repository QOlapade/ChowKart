/**
 * Resolves ChowKart server API URLs (`/api/chowie/chat`, `/api/account/delete`).
 *
 * - On the web (Vercel or local Express dev server), relative `/api/...` paths
 *   work same-origin by default.
 * - Inside a compiled Capacitor Android/iOS app, the WebView loads bundled files
 *   from `https://localhost` or `capacitor://localhost`, so relative `/api/...`
 *   calls are automatically directed to `VITE_API_BASE_URL` or the production
 *   Vercel backend (`https://chowkart-chi.vercel.app`).
 */

export const DEFAULT_MOBILE_API_ORIGIN = 'https://chowkart-chi.vercel.app';

export function isNativeMobileShell(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function') {
    try {
      return Boolean(cap.isNativePlatform());
    } catch {
      return false;
    }
  }
  const proto = window.location?.protocol || '';
  return proto === 'capacitor:' || proto === 'ionic:';
}

export function resolveApiBaseUrl(opts?: {
  envBaseUrl?: string;
  isNative?: boolean;
}): string {
  const rawEnv =
    opts?.envBaseUrl !== undefined
      ? opts.envBaseUrl
      : ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL ?? '');
  const trimmed = String(rawEnv || '').trim().replace(/\/+$/, '');
  if (trimmed) return trimmed;
  const native = opts?.isNative !== undefined ? opts.isNative : isNativeMobileShell();
  return native ? DEFAULT_MOBILE_API_ORIGIN : '';
}

export function apiUrl(
  path: string,
  opts?: { envBaseUrl?: string; isNative?: boolean }
): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = resolveApiBaseUrl(opts);
  return base ? `${base}${normalizedPath}` : normalizedPath;
}
