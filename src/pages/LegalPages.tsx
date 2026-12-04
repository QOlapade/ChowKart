import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, FileText, ShieldCheck } from 'lucide-react';
import { ChowKartLogo } from '../components/ChowKartLogo';

const LAST_UPDATED = '3 December 2026';

export const LegalShell: React.FC<{
  badge: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  otherLink: { to: string; label: string };
  dated?: boolean;
  children: React.ReactNode;
}> = ({ badge, title, subtitle, icon, otherLink, dated = true, children }) => (
  <div className="min-h-screen bg-[var(--ck-bg)] text-[var(--ck-text)] flex flex-col">
    <header className="sticky top-0 z-30 pt-[env(safe-area-inset-top)] border-b border-[var(--ck-border)] bg-[var(--ck-surface-glass)] backdrop-blur-xl">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <Link to="/welcome" aria-label="ChowKart Home">
          <ChowKartLogo variant="header" />
        </Link>
        <div className="flex items-center gap-4 text-xs font-semibold">
          <Link to={otherLink.to} className="text-[var(--ck-text-muted)] hover:text-[var(--ck-text)]">
            {otherLink.label}
          </Link>
          <Link
            to="/welcome"
            className="inline-flex items-center gap-1.5 text-[var(--ck-primary)] hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to ChowKart</span>
          </Link>
        </div>
      </div>
    </header>

    <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-6">
      <div className="ck-panel rounded-[2rem] overflow-hidden">
        <div className="ck-woven-rule" aria-hidden="true" />
        <div className="p-6 sm:p-10 space-y-6">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[var(--ck-success-bg)] text-[var(--ck-success-text)] flex items-center justify-center shrink-0">
              {icon}
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ck-primary)]">{badge}</p>
              <h1 className="font-editorial text-2xl sm:text-3xl font-bold mt-0.5">{title}</h1>
              <p className="text-xs text-[var(--ck-text-muted)] mt-1">
                {subtitle}
                {dated && ` · Last updated: ${LAST_UPDATED}`}
              </p>
            </div>
          </div>

          <div className="space-y-5 text-sm leading-relaxed text-[var(--ck-text-muted)]">{children}</div>
        </div>
      </div>
    </main>

    <footer className="border-t border-[var(--ck-border)] bg-[var(--ck-surface-glass)] backdrop-blur-lg">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--ck-text-muted)]">
        <span>ChowKart — Nigerian Food Budgeting &amp; Meal Planning</span>
        <div className="flex items-center gap-4">
          <Link to="/welcome" className="hover:text-[var(--ck-text)] hover:underline">
            Home
          </Link>
          <Link to="/about" className="hover:text-[var(--ck-text)] hover:underline">
            About us
          </Link>
          <Link to="/contact" className="hover:text-[var(--ck-text)] hover:underline">
            Contact us
          </Link>
          <Link to="/privacy" className="hover:text-[var(--ck-text)] hover:underline">
            Privacy Policy
          </Link>
          <Link to="/terms" className="hover:text-[var(--ck-text)] hover:underline">
            Terms of Service
          </Link>
        </div>
      </div>
    </footer>
  </div>
);

