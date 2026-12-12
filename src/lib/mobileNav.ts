// Bottom bar on phones: five everyday tabs plus a More tab.
// Stock and Markets stay one tap away under More, and the desktop nav
// and the menu drawer still list every page.

export interface MobileNavItem {
  to: string;
  label: string;
}

export const MOBILE_TABS: MobileNavItem[] = [
  { to: '/home', label: 'Home' },
  { to: '/planner', label: 'Plan' },
  { to: '/meals', label: 'Meals' },
  { to: '/grocery-list', label: 'List' },
  { to: '/chowie', label: 'Chowie' },
];

export const MORE_ITEMS: MobileNavItem[] = [
  { to: '/kitchen-stock', label: 'Stock' },
  { to: '/markets', label: 'Markets' },
];

function normalise(pathname: string): string {
  const lower = (pathname || '/').toLowerCase();
  return lower.length > 1 ? lower.replace(/\/+$/, '') : lower;
}

/** True when the current page lives under the More tab, so More shows as active. */
export function isMoreActive(pathname: string): boolean {
  const path = normalise(pathname);
  return MORE_ITEMS.some((item) => path === item.to || path.startsWith(`${item.to}/`));
}

/** Pages that use the whole phone screen: no bottom tab bar (Market Mode in the market). */
export const FOCUS_PATHS = ['/market-mode'];

export function hidesTabBar(pathname: string): boolean {
  return FOCUS_PATHS.includes(normalise(pathname));
}
