/**
 * What a sign-out has to clear from this browser so the next person on a
 * shared laptop or phone can't land in the last person's account.
 *
 * Supabase keeps the session under keys that start with "sb-". supabase-js
 * only drops them when the server accepts the sign-out, so a failed network
 * call used to leave the session behind and a reload signed the user back in.
 * Theme and catalogue caches are not personal and are kept.
 */
const KEEP_KEYS = new Set(['chowkart_theme', 'chowkart_custom_color', 'chowkart_custom_vars', 'chowkart_catalog_v1']);

export function isSignOutKey(key: string): boolean {
  if (KEEP_KEYS.has(key)) return false;
  return key.startsWith('sb-') || key.startsWith('chowkart_') || key.startsWith('supabase.auth.');
}

function clearStore(store: Storage | undefined): void {
  if (!store) return;
  const keys: string[] = [];
  for (let i = 0; i < store.length; i++) {
    const k = store.key(i);
    if (k && isSignOutKey(k)) keys.push(k);
  }
  for (const k of keys) store.removeItem(k);
}

export function clearSignedInStorage(): void {
  try {
    clearStore(typeof localStorage === 'undefined' ? undefined : localStorage);
  } catch {
    // storage blocked: nothing to clear
  }
  try {
    clearStore(typeof sessionStorage === 'undefined' ? undefined : sessionStorage);
  } catch {
    // storage blocked: nothing to clear
  }
}