export const PrivacyPolicyPage: React.FC = () => (
  <LegalShell
    badge="NDPA 2023 Compliant"
    title="ChowKart Privacy Policy"
    subtitle="How ChowKart collects, uses, protects, and deletes your personal data"
    icon={<ShieldCheck className="w-5 h-5" />}
    otherLink={{ to: '/terms', label: 'Terms of Service' }}
  >
    <section className="space-y-2">
      <h2 className="font-editorial text-lg font-bold text-[var(--ck-text)]">1. Overview</h2>
      <p>
        ChowKart (&quot;we&quot;, &quot;our&quot;, &quot;us&quot;) provides Nigerian food budgeting, grocery list
        planning, meal timetables, kitchen stock tracking, and AI cooking guidance through{' '}
        <strong className="text-[var(--ck-text)]">https://chowkart-chi.vercel.app</strong> and our mobile apps. We
        process personal data in accordance with the{' '}
        <strong className="text-[var(--ck-text)]">Nigeria Data Protection Act (NDPA) 2023</strong> and Google API
        Services User Data Policy where Google Sign-In is used.
      </p>
    </section>

    <section className="space-y-2">
      <h2 className="font-editorial text-lg font-bold text-[var(--ck-text)]">2. Information We Collect</h2>
      <ul className="list-disc pl-5 space-y-1.5">
        <li>
          <strong className="text-[var(--ck-text)]">Account details:</strong> your full name and email address when you
          register with email/password or sign in with Google.
        </li>
        <li>
          <strong className="text-[var(--ck-text)]">Google Sign-In data:</strong> if you choose Continue with Google, we
          request only basic OpenID identity scopes (email address and display name) solely to authenticate your
          account and pre-fill your ChowKart profile. We never request access to your Gmail, Drive, Contacts, or
          Calendar, and we never sell or share Google user data for advertising.
        </li>
        <li>
          <strong className="text-[var(--ck-text)]">Household &amp; dietary profile:</strong> your Nigerian state and
          neighbourhood, preferred market or supermarket, household size, budget, cooking days, pantry staples,
          allergies, food dislikes, diet type, and theme preference.
        </li>
        <li>
          <strong className="text-[var(--ck-text)]">Saved plans &amp; kitchen stock:</strong> grocery lists, meal
          timetables, shopping check-offs, pantry inventory batches, and optional Chowie chat threads or saved memory
          notes.
        </li>
        <li>
          <strong className="text-[var(--ck-text)]">Optional device location (GPS):</strong> when you tap{' '}
          <em>Use my location</em>, your coordinates are matched locally on your device against Nigerian states and
          areas to suggest nearby markets. Raw GPS coordinates are never transmitted to or stored on our servers.
        </li>
      </ul>
    </section>

    <section className="space-y-2">
      <h2 className="font-editorial text-lg font-bold text-[var(--ck-text)]">3. How We Use Your Data</h2>
      <ul className="list-disc pl-5 space-y-1.5">
        <li>Generate naira-budgeted grocery lists and meal schedules tailored to your chosen Nigerian market.</li>
        <li>Strictly filter out allergens, disliked ingredients, and restricted foods from meal recommendations.</li>
        <li>Sync your plans, pantry, and preferences across devices and cache active lists locally for offline Market Mode.</li>
        <li>Respond to your questions in Chowie AI (sent with <code className="text-xs">store: false</code> so the AI provider does not retain your prompts for model training).</li>
      </ul>
    </section>

    <section className="space-y-2">
      <h2 className="font-editorial text-lg font-bold text-[var(--ck-text)]">
        4. Storage, Security &amp; Third-Party Processors
      </h2>
      <p>
        Account authentication and cloud data are hosted on <strong className="text-[var(--ck-text)]">Supabase</strong>{' '}
        (PostgreSQL) protected by Row Level Security (RLS), ensuring each shopper can only read or edit their own
        records. Our web application and server functions are hosted on{' '}
        <strong className="text-[var(--ck-text)]">Vercel</strong>. Offline copies of your active plan are stored in your
        device&apos;s IndexedDB and <code className="text-xs">localStorage</code> and cleared when you sign out or
        delete your account.
      </p>
    </section>

    <section className="space-y-2">
      <h2 className="font-editorial text-lg font-bold text-[var(--ck-text)]">
        5. Your NDPA 2023 Rights &amp; Account Deletion
      </h2>
      <p>
        Under the Nigeria Data Protection Act 2023, you have the right to access, rectify, or erase your personal data
        and withdraw consent at any time. You can permanently delete your ChowKart account — including your profile,
        saved plans, kitchen stock, Chowie history, and local device cache — directly inside the app under{' '}
        <strong className="text-[var(--ck-text)]">Profile Settings → Privacy, Data &amp; Account → Delete my account</strong>.
      </p>
    </section>

    <section className="space-y-2">
      <h2 className="font-editorial text-lg font-bold text-[var(--ck-text)]">6. Contact</h2>
      <p>
        For privacy questions, data-access requests, or account deletion assistance, please contact the ChowKart team
        via our repository support page at{' '}
        <a
          href="https://github.com/QOlapade/ChowKart/issues"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-[var(--ck-primary)] hover:underline"
        >
          github.com/QOlapade/ChowKart
        </a>
        .
      </p>
    </section>
  </LegalShell>
);

