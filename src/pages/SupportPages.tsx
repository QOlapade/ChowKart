import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Info, LifeBuoy, Mail, MessageCircle } from 'lucide-react';
import { SupportForm } from '../components/SupportForm';
import { supabase } from '../lib/supabase';
import { contactHref, type SupportContact } from '../lib/support';
import { LegalShell } from './LegalPages';

const headingCls = 'font-editorial text-lg font-bold text-[var(--ck-text)]';
const linkCls = 'font-semibold text-[var(--ck-primary)] hover:underline';

export const AboutPage: React.FC = () => (
  <LegalShell
    badge="About us"
    title="About ChowKart"
    subtitle="Nigerian food budgeting and meal planning"
    icon={<Info className="w-5 h-5" />}
    otherLink={{ to: '/contact', label: 'Contact us' }}
    dated={false}
  >
    <section className="space-y-2">
      <h2 className={headingCls}>What ChowKart does</h2>
      <p>
        ChowKart helps Nigerian households plan authentic meals around their exact Naira budget. Set what you can spend,
        and it builds a grocery list and a meal timetable sized in the measures you actually buy, like derica, mudu and
        paint.
      </p>
    </section>
    <section className="space-y-2">
      <h2 className={headingCls}>Shop where you shop</h2>
      <p>
        Prices cover supermarkets such as Shoprite and Spar and open markets such as Mile 12, Wuse and Bodija, across
        all 36 states and the FCT. You can add your own local market, and tick items off offline while you are inside
        the market.
      </p>
    </section>
    <section className="space-y-2">
      <h2 className={headingCls}>Know what is in your kitchen</h2>
      <p>
        Track your pantry and kitchen stock so you buy only what you need, get alerts before food goes off, and cook from
        what you already have. Sign in to keep your plans, pantry and history saved to your private profile.
      </p>
    </section>
    <section className="space-y-2">
      <h2 className={headingCls}>Chowie, your cooking assistant</h2>
      <p>
        Chowie is ChowKart&apos;s AI assistant. Ask it for meal ideas, swaps and cooking guidance that respect your
        budget, allergies and dislikes.
      </p>
    </section>
    <p>
      Questions or feedback?{' '}
      <Link to="/contact" className={linkCls}>
        Contact us
      </Link>
      .
    </p>
  </LegalShell>
);

export const ContactPage: React.FC = () => {
  const [contacts, setContacts] = useState<SupportContact[]>([]);

  useEffect(() => {
    void supabase
      .from('support_contacts')
      .select('channel, value')
      .then(({ data }) => setContacts((data as SupportContact[] | null) ?? []));
  }, []);

  const links = contacts.flatMap((c) => {
    const href = contactHref(c);
    return href ? [{ ...c, href }] : [];
  });

  return (
    <LegalShell
      badge="Support"
      title="Contact us"
      subtitle="Tell us what you need help with"
      icon={<LifeBuoy className="w-5 h-5" />}
      otherLink={{ to: '/about', label: 'About us' }}
      dated={false}
    >
      <SupportForm idPrefix="support" />

      {links.length > 0 && (
        <div className="space-y-2 pt-2">
          <h2 className={headingCls}>Prefer to reach us directly?</h2>
          <div className="flex flex-wrap gap-3">
            {links.map((l) => (
              <a
                key={l.channel}
                href={l.href}
                target={l.channel === 'whatsapp' ? '_blank' : undefined}
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] text-xs font-semibold text-[var(--ck-text)] min-h-[44px]"
              >
                {l.channel === 'email' ? <Mail className="w-4 h-4" /> : <MessageCircle className="w-4 h-4" />}
                {l.channel === 'email' ? 'Email us' : 'Chat on WhatsApp'}
              </a>
            ))}
          </div>
        </div>
      )}
    </LegalShell>
  );
};
