import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  ChevronDown,
  Ellipsis,
  Home,
  LifeBuoy,
  LogOut,
  Menu,
  MessageCircleHeart,
  ShieldCheck,
  BookOpen,
  ChefHat,
  ShoppingBasket,
  SlidersHorizontal,
  Store,
  UserCircle2,
  WifiOff,
  X,
  Package,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePlan } from '../context/PlanContext';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';
import { ChowKartLogo } from './ChowKartLogo';
import { PrivacyNoticeModal } from './PrivacyNoticeModal';
import { MOBILE_TABS, MORE_ITEMS, hidesTabBar, isMoreActive } from '../lib/mobileNav';

const PRIMARY_NAV = [
  { to: '/home', label: 'Kitchen', icon: Home },
  { to: '/planner', label: 'Planner', icon: SlidersHorizontal },
  { to: '/grocery-list', label: 'Groceries', icon: ShoppingBasket },
  { to: '/meals', label: 'Meals', icon: CalendarDays },
  { to: '/kitchen-stock', label: 'Stock', icon: Package },
  { to: '/markets', label: 'Markets', icon: Store },
  { to: '/chowie', label: 'Chowie', icon: MessageCircleHeart },
];

const MOBILE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  '/home': Home,
  '/planner': SlidersHorizontal,
  '/meals': CalendarDays,
  '/grocery-list': ShoppingBasket,
  '/chowie': MessageCircleHeart,
  '/kitchen-stock': Package,
  '/markets': Store,
};

