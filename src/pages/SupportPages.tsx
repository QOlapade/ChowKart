import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Info, LifeBuoy, Mail, MessageCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { inputCls } from '../components/CatalogForms';
import { supabase } from '../lib/supabase';
import {
  SUPPORT_MESSAGE_MAX,
  SUPPORT_MESSAGE_MIN,
  SUPPORT_TOPICS,
  contactHref,
  isValidEmail,
  type SupportContact,
  type SupportTopic,
} from '../lib/support';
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
  const { user, profile } = useAuth();
  const [contacts, setContacts] = useState<SupportContact[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState<SupportTopic>('order');
  const [message, setMessage] = useState('');
  const [trap, setTrap] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void supabase
      .from('support_contacts')
      .select('channel, value')
      .then(({ data }) => setContacts((data as SupportContact[] | null) ?? []));
  }, []);

  useEffect(() => {
    setName((n) => n || profile?.fullName || '');
    setEmail((e) => e || user?.email || '');
  }, [profile?.fullName, user?.email]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isValidEmail(email.trim())) {
      setError('Enter a valid email address so we can reply.');
      return;
    }
    if (message.trim().length < SUPPORT_MESSAGE_MIN) {
      setError(`Please write at least ${SUPPORT_MESSAGE_MIN} characters so we can help.`);
      return;
    }
    if (trap) {
      setSent(true);
      return;
    }
    setSending(true);
    const { error: err } = await supabase.from('support_requests').insert({
      user_id: user?.uid ?? null,
      name: name.trim(),
      email: email.trim(),
      topic,
      message: message.trim(),
    });
    setSending(false);
    if (err) {
      console.error('Could not send support request', err.message);
      setError('We could not send your message right now. Please try again in a moment.');
      return;
    }
    setSent(true);
    setMessage('');
  };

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
      {sent ? (
        <div
          role="status"
          className="rounded-2xl border border-[var(--ck-success-text)] p-4 text-xs font-medium"
          style={{ backgroundColor: 'var(--ck-success-bg)', color: 'var(--ck-success-text)' }}
        >
          Thanks, your message is in. We will reply to the email you gave us.
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4 text-[var(--ck-text)]">
          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-[var(--ck-danger)] p-3.5 text-xs font-medium"
              style={{ backgroundColor: 'var(--ck-danger-bg)', color: 'var(--ck-danger-text)' }}
            >
              {error}
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="support-name" className="block text-xs font-semibold mb-1.5">
                Your name
              </label>
              <input
                id="support-name"
                required
                maxLength={120}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="support-email" className="block text-xs font-semibold mb-1.5">
                Email address
              </label>
              <input
                id="support-email"
                type="email"
                required
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label htmlFor="support-topic" className="block text-xs font-semibold mb-1.5">
              What is it about?
            </label>
            <select
              id="support-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value as SupportTopic)}
              className={inputCls}
            >
              {SUPPORT_TOPICS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="support-message" className="block text-xs font-semibold mb-1.5">
              Message
            </label>
            <textarea
              id="support-message"
              required
              rows={6}
              maxLength={SUPPORT_MESSAGE_MAX}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className={inputCls}
            />
          </div>
          <input
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            value={trap}
            onChange={(e) => setTrap(e.target.value)}
            className="hidden"
            name="website"
          />
          <button
            type="submit"
            disabled={sending}
            className="ck-btn-lift px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px] disabled:opacity-60"
          >
            {sending ? 'Sending…' : 'Send message'}
          </button>
        </form>
      )}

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
