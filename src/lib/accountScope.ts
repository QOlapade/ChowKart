/**
 * Tracks the active account scope (signed-in uid, 'guest', or null) and
 * monotonic request generations so stale background fetches or in-flight
 * mutations from a previous account can never overwrite the new account's UI
 * state or offline cache.
 */

export type AccountScope = string | null;

export interface AccountTicket {
  scope: AccountScope;
  accountVersion: number;
}

export interface LoadTicket extends AccountTicket {
  loadVersion: number;
}

export interface AccountGuard {
  currentScope: () => AccountScope;
  accountVersion: () => number;
  /** Switch active account scope; invalidates all previous loads and mutations. */
  setScope: (nextScope: AccountScope) => number;
  /** Start a tracked read/load for the current scope; supersedes earlier loads. */
  beginLoad: (expectedScope?: AccountScope) => LoadTicket;
  /** True only if the account has not changed AND no newer load has started. */
  isLatestLoad: (ticket: LoadTicket) => boolean;
  /** Capture a ticket for an in-flight mutation bound to the current account. */
  captureAccount: () => AccountTicket;
  /** True only if the user has not switched accounts or logged out since capture. */
  isSameAccount: (ticket: AccountTicket) => boolean;
}

export function resolveAccountScope(
  user: { uid: string } | null | undefined,
  isGuest: boolean
): AccountScope {
  if (user?.uid && !isGuest) return user.uid;
  if (isGuest) return 'guest';
  return null;
}

export function isOwnedByScope(ownerId: string | null | undefined, scope: AccountScope): boolean {
  if (!scope) return false;
  return ownerId === scope;
}

export function createAccountGuard(initialScope: AccountScope = null): AccountGuard {
  let scope: AccountScope = initialScope;
  let accountVer = 0;
  let loadVer = 0;

  return {
    currentScope: () => scope,
    accountVersion: () => accountVer,
    setScope: (nextScope: AccountScope) => {
      scope = nextScope;
      accountVer += 1;
      loadVer += 1;
      return accountVer;
    },
    beginLoad: (expectedScope?: AccountScope) => {
      const targetScope = expectedScope !== undefined ? expectedScope : scope;
      if (targetScope !== scope) {
        // Stale caller invoked beginLoad for an already-superseded account.
        return { scope: targetScope, accountVersion: -1, loadVersion: -1 };
      }
      loadVer += 1;
      return { scope, accountVersion: accountVer, loadVersion: loadVer };
    },
    isLatestLoad: (ticket: LoadTicket) =>
      ticket.accountVersion === accountVer &&
      ticket.loadVersion === loadVer &&
      ticket.scope === scope,
    captureAccount: () => ({ scope, accountVersion: accountVer }),
    isSameAccount: (ticket: AccountTicket) =>
      ticket.accountVersion === accountVer && ticket.scope === scope,
  };
}