export const TermsOfServicePage: React.FC = () => (
  <LegalShell
    badge="Terms & Conditions"
    title="ChowKart Terms of Service"
    subtitle="Rules and disclaimers governing your use of ChowKart"
    icon={<FileText className="w-5 h-5" />}
    otherLink={{ to: '/privacy', label: 'Privacy Policy' }}
  >
    <section className="space-y-2">
      <h2 className="font-editorial text-lg font-bold text-[var(--ck-text)]">1. Acceptance of Terms</h2>
      <p>
        By accessing or using ChowKart at{' '}
        <strong className="text-[var(--ck-text)]">https://chowkart-chi.vercel.app</strong> or via our mobile apps, you
        agree to these Terms of Service and our{' '}
        <Link to="/privacy" className="font-semibold text-[var(--ck-primary)] hover:underline">
          Privacy Policy
        </Link>
        . If you do not agree, please discontinue use of the service.
      </p>
    </section>

    <section className="space-y-2">
      <h2 className="font-editorial text-lg font-bold text-[var(--ck-text)]">2. Description of Service</h2>
      <p>
        ChowKart is a budgeting and meal-planning tool designed for Nigerian households and students. It helps estimate
        grocery baskets across local open markets and supermarkets, generate cookable meal schedules, track kitchen
        stock, and provide budget guidance through Chowie AI.
      </p>
    </section>

    <section className="space-y-2">
      <h2 className="font-editorial text-lg font-bold text-[var(--ck-text)]">3. Market Price Estimates</h2>
      <p>
        Prices shown in ChowKart are indicative low–high ranges based on sample baselines, field checks, and reviewed
        community reports. Real market prices in Nigeria fluctuate daily by vendor, season, location, and negotiation.
        ChowKart does not sell groceries, process payments, or guarantee exact shelf or stall prices.
      </p>
    </section>

    <section className="space-y-2">
      <h2 className="font-editorial text-lg font-bold text-[var(--ck-text)]">4. Dietary &amp; Allergy Disclaimer</h2>
      <p>
        While ChowKart applies dietary and allergen filters to exclude flagged meals and ingredients, ChowKart is a
        planning aid — not medical or nutritional advice. If you have severe food allergies or medical dietary needs,
        always inspect physical ingredient labels and verify recipes before cooking or eating.
      </p>
    </section>

    <section className="space-y-2">
      <h2 className="font-editorial text-lg font-bold text-[var(--ck-text)]">
        5. Accounts, Community Submissions &amp; Acceptable Use
      </h2>
      <ul className="list-disc pl-5 space-y-1.5">
        <li>You are responsible for keeping your account credentials secure.</li>
        <li>
          Community price reports, custom foods, and recipes submitted for public review must be accurate and lawful.
          Administrators may edit, reject, or remove submissions that are inaccurate or abusive.
        </li>
        <li>
          You agree not to attempt unauthorized access, scrape or overload API endpoints, or misuse Chowie AI.
        </li>
      </ul>
    </section>

    <section className="space-y-2">
      <h2 className="font-editorial text-lg font-bold text-[var(--ck-text)]">
        6. Account Deletion &amp; Service Availability
      </h2>
      <p>
        You may delete your account at any time from{' '}
        <strong className="text-[var(--ck-text)]">Profile Settings → Privacy, Data &amp; Account</strong>. We provide
        ChowKart &quot;as is&quot; without warranties of uninterrupted availability and are not liable for indirect
        losses arising from market price changes or third-party outages.
      </p>
    </section>

    <section className="space-y-2">
      <h2 className="font-editorial text-lg font-bold text-[var(--ck-text)]">7. Governing Law &amp; Updates</h2>
      <p>
        These Terms are governed by the laws of the Federal Republic of Nigeria. We may update these Terms as ChowKart
        evolves; continued use after updates constitutes acceptance of the revised Terms.
      </p>
    </section>
  </LegalShell>
);