export const AppShell: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const { user, profile, isGuest, isAdmin, resendVerificationEmail, logout } = useAuth();
  const { syncState, pendingSyncCount } = usePlan();
  const isOnline = useOnlineStatus();
  const { isInstallable, install } = usePWAInstall();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const focusMode = hidesTabBar(pathname);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.documentElement.classList.add('ck-has-bottom-nav');
    return () => document.documentElement.classList.remove('ck-has-bottom-nav');
  }, []);

  useEffect(() => {
    setMobileMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [accountMenuOpen]);

  const initials = (profile?.fullName || 'CK')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    await logout();
    navigate('/welcome');
  };

  const handleResendVerify = async () => {
    try {
      await resendVerificationEmail();
      setVerifyNotice('Verification link sent to your email.');
      setTimeout(() => setVerifyNotice(null), 5000);
    } catch {
      setVerifyNotice('Wait a moment before requesting another verification email.');
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* Glossy Top Navigation Bar */}
      <header className="no-print sticky top-0 z-30 pt-[env(safe-area-inset-top)] border-b border-[var(--ck-border)] bg-[var(--ck-surface-glass)] backdrop-blur-xl shadow-[0_6px_28px_-16px_rgba(24,18,12,0.18)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-[68px] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="lg:hidden p-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] text-[var(--ck-text)] min-h-[42px] min-w-[42px] flex items-center justify-center"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <Link to="/home" className="focus:outline-none">
              <ChowKartLogo variant="header" />
            </Link>
          </div>

          <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-1.5">
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[13px] font-semibold transition-all whitespace-nowrap shrink-0 min-h-[40px] ${
                      isActive
                        ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] shadow-sm'
                        : 'text-[var(--ck-text-muted)] hover:text-[var(--ck-text)] hover:bg-[var(--ck-surface-alt)]/75'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
            {isAdmin && (
              <NavLink
                to="/admin/prices"
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[13px] font-semibold transition-all whitespace-nowrap shrink-0 min-h-[40px] ${
                    isActive
                      ? 'bg-[var(--ck-depth)] text-white'
                      : 'text-[var(--ck-text-muted)] hover:text-[var(--ck-text)] hover:bg-[var(--ck-surface-alt)]/75'
                  }`
                }
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Store & Price Admin</span>
              </NavLink>
            )}
            {isAdmin && (
              <NavLink
                to="/admin/catalog"
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[13px] font-semibold transition-all whitespace-nowrap shrink-0 min-h-[40px] ${
                    isActive
                      ? 'bg-[var(--ck-depth)] text-white'
                      : 'text-[var(--ck-text-muted)] hover:text-[var(--ck-text)] hover:bg-[var(--ck-surface-alt)]/75'
                  }`
                }
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>Catalogue</span>
              </NavLink>
            )}
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {!isOnline && (
              <span
                title="Offline — cached list still works"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--ck-warn-bg)] text-[var(--ck-warn-text)] text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <WifiOff className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Offline</span>
              </span>
            )}

            {isInstallable && (
              <button
                type="button"
                onClick={() => void install()}
                className="ck-btn-lift hidden sm:inline-flex items-center px-3 py-1.5 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)] text-xs font-semibold whitespace-nowrap shrink-0 min-h-[38px]"
              >
                Install App
              </button>
            )}

            <button
              type="button"
              onClick={() => window.dispatchEvent(new Event('ck:open-help'))}
              aria-label="Help"
              className="p-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] text-[var(--ck-text)] min-h-[42px] min-w-[42px] flex items-center justify-center"
            >
              <LifeBuoy className="w-5 h-5" />
            </button>

            <div className="relative" ref={accountMenuRef}>
              <button
                type="button"
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                onClick={() => setAccountMenuOpen((o) => !o)}
                className="ck-btn-lift inline-flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)] min-h-[42px] whitespace-nowrap shrink-0"
              >
                <span className="w-7 h-7 rounded-lg bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-xs font-bold flex items-center justify-center">
                  {initials || 'CK'}
                </span>
                <span className="hidden sm:inline text-xs font-semibold max-w-[120px] truncate">
                  {profile?.fullName || (isGuest ? 'Guest Preview' : 'Shopper')}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-[var(--ck-text-muted)]" />
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  className="ck-panel absolute right-0 mt-2 w-64 rounded-2xl p-2 z-50"
                >
                  <div className="px-3 py-2.5 border-b border-[var(--ck-border)]">
                    <p className="text-sm font-semibold truncate">{profile?.fullName || 'Guest Preview'}</p>
                    <p className="text-xs text-[var(--ck-text-muted)] truncate">
                      {user?.email || (isGuest ? 'Preview mode · Sign up to save' : '')}
                    </p>
                    {profile?.locationState && (
                      <p className="text-[11px] text-[var(--ck-primary)] font-medium mt-0.5 truncate">
                        {profile.locationState} · {profile.preferredMarketName}
                      </p>
                    )}
                    {pendingSyncCount > 0 && (
                      <p className="text-[11px] text-[var(--ck-accent)] mt-1">
                        {pendingSyncCount} offline update(s) queued ({syncState})
                      </p>
                    )}
                  </div>
                  <div className="py-1 space-y-0.5">
                    <Link
                      to="/profile"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[var(--ck-surface-alt)]"
                    >
                      <UserCircle2 className="w-4 h-4 text-[var(--ck-primary)]" />
                      <span>Profile, Pantry & Color Studio</span>
                    </Link>
                    {!isGuest && (
                      <Link
                        to="/my-foods"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[var(--ck-surface-alt)]"
                      >
                        <ChefHat className="w-4 h-4 text-[var(--ck-primary)]" />
                        <span>My Foods & Recipes</span>
                      </Link>
                    )}
                    <Link
                      to="/market-mode"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[var(--ck-surface-alt)]"
                    >
                      <ShoppingBasket className="w-4 h-4 text-[var(--ck-accent)]" />
                      <span>Enter Market Mode</span>
                    </Link>
                    {isAdmin && (
                      <Link
                        to="/admin/prices"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[var(--ck-surface-alt)]"
                      >
                        <ShieldCheck className="w-4 h-4 text-[var(--ck-depth)]" />
                        <span>Store & Price Admin Console</span>
                      </Link>
                    )}
                    {isAdmin && (
                      <Link
                        to="/admin/catalog?tab=access"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[var(--ck-surface-alt)]"
                      >
                        <BookOpen className="w-4 h-4 text-[var(--ck-depth)]" />
                        <span>Food & Recipe Catalogue</span>
                      </Link>
                    )}
                    {isAdmin && (
                      <Link
                        to="/admin/catalog"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[var(--ck-surface-alt)]"
                      >
                        <ShieldCheck className="w-4 h-4 text-[var(--ck-depth)]" />
                        <span>Manage users & Admin access</span>
                      </Link>
                    )}
                    {isAdmin && (
                      <Link
                        to="/admin/support"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[var(--ck-surface-alt)]"
                      >
                        <LifeBuoy className="w-4 h-4 text-[var(--ck-depth)]" />
                        <span>Support Inbox</span>
                      </Link>
                    )}
                    <Link
                      to="/contact"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[var(--ck-surface-alt)]"
                    >
                      <LifeBuoy className="w-4 h-4 text-[var(--ck-primary)]" />
                      <span>Help & support</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setPrivacyOpen(true);
                      }}
                      className="flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[var(--ck-surface-alt)] text-left"
                    >
                      <ShieldCheck className="w-4 h-4 text-[var(--ck-primary)]" />
                      <span>NDPA Privacy Notice</span>
                    </button>
                  </div>
                  <div className="pt-1 border-t border-[var(--ck-border)]">
                    {isGuest ? (
                      <Link
                        to="/register"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center justify-center w-full py-2 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-xs font-semibold"
                      >
                        Sign up with Email to Save History
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleLogout()}
                        className="flex items-center gap-2 w-full px-3 py-2 rounded-xl text-xs font-semibold text-[var(--ck-danger)] hover:bg-[var(--ck-danger-bg)]"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>Sign out</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[var(--ck-border)] bg-[var(--ck-surface)] px-4 py-3 space-y-1">
            {PRIMARY_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold min-h-[44px] ${
                      isActive
                        ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)]'
                        : 'text-[var(--ck-text)] hover:bg-[var(--ck-surface-alt)]'
                    }`
                  }
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
            {isAdmin && (
              <NavLink
                to="/admin/prices"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[var(--ck-text)] hover:bg-[var(--ck-surface-alt)] min-h-[44px]"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Store & Price Admin</span>
              </NavLink>
            )}
            {isAdmin && (
              <NavLink
                to="/admin/catalog?tab=access"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[var(--ck-text)] hover:bg-[var(--ck-surface-alt)] min-h-[44px]"
              >
                <BookOpen className="w-4 h-4" />
                <span>Food & Recipe Catalogue</span>
              </NavLink>
            )}
            {isAdmin && (
              <NavLink
                to="/admin/support"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[var(--ck-text)] hover:bg-[var(--ck-surface-alt)] min-h-[44px]"
              >
                <LifeBuoy className="w-4 h-4" />
                <span>Support Inbox</span>
              </NavLink>
            )}
            <NavLink
              to="/contact"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[var(--ck-text)] hover:bg-[var(--ck-surface-alt)] min-h-[44px]"
            >
              <LifeBuoy className="w-4 h-4" />
              <span>Help & Support</span>
            </NavLink>
            {isAdmin && (
              <NavLink
                to="/admin/catalog"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[var(--ck-text)] hover:bg-[var(--ck-surface-alt)] min-h-[44px]"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Manage users & Admin access</span>
              </NavLink>
            )}
            {!isGuest && (
              <NavLink
                to="/my-foods"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[var(--ck-text)] hover:bg-[var(--ck-surface-alt)] min-h-[44px]"
              >
                <ChefHat className="w-4 h-4" />
                <span>My Foods & Recipes</span>
              </NavLink>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setPrivacyOpen(true);
              }}
              className="flex items-center gap-3 w-full px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[var(--ck-text)] hover:bg-[var(--ck-surface-alt)] min-h-[44px]"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>NDPA Privacy Notice</span>
            </button>
            <NavLink
              to="/privacy"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[var(--ck-text)] hover:bg-[var(--ck-surface-alt)] min-h-[44px]"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Privacy Policy</span>
            </NavLink>
            <NavLink
              to="/terms"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-[var(--ck-text)] hover:bg-[var(--ck-surface-alt)] min-h-[44px]"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Terms of Service</span>
            </NavLink>
          </div>
        )}
      </header>

      {/* Account History / Verification Banners */}
      {isGuest && (
        <div
          className="no-print border-b border-[var(--ck-border)] text-xs px-4 py-2.5"
          style={{ backgroundColor: 'var(--ck-warn-bg)', color: 'var(--ck-warn-text)' }}
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Preview Mode:</strong> Create an email account to permanently save your Pantry inventory, plan history, and custom color theme.
            </span>
            <Link
              to="/register"
              className="underline font-semibold hover:opacity-80 whitespace-nowrap"
            >
              Sign up with Email
            </Link>
          </div>
        </div>
      )}

      {user && !user.emailVerified && !isGuest && (
        <div
          className="no-print border-b border-[var(--ck-border)] text-xs px-4 py-2"
          style={{ backgroundColor: 'var(--ck-warn-bg)', color: 'var(--ck-warn-text)' }}
        >
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <span>{verifyNotice || 'Verify your email address to keep your ChowKart account protected.'}</span>
            <button
              type="button"
              onClick={() => void handleResendVerify()}
              className="underline font-semibold hover:opacity-80 whitespace-nowrap"
            >
              Resend verification link
            </button>
          </div>
        </div>
      )}

      <main
        className={`flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 lg:pb-12 ${
          focusMode ? 'pb-[calc(1.5rem+env(safe-area-inset-bottom))]' : 'pb-[calc(6rem+env(safe-area-inset-bottom))]'
        }`}
      >
        {children ?? <Outlet />}
      </main>

      <footer className="no-print hidden lg:block border-t border-[var(--ck-border)] py-4 px-6 text-xs text-[var(--ck-text-muted)]">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <span>ChowKart — Structure makes good food effortless.</span>
          <div className="flex items-center gap-4">
            <Link to="/about" className="font-semibold text-[var(--ck-primary)] hover:underline">
              About us
            </Link>
            <Link to="/contact" className="font-semibold text-[var(--ck-primary)] hover:underline">
              Contact us
            </Link>
            <Link to="/privacy" className="font-semibold text-[var(--ck-primary)] hover:underline">
              Privacy Policy
            </Link>
            <Link to="/terms" className="font-semibold text-[var(--ck-primary)] hover:underline">
              Terms of Service
            </Link>
            <button
              type="button"
              onClick={() => setPrivacyOpen(true)}
              className="font-semibold text-[var(--ck-primary)] hover:underline"
            >
              NDPA 2023 Privacy Notice
            </button>
          </div>
        </div>
      </footer>

      {mobileMoreOpen && (
        <div className="no-print lg:hidden fixed inset-0 z-30" onClick={() => setMobileMoreOpen(false)} aria-hidden="true" />
      )}
      {mobileMoreOpen && (
        <div
          id="mobile-more-menu"
          className="no-print lg:hidden fixed right-2 z-40 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] w-48 rounded-2xl border border-[var(--ck-border)] bg-[var(--ck-surface)] shadow-lg p-1.5"
        >
          {MORE_ITEMS.map((item) => {
            const Icon = MOBILE_ICONS[item.to];
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileMoreOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold min-h-[44px] ${
                    isActive
                      ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)]'
                      : 'text-[var(--ck-text)] hover:bg-[var(--ck-surface-alt)]'
                  }`
                }
              >
                {Icon && <Icon className="w-4 h-4" />}
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      )}

      {!focusMode && (
      <nav
        aria-label="Mobile quick navigation"
        className="no-print lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-[var(--ck-border)] bg-[var(--ck-surface-glass)] backdrop-blur-xl px-1 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] grid grid-cols-6 gap-0.5"
      >
        {MOBILE_TABS.map((item) => {
          const Icon = MOBILE_ICONS[item.to];
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-1 rounded-xl text-xs font-semibold min-h-[52px] transition-colors ${
                  isActive ? 'text-[var(--ck-primary)]' : 'text-[var(--ck-text-muted)]'
                }`
              }
            >
              {Icon && <Icon className="w-5 h-5 mb-0.5" />}
              <span className="truncate max-w-full">{item.label}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMoreOpen((open) => !open)}
          aria-expanded={mobileMoreOpen}
          aria-controls="mobile-more-menu"
          className={`flex flex-col items-center justify-center py-1 rounded-xl text-xs font-semibold min-h-[52px] transition-colors ${
            mobileMoreOpen || isMoreActive(pathname) ? 'text-[var(--ck-primary)]' : 'text-[var(--ck-text-muted)]'
          }`}
        >
          <Ellipsis className="w-5 h-5 mb-0.5" />
          <span>More</span>
        </button>
      </nav>
      )}

      <PrivacyNoticeModal open={privacyOpen} onClose={() => setPrivacyOpen(false)} />
    </div>
  );
};
