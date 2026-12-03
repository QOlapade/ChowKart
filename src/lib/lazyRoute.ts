import React from 'react';

const CHUNK_RELOAD_KEY = 'chowkart_chunk_reload_attempted';

const CHUNK_ERROR_RE =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading (?:CSS )?chunk|ChunkLoadError/i;

export function isChunkLoadError(err: unknown): boolean {
  if (!err) return false;
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err);
  return name === 'ChunkLoadError' || CHUNK_ERROR_RE.test(msg);
}

export interface ChunkRetryEnv {
  isOnline?: () => boolean;
  getStorage?: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  reload?: () => void;
}

const defaultEnv: Required<ChunkRetryEnv> = {
  isOnline: () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
  getStorage: () => {
    try {
      return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
    } catch {
      return null;
    }
  },
  reload: () => {
    if (typeof window !== 'undefined') window.location.reload();
  },
};

/**
 * Runs a dynamic import() with one-shot stale-chunk recovery after a new deploy.
 * If the browser is offline or already reloaded once, rethrows cleanly to ErrorBoundary.
 */
export async function loadWithChunkRetry<T>(
  importer: () => Promise<T>,
  env?: ChunkRetryEnv
): Promise<T> {
  const isOnline = env?.isOnline ?? defaultEnv.isOnline;
  const getStorage = env?.getStorage ?? defaultEnv.getStorage;
  const reload = env?.reload ?? defaultEnv.reload;

  try {
    const mod = await importer();
    try {
      getStorage()?.removeItem(CHUNK_RELOAD_KEY);
    } catch {
      // ignore storage errors
    }
    return mod;
  } catch (err) {
    if (isChunkLoadError(err) && isOnline()) {
      const storage = getStorage();
      let alreadyAttempted: boolean;
      try {
        alreadyAttempted = storage?.getItem(CHUNK_RELOAD_KEY) === '1';
      } catch {
        alreadyAttempted = false;
      }

      if (!alreadyAttempted) {
        try {
          storage?.setItem(CHUNK_RELOAD_KEY, '1');
        } catch {
          // ignore storage errors
        }
        reload();
        // Keep Suspense fallback mounted while the reload navigates.
        return new Promise<T>(() => {});
      }
    }
    throw err;
  }
}

/** Lazy-loads a named React component export with stale-chunk recovery. */
export function lazyNamed<
  TModule extends Record<string, unknown>,
  TKey extends keyof TModule,
>(
  importer: () => Promise<TModule>,
  exportName: TKey
): React.LazyExoticComponent<TModule[TKey] & React.ComponentType<any>> {
  return React.lazy(async () => {
    const mod = await loadWithChunkRetry(importer);
    return { default: mod[exportName] as TModule[TKey] & React.ComponentType<any> };
  });
}
