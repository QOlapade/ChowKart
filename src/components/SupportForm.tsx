import React, { useEffect, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { inputCls } from './CatalogForms';
import { apiUrl } from '../lib/apiBase';
import { supabase } from '../lib/supabase';
import {
  SUPPORT_MESSAGE_MAX,
  SUPPORT_TOPICS,
  validateSupportRequest,
  whatsappHref,
  type SupportTopic,
} from '../lib/support';

export const SupportForm: React.FC<{
  idPrefix: string;
  compact?: boolean;
  defaultTopic?: SupportTopic;
}> = ({ idPrefix, compact = false, defaultTopic = 'order' }) => {
  const { user, profile } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState<SupportTopic>(defaultTopic);
  const [message, setMessage] = useState('');
  const [trap, setTrap] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [whatsapp, setWhatsapp] = useState('');

  useEffect(() => {
    setName((n) => n || profile?.fullName || '');
    setEmail((e) => e || user?.email || '');
  }, [profile?.fullName, user?.email]);

  useEffect(() => {
    if (!compact) return;
    void supabase
      .from('support_contacts')
      .select('channel, value')
      .eq('channel', 'whatsapp')
      .then(({ data }) => {
        const row = (data ?? []).find((c) => c.channel === 'whatsapp');
        setWhatsapp(typeof row?.value === 'string' ? row.value : '');
      });
  }, [compact]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const problem = validateSupportRequest({ name, email, message });
    if (problem) {
      setError(problem);
      return;
    }
    if (trap) {
      setSent(true);
      return;
    }
    const payload = {
      name: name.trim(),
      email: email.trim(),
      topic,
      message: message.trim(),
    };
    setSending(true);
    const { error: err } = await supabase.from('support_requests').insert({
      ...payload,
      user_id: user?.uid ?? null,
    });
    setSending(false);
    if (err) {
      console.error('Could not send support request', err.message);
      setError('We could not send your message right now. Please try again in a moment.');
      return;
    }
    setSent(true);
    setMessage('');
    void fetch(apiUrl('/api/support/notify'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => undefined);
  };

  const wa = whatsappHref(whatsapp, message);

  if (sent) {
    return (
      <div
        role="status"
        className="rounded-2xl border border-[var(--ck-success-text)] p-4 text-xs font-medium"
        style={{ backgroundColor: 'var(--ck-success-bg)', color: 'var(--ck-success-text)' }}
      >
        Thanks, your message is in. We will reply to the email you gave us.
      </div>
    );
  }

  const fieldCls = compact ? 'space-y-3' : 'space-y-4';

  return (
    <form onSubmit={handleSubmit} className={`${fieldCls} text-[var(--ck-text)]`}>
      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--ck-danger)] p-3.5 text-xs font-medium"
          style={{ backgroundColor: 'var(--ck-danger-bg)', color: 'var(--ck-danger-text)' }}
        >
          {error}
        </div>
      )}
      <div className={compact ? 'space-y-3' : 'grid sm:grid-cols-2 gap-4'}>
        <div>
          <label htmlFor={`${idPrefix}-name`} className="block text-xs font-semibold mb-1.5">
            Your name
          </label>
          <input
            id={`${idPrefix}-name`}
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputCls}
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-email`} className="block text-xs font-semibold mb-1.5">
            Email address
          </label>
          <input
            id={`${idPrefix}-email`}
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
      {!compact && (
        <div>
          <label htmlFor={`${idPrefix}-topic`} className="block text-xs font-semibold mb-1.5">
            What is it about?
          </label>
          <select
            id={`${idPrefix}-topic`}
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
      )}
      <div>
        <label htmlFor={`${idPrefix}-message`} className="block text-xs font-semibold mb-1.5">
          Message
        </label>
        <textarea
          id={`${idPrefix}-message`}
          required
          rows={compact ? 4 : 6}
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
      <div className={compact ? 'flex flex-col gap-2' : 'flex flex-wrap items-center gap-3'}>
        <button
          type="submit"
          disabled={sending}
          className="ck-btn-lift px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px] disabled:opacity-60"
        >
          {sending ? 'Sending…' : 'Send message'}
        </button>
        {compact && wa && (
          <a
            href={wa}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-surface)] text-xs font-semibold text-[var(--ck-text)] min-h-[44px]"
          >
            <MessageCircle className="w-4 h-4" />
            Send on WhatsApp
          </a>
        )}
      </div>
    </form>
  );
};
