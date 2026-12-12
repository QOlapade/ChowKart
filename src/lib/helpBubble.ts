/**
 * Pages where the floating help bubble would cover buttons people need: Chowie's Send, the
 * list's Replace and Delete, Market Mode's tick boxes, and the sign-in and sign-up forms.
 * Help stays one tap away in the app header (and Contact on the welcome page).
 */
const BUBBLE_FREE_PATHS = new Set([
  '/chowie',
  '/grocery-list',
  '/grocery',
  '/market-mode',
  '/welcome',
  '/login',
  '/register',
  '/reset-password',
  '/onboarding',
]);

export function showsHelpBubble(pathname: string): boolean {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return !BUBBLE_FREE_PATHS.has(path.toLowerCase());
}
