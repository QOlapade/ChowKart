import React, { Suspense } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ChowKartLogo } from './components/ChowKartLogo';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './context/AuthContext';
import { PlanProvider } from './context/PlanContext';
import { StockProvider } from './context/StockContext';
import { CatalogProvider } from './context/CatalogContext';
import { ThemeProvider } from './context/ThemeContext';
import { lazyNamed } from './lib/lazyRoute';

// Route-level code splitting: pages and the signed-in shell load on demand so
// initial download stays small on slower connections and low-end devices.
const AppShell = lazyNamed(() => import('./components/AppShell'), 'AppShell');
const WelcomePage = lazyNamed(() => import('./pages/WelcomePage'), 'WelcomePage');
const LoginPage = lazyNamed(() => import('./pages/AuthPages'), 'LoginPage');
const RegisterPage = lazyNamed(() => import('./pages/AuthPages'), 'RegisterPage');
const ResetPasswordPage = lazyNamed(() => import('./pages/ResetPasswordPage'), 'ResetPasswordPage');
const OnboardingPage = lazyNamed(() => import('./pages/OnboardingPage'), 'OnboardingPage');
const HomePage = lazyNamed(() => import('./pages/HomePage'), 'HomePage');
const PlannerPage = lazyNamed(() => import('./pages/PlannerPage'), 'PlannerPage');
const GroceryListPage = lazyNamed(() => import('./pages/GroceryListPage'), 'GroceryListPage');
const KitchenStockPage = lazyNamed(() => import('./pages/KitchenStockPage'), 'KitchenStockPage');
const MealsPage = lazyNamed(() => import('./pages/MealsPage'), 'MealsPage');
const MarketModePage = lazyNamed(() => import('./pages/MarketModePage'), 'MarketModePage');
const ChowiePage = lazyNamed(() => import('./pages/ChowiePage'), 'ChowiePage');
const MarketsPricePage = lazyNamed(() => import('./pages/MarketsPricePage'), 'MarketsPricePage');
const ProfileSettingsPage = lazyNamed(() => import('./pages/ProfileSettingsPage'), 'ProfileSettingsPage');
const AdminPricesPage = lazyNamed(() => import('./pages/AdminPricesPage'), 'AdminPricesPage');
const AdminCatalogPage = lazyNamed(() => import('./pages/AdminCatalogPage'), 'AdminCatalogPage');
const MyFoodsPage = lazyNamed(() => import('./pages/MyFoodsPage'), 'MyFoodsPage');
const PrivacyPolicyPage = lazyNamed(() => import('./pages/LegalPages'), 'PrivacyPolicyPage');
const TermsOfServicePage = lazyNamed(() => import('./pages/LegalPages'), 'TermsOfServicePage');
const SupportWidget = lazyNamed(() => import('./components/SupportWidget'), 'SupportWidget');
const AboutPage = lazyNamed(() => import('./pages/SupportPages'), 'AboutPage');
const ContactPage = lazyNamed(() => import('./pages/SupportPages'), 'ContactPage');
const AdminSupportPage = lazyNamed(() => import('./pages/AdminSupportPage'), 'AdminSupportPage');

const FullScreenLoader: React.FC = () => (
  <div className="min-h-screen bg-[var(--ck-bg)] text-[var(--ck-text)] flex flex-col items-center justify-center p-6 gap-4">
    <ChowKartLogo />
    <p className="text-sm text-[var(--ck-text-muted)]">Loading your kitchen plan…</p>
  </div>
);

/** Quiet placeholder while a public page's code loads: no logo splash. */
const PublicPageLoader: React.FC = () => (
  <div className="min-h-screen bg-[var(--ck-bg)]" aria-busy="true" aria-label="Loading" />
);

const RouteContentLoader: React.FC = () => (
  <div className="ck-panel rounded-3xl p-8 animate-pulse space-y-4">
    <div className="h-6 w-48 bg-[var(--ck-surface-alt)] rounded-lg" />
    <div className="h-24 w-full bg-[var(--ck-surface-alt)] rounded-2xl" />
    <div className="h-24 w-full bg-[var(--ck-surface-alt)] rounded-2xl" />
  </div>
);

const RootRedirect: React.FC = () => {
  const { user, isGuest, authReady, profile, profileLoading } = useAuth();
  if (!authReady && !isGuest) return <FullScreenLoader />;
  if (user && profileLoading) return <FullScreenLoader />;
  if (user || isGuest) {
    if (profile && !profile.onboardingCompleted) {
      return <Navigate to="/onboarding" replace />;
    }
    return <Navigate to="/home" replace />;
  }
  return <Navigate to="/welcome" replace />;
};

const PublicOnlyRoute: React.FC<{ children: React.ReactNode; allowGuest?: boolean }> = ({
  children,
  allowGuest = false,
}) => {
  const { user, isGuest, profile, profileLoading } = useAuth();
  const { pathname } = useLocation();
  // No splash while the session check runs: most visitors here are signed out,
  // so show the page at once and redirect if a session turns up.
  if (user && profileLoading) return <FullScreenLoader />;
  if (user || (isGuest && !allowGuest)) {
    if (profile && !profile.onboardingCompleted) {
      return <Navigate to="/onboarding" replace />;
    }
    return <Navigate to="/home" replace />;
  }
  // Keyed by path so a move between public pages (Welcome to Register) mounts a
  // fresh boundary. Without it, the router's transition kept the old page on
  // screen while the new page's code loaded, so the URL changed but the page
  // didn't.
  return (
    <Suspense key={pathname} fallback={<PublicPageLoader />}>
      {children}
    </Suspense>
  );
};

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isGuest, authReady, profile, profileLoading } = useAuth();
  if (!authReady && !isGuest) return <FullScreenLoader />;
  if (user && profileLoading) return <FullScreenLoader />;
  if (!user && !isGuest) return <Navigate to="/welcome" replace />;
  if (user && profile && !profile.onboardingCompleted) {
    return <Navigate to="/onboarding" replace />;
  }
  return (
    <Suspense fallback={<FullScreenLoader />}>
      <AppShell>
        <Suspense fallback={<RouteContentLoader />}>{children}</Suspense>
      </AppShell>
    </Suspense>
  );
};

const OnboardingRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, isGuest, authReady, profileLoading, profile } = useAuth();
  if (!authReady && !isGuest) return <FullScreenLoader />;
  // Only block before the first profile load. Swapping in a loader on a later
  // reload unmounted the form and wiped the pantry ticks the user had made.
  if (user && profileLoading && !profile) return <FullScreenLoader />;
  if (!user && !isGuest) return <Navigate to="/welcome" replace />;
  return <Suspense fallback={<FullScreenLoader />}>{children}</Suspense>;
};

const MarketsRoute: React.FC = () => {
  const { user, isGuest, authReady } = useAuth();
  if (!authReady && !isGuest) return <FullScreenLoader />;
  if (user || isGuest) {
    return (
      <Suspense fallback={<FullScreenLoader />}>
        <AppShell>
          <Suspense fallback={<RouteContentLoader />}>
            <MarketsPricePage />
          </Suspense>
        </AppShell>
      </Suspense>
    );
  }
  return (
    <div className="min-h-screen bg-[var(--ck-bg)] text-[var(--ck-text)] flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-4 lg:px-8 h-16 flex items-center justify-between gap-4 border-b border-[var(--ck-border)] bg-[var(--ck-surface)]">
        <Link to="/welcome">
          <ChowKartLogo />
        </Link>
        <div className="flex items-center gap-3">
          <Link to="/login" className="text-sm font-medium text-[var(--ck-text-muted)] hover:text-[var(--ck-text)]">
            Sign in
          </Link>
          <Link
            to="/register"
            className="px-4 py-2 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[40px] inline-flex items-center"
          >
            Create account
          </Link>
        </div>
      </header>
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 lg:px-8 py-6">
        <Suspense fallback={<RouteContentLoader />}>
          <MarketsPricePage />
        </Suspense>
      </main>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <CatalogProvider>
            <StockProvider>
              <PlanProvider>
                <BrowserRouter>
                  <Suspense fallback={<FullScreenLoader />}>
                    <Routes>
                      <Route path="/" element={<RootRedirect />} />
                      <Route path="/reset-password" element={<ResetPasswordPage />} />
                      <Route path="/privacy" element={<PrivacyPolicyPage />} />
                      <Route path="/terms" element={<TermsOfServicePage />} />
                      <Route path="/about" element={<AboutPage />} />
                      <Route path="/contact" element={<ContactPage />} />
                      <Route
                        path="/welcome"
                        element={
                          <PublicOnlyRoute>
                            <WelcomePage />
                          </PublicOnlyRoute>
                        }
                      />
                      <Route
                        path="/register"
                        element={
                          <PublicOnlyRoute allowGuest>
                            <RegisterPage />
                          </PublicOnlyRoute>
                        }
                      />
                      <Route
                        path="/login"
                        element={
                          <PublicOnlyRoute allowGuest>
                            <LoginPage />
                          </PublicOnlyRoute>
                        }
                      />
                      <Route
                        path="/onboarding"
                        element={
                          <OnboardingRoute>
                            <OnboardingPage />
                          </OnboardingRoute>
                        }
                      />
                      <Route
                        path="/home"
                        element={
                          <ProtectedRoute>
                            <HomePage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/planner"
                        element={
                          <ProtectedRoute>
                            <PlannerPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/plan"
                        element={
                          <ProtectedRoute>
                            <PlannerPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/grocery-list"
                        element={
                          <ProtectedRoute>
                            <GroceryListPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/grocery"
                        element={
                          <ProtectedRoute>
                            <GroceryListPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/kitchen-stock"
                        element={
                          <ProtectedRoute>
                            <KitchenStockPage />
                          </ProtectedRoute>
                        }
                      />
                      {/* Short addresses people type or remember for the one pantry page */}
                      <Route path="/stock" element={<Navigate to="/kitchen-stock" replace />} />
                      <Route path="/pantry" element={<Navigate to="/kitchen-stock" replace />} />
                      <Route
                        path="/meals"
                        element={
                          <ProtectedRoute>
                            <MealsPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/market-mode"
                        element={
                          <ProtectedRoute>
                            <MarketModePage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/chowie"
                        element={
                          <ProtectedRoute>
                            <ChowiePage />
                          </ProtectedRoute>
                        }
                      />
                      <Route path="/markets" element={<MarketsRoute />} />
                      <Route
                        path="/profile"
                        element={
                          <ProtectedRoute>
                            <ProfileSettingsPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/settings"
                        element={
                          <ProtectedRoute>
                            <ProfileSettingsPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/admin/prices"
                        element={
                          <ProtectedRoute>
                            <AdminPricesPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/admin/catalog"
                        element={
                          <ProtectedRoute>
                            <AdminCatalogPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/admin/support"
                        element={
                          <ProtectedRoute>
                            <AdminSupportPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route
                        path="/my-foods"
                        element={
                          <ProtectedRoute>
                            <MyFoodsPage />
                          </ProtectedRoute>
                        }
                      />
                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                    <SupportWidget />
                  </Suspense>
                </BrowserRouter>
              </PlanProvider>
            </StockProvider>
          </CatalogProvider>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
