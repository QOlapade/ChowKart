/**
 * Strict CORS allowlist for ChowKart API routes so native Capacitor mobile builds
 * (Android `https://localhost` / `http://localhost` and iOS `capacitor://localhost`)
 * can call the hosted Vercel backend (`https://chowkart-chi.vercel.app`) safely
 * without opening a wildcard `*` origin.
 */

const DEFAULT_ALLOWED_ORIGINS = new Set<string>([
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'ionic://localhost',
  'https://chowkart-chi.vercel.app',
]);

function extraAllowedOrigins(): Set<string> {
  const raw = process.env.CHOWKART_ALLOWED_ORIGINS || '';
  const extra = new Set<string>();
  for (const part of raw.split(',')) {
    const trimmed = part.trim().replace(/\/+$/, '');
    if (trimmed) extra.add(trimmed);
  }
  return extra;
}

export function isAllowedCorsOrigin(origin: string | null | undefined): boolean {
  if (!origin) return false;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (!normalized) return false;
  if (DEFAULT_ALLOWED_ORIGINS.has(normalized)) return true;
  return extraAllowedOrigins().has(normalized);
}

export function corsHeadersFor(
  origin: string | null | undefined,
  methods = 'POST, OPTIONS'
): Record<string, string> {
  if (!isAllowedCorsOrigin(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin!.trim().replace(/\/+$/, ''),
    'Access-Control-Allow-Methods': methods,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
