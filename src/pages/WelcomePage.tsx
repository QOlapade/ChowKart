import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ShieldCheck, Sparkles, Store } from 'lucide-react';
import { ChowKartLogo } from '../components/ChowKartLogo';
import { useAuth } from '../context/AuthContext';
import { preloadLandingRoutes, preloadRoute } from '../lib/routePreload';

/** One headline, used in the hero and the footer. */
export const LANDING_HEADLINE = 'Plan a week of Nigerian meals within your budget';

export const WelcomePage: React.FC = () => {
  const { enterGuestMode } = useAuth();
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
              What you get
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
              <span className="hidden sm:inline">Create free account</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-14 lg:pt-16 lg:pb-20">
          <div className="grid lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            <div className="lg:col-span-6 space-y-6">
              <p className="text-xs font-semibold tracking-wider uppercase text-[var(--ck-primary)]">
                For Nigerian homes · All 36 states + FCT · Free to use
              </p>

              <h1 className="font-editorial text-4xl sm:text-5xl lg:text-[3.4rem] font-bold leading-[1.06] tracking-tight">
                {LANDING_HEADLINE}.
              </h1>

              <p className="text-base sm:text-lg text-[var(--ck-text-muted)] leading-relaxed max-w-xl">
                Tell ChowKart your budget, who you cook for and where you shop. It plans the meals, writes the market list in derica, mudu and paint, and leaves off what you already have at home. A family of five on ₦80,000 for the week gets soup and swallow days, not only rice.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/register"
                  onPointerEnter={warmAuth}
                  onFocus={warmAuth}
                  className="ck-btn-lift inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-[var(--ck-primary)] hover:bg-[var(--ck-primary-hover)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[50px] whitespace-nowrap"
                >
                  <span>Create free account</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <button
                  type="button"
                  onClick={handleGuestPreview}
                  onPointerEnter={() => preloadRoute('planner')}
                  onFocus={() => preloadRoute('planner')}
                  className="ck-btn-lift inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl border border-[var(--ck-border-strong)] bg-[var(--ck-surface)] hover:bg-[var(--ck-surface-alt)] text-sm font-semibold min-h-[50px] whitespace-nowrap"
                >
                  <span>Try the planner</span>
                </button>
              </div>

              {/* Clean 3-Stat Anchor */}
              <div className="grid grid-cols-3 gap-4 pt-5 border-t border-[var(--ck-border)] max-w-lg">
                <div>
                  <p className="font-mono-num text-xl font-bold">36 + FCT</p>
                  <p className="text-xs text-[var(--ck-text-muted)] mt-0.5">States covered</p>
                </div>
                <div>
                  <p className="font-mono-num text-xl font-bold">₦ budget</p>
                  <p className="text-xs text-[var(--ck-text-muted)] mt-0.5">Derica, mudu and paint</p>
                </div>
                <div>
                  <p className="font-mono-num text-xl font-bold">Free</p>
                  <p className="text-xs text-[var(--ck-text-muted)] mt-0.5">No card needed</p>
                </div>
              </div>
            </div>

            {/* Hero picture: a sample week */}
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
                        A week for a family of four
                      </p>
                      <p className="font-editorial text-xl sm:text-2xl font-bold text-white mt-0.5">
                        Meals that fit the budget
                      </p>
                    </div>
                    <div className="rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 px-3.5 py-2 text-right">
                      <p className="text-[10px] uppercase tracking-wider text-white/75">Market list</p>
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

        {/* Core Pillars & Nationwide Positioning */}
        <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
          <div className="grid md:grid-cols-3 gap-6">
            <div className="ck-panel rounded-3xl p-6 sm:p-7 space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-[var(--ck-success-bg)] text-[var(--ck-success-text)] flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="font-editorial text-xl font-bold">Your plans and pantry, saved</h3>
              <p className="text-sm text-[var(--ck-text-muted)] leading-relaxed">
                Sign up with your email and your plans, budgets, pantry and Chowie chats stay on your account, on any phone or computer.
              </p>
            </div>

            <div id="nationwide" className="ck-panel rounded-3xl p-6 sm:p-7 space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-[var(--ck-warn-bg)] text-[var(--ck-warn-text)] flex items-center justify-center">
                <Store className="w-5 h-5" />
              </div>
              <h3 className="font-editorial text-xl font-bold">Your market, wherever you are</h3>
              <p className="text-sm text-[var(--ck-text-muted)] leading-relaxed">
                Shop Shoprite, Spar, Market Square, Prince Ebeano, Next Cash & Carry, Justrite, Bokku, or open markets like Mile 12, Wuse, Bodija, Ogbete, and Mile 1 — or add your local market directly.
              </p>
            </div>

            <div className="ck-panel rounded-3xl p-6 sm:p-7 space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-[var(--ck-success-bg)] text-[var(--ck-success-text)] flex items-center justify-center">
                <Sparkles className="w-5 h-5" />
              </div>
              <h3 className="font-editorial text-xl font-bold">Built for real kitchens</h3>
              <p className="text-sm text-[var(--ck-text-muted)] leading-relaxed">
                Count pepper grinding, transport and gas, pick quick weekday meals or cook once and eat twice, and tick items off in the market even without data.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--ck-border)] bg-[var(--ck-surface-glass)] backdrop-blur-lg mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-wrap items-center justify-between gap-4 text-xs text-[var(--ck-text-muted)]">
          <div className="flex items-center gap-3">
            <ChowKartLogo variant="compact" />
            <span>{LANDING_HEADLINE}. Free to use.</span>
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
