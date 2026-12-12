import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Palette, ShieldCheck, Sparkles, Store } from 'lucide-react';
import { ChowKartLogo } from '../components/ChowKartLogo';
import { LUXURY_JEWEL_PRESETS } from '../data/nigerianCatalog';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { preloadLandingRoutes, preloadRoute } from '../lib/routePreload';

export const WelcomePage: React.FC = () => {
  const { enterGuestMode } = useAuth();
  const { theme, customColor, setCustomTheme, setTheme } = useTheme();
  const navigate = useNavigate();

  React.useEffect(() => preloadLandingRoutes(), []);
  const warmAuth = () => preloadRoute('auth');

  const handleGuestPreview = () => {
    enterGuestMode();
    navigate('/planner');
  };

  return (
    <div className="min-h-screen flex flex-col">
      {/* 3-Zone Architectural Header */}
      <header className="sticky top-0 z-30 pt-[env(safe-area-inset-top)] border-b border-[var(--ck-border)] bg-[var(--ck-surface-glass)] backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-[72px] flex items-center justify-between gap-3 sm:gap-4">
          <Link to="/welcome" aria-label="ChowKart Home" className="shrink-0">
            <ChowKartLogo variant="header" />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-xs font-semibold text-[var(--ck-text-muted)]">
            <a href="#features" className="hover:text-[var(--ck-text)] transition-colors whitespace-nowrap">
              What You Get
            </a>
            <a href="#universes" className="hover:text-[var(--ck-text)] transition-colors whitespace-nowrap">
              Color Studio
            </a>
            <a href="#nationwide" className="hover:text-[var(--ck-text)] transition-colors whitespace-nowrap">
              All 36 States + FCT
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to="/login"
              onPointerEnter={warmAuth}
              onFocus={warmAuth}
              className="px-4 py-2 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)] text-xs font-semibold min-h-[42px] inline-flex items-center whitespace-nowrap"
            >
              Sign in
            </Link>
            <Link
              to="/register"
              onPointerEnter={warmAuth}
              onFocus={warmAuth}
              className="ck-btn-lift px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] hover:bg-[var(--ck-primary-hover)] text-[var(--ck-primary-fg)] text-xs font-semibold min-h-[42px] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <span className="sm:hidden">Sign up</span>
              <span className="hidden sm:inline">Create Account</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Luxury Flagship Hero */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-14 lg:pt-16 lg:pb-20">
          <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-6 space-y-6">
              <p className="text-xs font-semibold tracking-wider uppercase text-[var(--ck-primary)]">
                Nigeria-Wide Culinary & Budget Atelier · 36 States + FCT
              </p>

              <h1 className="font-editorial text-4xl sm:text-5xl lg:text-[3.4rem] font-bold leading-[1.06] tracking-tight">
                Structure makes good Nigerian food{' '}
                <span className="italic font-normal text-[var(--ck-accent)]">effortless</span>.
              </h1>

              <p className="text-base sm:text-lg text-[var(--ck-text-muted)] leading-relaxed max-w-xl">
                Plan authentic meals around your exact Naira budget, track what is already in your pantry, and shop open markets or major supermarkets across Nigeria inside an atmosphere styled in any color you love.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/register"
                  onPointerEnter={warmAuth}
                  onFocus={warmAuth}
                  className="ck-btn-lift inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-[var(--ck-primary)] hover:bg-[var(--ck-primary-hover)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[50px] whitespace-nowrap"
                >
                  <span>Sign Up with Email</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <button
                  type="button"
                  onClick={handleGuestPreview}
                  onPointerEnter={() => preloadRoute('planner')}
                  onFocus={() => preloadRoute('planner')}
                  className="ck-btn-lift inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)] text-sm font-semibold min-h-[50px] whitespace-nowrap"
                >
                  <span>Preview Planner</span>
                </button>
              </div>

              {/* Clean 3-Stat Anchor */}
              <div className="grid grid-cols-3 gap-4 pt-5 border-t border-[var(--ck-border)] max-w-lg">
                <div>
                  <p className="font-mono-num text-xl font-bold">36 + FCT</p>
                  <p className="text-xs text-[var(--ck-text-muted)] mt-0.5">States Covered</p>
                </div>
                <div>
                  <p className="font-mono-num text-xl font-bold">₦-First</p>
                  <p className="text-xs text-[var(--ck-text-muted)] mt-0.5">Derica, Mudu & Paint</p>
                </div>
                <div>
                  <p className="font-mono-num text-xl font-bold">∞ Colors</p>
                  <p className="text-xs text-[var(--ck-text-muted)] mt-0.5">Bespoke Glossy Theme</p>
                </div>
              </div>
            </div>

            {/* Luxury Glossy Editorial Visual Frame */}
            <div className="lg:col-span-6">
              <div className="ck-obsidian-gloss rounded-[2rem] p-3 sm:p-4 space-y-3">
                <div className="relative rounded-[1.5rem] overflow-hidden aspect-[16/11] border border-white/15">
                  <img
                    src="/src/assets/images/atelier_nigerian_table_1795903312032.jpg"
                    alt="Warm Nigerian dining table featuring jollof rice, fried plantain, and rich stew"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                  <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-white/75 font-semibold">
                        Weekly Household Basket · Abuja, Lagos & Nationwide
                      </p>
                      <p className="font-editorial text-xl sm:text-2xl font-bold text-white mt-0.5">
                        Balanced Meals. Zero Overspend.
                      </p>
                    </div>
                    <div className="rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 px-3.5 py-2 text-right">
                      <p className="text-[10px] uppercase tracking-wider text-white/75">Est. Basket</p>
                      <p className="font-mono-num text-sm font-bold text-white">₦14,800 – ₦17,900</p>
                    </div>
                  </div>
                </div>

                {/* Tactile 3-dish strip */}
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    {
                      src: '/src/assets/images/meal_jollof_plantain_1795900704846.jpg',
                      title: 'Jollof & Dodo',
                      cost: '₦2,100–₦2,600',
                    },
                    {
                      src: '/src/assets/images/meal_egusi_swallow_1795900705324.jpg',
                      title: 'Egusi & Semo',
                      cost: '₦2,400–₦3,000',
                    },
                    {
                      src: '/src/assets/images/meal_beans_plantain_1795900705708.jpg',
                      title: 'Ewa Riro & Egg',
                      cost: '₦1,550–₦1,950',
                    },
                  ].map((dish) => (
                    <div
                      key={dish.title}
                      className="rounded-2xl overflow-hidden bg-white/8 border border-white/12 p-2 space-y-1.5"
                    >
                      <img
                        src={dish.src}
                        alt={dish.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-16 sm:h-20 object-cover rounded-xl"
                      />
                      <p className="text-xs font-semibold text-white truncate">{dish.title}</p>
                      <p className="font-mono-num text-[11px] text-white/75">{dish.cost}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Glossy Theme Studio Preview */}
        <section id="universes" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="ck-panel rounded-[2rem] overflow-hidden">
            <div className="ck-woven-rule" />
            <div className="p-6 sm:p-10 grid lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6 space-y-4">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ck-primary)]">
                  <Palette className="w-4 h-4" />
                  <span>Glossy Experience Color Studio</span>
                </div>
                <h2 className="font-editorial text-2xl sm:text-3xl font-bold leading-snug">
                  Pick any color after you register — watch your whole kitchen transform
                </h2>
                <p className="text-sm text-[var(--ck-text-muted)] leading-relaxed">
                  Start with ChowKart Original by default, or select any jewel tone or custom hex color during onboarding. Every porcelain surface, glass sheen, accent button, and budget ring adapts harmoniously while staying effortless to read.
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setTheme('chowkart-original')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                      theme === 'chowkart-original'
                        ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] border-[var(--ck-primary)]'
                        : 'border-[var(--ck-border)] bg-[var(--ck-surface)]'
                    }`}
                  >
                    Default Original
                  </button>
                  <label className="ck-btn-lift inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] text-xs font-semibold cursor-pointer">
                    <span
                      className="w-4 h-4 rounded-full border border-black/15"
                      style={{ backgroundColor: customColor }}
                    />
                    <span>Try Any Color</span>
                    <input
                      type="color"
                      aria-label="Preview custom theme color"
                      value={customColor}
                      onChange={(e) => setCustomTheme(e.target.value)}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
                {LUXURY_JEWEL_PRESETS.map((preset) => {
                  const active = theme === 'custom' && customColor === preset.hex;
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() => setCustomTheme(preset.hex)}
                      className={`ck-btn-lift text-left p-3.5 rounded-2xl border transition-all space-y-2 ${
                        active
                          ? 'border-[var(--ck-primary)] ring-2 ring-[var(--ck-primary)]/20 bg-[var(--ck-surface)]'
                          : 'border-[var(--ck-border)] bg-[var(--ck-bg)]/80 hover:bg-[var(--ck-surface)]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className="w-7 h-7 rounded-xl border border-white/40 shadow-sm"
                          style={{
                            background: `linear-gradient(135deg, ${preset.hex}, #1A1612)`,
                          }}
                        />
                        {active && <Check className="w-4 h-4 text-[var(--ck-primary)]" />}
                      </div>
                      <p className="text-xs font-semibold leading-tight">{preset.name}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Core Pillars & Nationwide Positioning */}
        <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="grid md:grid-cols-3 gap-6">
            <div className="ck-panel rounded-3xl p-6 sm:p-7 space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-[var(--ck-success-bg)] text-[var(--ck-success-text)] flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="font-editorial text-xl font-bold">Saved Account History & Living Pantry</h3>
              <p className="text-sm text-[var(--ck-text-muted)] leading-relaxed">
                Register with your email so your pantry staples, past Naira budgets, meal schedules, and Chowie conversations are safely saved to your private profile across sessions.
              </p>
            </div>

            <div id="nationwide" className="ck-panel rounded-3xl p-6 sm:p-7 space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-[var(--ck-warn-bg)] text-[var(--ck-warn-text)] flex items-center justify-center">
                <Store className="w-5 h-5" />
              </div>
              <h3 className="font-editorial text-xl font-bold">All 36 States, Supermarkets & Local Markets</h3>
              <p className="text-sm text-[var(--ck-text-muted)] leading-relaxed">
                Shop Shoprite, Spar, Market Square, Prince Ebeano, Next Cash & Carry, Justrite, Bokku, or open markets like Mile 12, Wuse, Bodija, Ogbete, and Mile 1 — or add your local market directly.
              </p>
            </div>

            <div className="ck-panel rounded-3xl p-6 sm:p-7 space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-[var(--ck-success-bg)] text-[var(--ck-success-text)] flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <h3 className="font-editorial text-xl font-bold">Real Kitchen Reserves & Offline Mode</h3>
              <p className="text-sm text-[var(--ck-text-muted)] leading-relaxed">
                Factor in pepper grinding, market transport, and cooking gas reserves, switch between quick weekday meals or batch pots, and tick items offline inside the market.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--ck-border)] bg-[var(--ck-surface-glass)] backdrop-blur-lg mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--ck-text-muted)]">
          <div className="flex items-center gap-3">
            <ChowKartLogo variant="compact" />
            <span>Structure makes good food effortless.</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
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
            <span>Sample baselines are starting references; Partner Store feeds expand nationwide.</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
