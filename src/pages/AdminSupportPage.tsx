import React, { useCallback, useEffect, useState } from 'react';
import { Check, RotateCcw, ShieldAlert } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { inputCls } from '../components/CatalogForms';
import { assertDbMutation, fromRow, supabase } from '../lib/supabase';
import { SUPPORT_TOPICS, isValidEmail, normalizeWhatsapp } from '../lib/support';

interface SupportRequest {
  id: string;
  name: string;
  email: string;
  topic: string;
  message: string;
  status: 'open' | 'resolved';
  createdAt: string;
}

interface ContactDraft {
  value: string;
  enabled: boolean;
}

const EMPTY_DRAFT: ContactDraft = { value: '', enabled: false };
const btn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--ck-border)] text-xs font-semibold min-h-[40px]';

const Switch: React.FC<{ label: string; checked: boolean; onChange: (v: boolean) => void }> = ({ label, checked, onChange }) => (
  <label className="inline-flex items-center gap-2 text-xs font-semibold min-h-[44px]">
    <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="w-4 h-4" />
    {label}
  </label>
);

export const AdminSupportPage: React.FC = () => {
  const { isAdmin } = useAuth();
  const [requests, setRequests] = useState<SupportRequest[]>([]);
  const [tab, setTab] = useState<'open' | 'resolved'>('open');
  const [email, setEmail] = useState<ContactDraft>(EMPTY_DRAFT);
  const [whatsapp, setWhatsapp] = useState<ContactDraft>(EMPTY_DRAFT);
  const [message, setMessage] = useState<string | null>(null);

  const flash = (text: string) => {
    setMessage(text);
    window.setTimeout(() => setMessage(null), 5000);
  };

  const load = useCallback(async () => {
    const [reqRes, contactRes] = await Promise.all([
      supabase.from('support_requests').select('*').order('created_at', { ascending: false }),
      supabase.from('support_contacts').select('channel, value, enabled'),
    ]);
    if (reqRes.error) flash('Could not load support messages.');
    else setRequests((reqRes.data || []).map((r) => fromRow<SupportRequest>(r)));
    for (const c of contactRes.data || []) {
      const draft = { value: c.value as string, enabled: c.enabled as boolean };
      if (c.channel === 'email') setEmail(draft);
      else setWhatsapp(draft);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) void load();
  }, [isAdmin, load]);

  if (!isAdmin) {
    return (
      <div className="ck-panel rounded-3xl p-10 text-center space-y-3 max-w-lg mx-auto mt-6">
        <ShieldAlert className="w-10 h-10 text-[var(--ck-danger)] mx-auto" />
        <h1 className="font-editorial text-2xl font-bold">Administrator access required</h1>
        <p className="text-sm text-[var(--ck-text-muted)]">Only ChowKart admins can read support messages.</p>
      </div>
    );
  }

  const saveContacts = async () => {
    const emailValue = email.value.trim();
    const whatsappValue = whatsapp.value.trim() ? normalizeWhatsapp(whatsapp.value) : '';
    if (emailValue && !isValidEmail(emailValue)) return flash('Enter a valid support email address.');
    if (whatsappValue === null) return flash('Enter the WhatsApp number with its country code, like +2348012345678.');
    if ((email.enabled && !emailValue) || (whatsapp.enabled && !whatsappValue)) {
      return flash('Add a value before switching a contact on.');
    }
    try {
      for (const [channel, draft] of [['email', { value: emailValue, enabled: email.enabled }], ['whatsapp', { value: whatsappValue, enabled: whatsapp.enabled }]] as const) {
        assertDbMutation(
          await supabase.from('support_contacts').update(draft).eq('channel', channel).select(),
          'update',
          'support_contacts',
          { exactRows: 1 }
        );
      }
      setEmail({ ...email, value: emailValue });
      setWhatsapp({ ...whatsapp, value: whatsappValue });
      flash('Saved the support contact details.');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not save the contact details.');
    }
  };

  const setStatus = async (r: SupportRequest, status: SupportRequest['status']) => {
    try {
      assertDbMutation(
        await supabase.from('support_requests').update({ status }).eq('id', r.id).select(),
        'update',
        'support_requests',
        { exactRows: 1 }
      );
      setRequests((list) => list.map((x) => (x.id === r.id ? { ...x, status } : x)));
    } catch (e) {
      flash(e instanceof Error ? e.message : 'Could not update the message.');
    }
  };

  const shown = requests.filter((r) => r.status === tab);
  const count = (s: SupportRequest['status']) => requests.filter((r) => r.status === s).length;
  const tabBtn = (id: 'open' | 'resolved', label: string) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => setTab(id)}
      className={`px-4 py-2 rounded-xl text-sm font-semibold min-h-[44px] ${tab === id ? 'bg-[var(--ck-primary)] text-[var(--ck-primary-fg)]' : 'bg-[var(--ck-surface)] border border-[var(--ck-border)]'}`}
    >
      {label}<span className="ml-1.5 opacity-80">({count(id)})</span>
    </button>
  );

  return (
    <div className="space-y-6 max-w-5xl">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--ck-text-muted)]">Admin</p>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold mt-1">Support inbox</h1>
        </div>
        <button type="button" onClick={() => void load()} className="px-3 py-2 rounded-xl border border-[var(--ck-border)] text-sm font-semibold min-h-[40px]">Refresh</button>
      </header>

      {message && <p role="status" className="rounded-xl bg-[var(--ck-surface)] border border-[var(--ck-border)] px-4 py-3 text-sm">{message}</p>}

      <section className="ck-panel rounded-2xl p-4 space-y-3">
        <div>
          <h2 className="font-semibold">Support contact</h2>
          <p className="text-xs text-[var(--ck-text-muted)]">Shown as buttons on the Contact page only while switched on.</p>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label htmlFor="support-contact-email" className="block text-xs font-semibold">Support email</label>
            <input id="support-contact-email" type="email" maxLength={254} className={inputCls} value={email.value} onChange={(e) => setEmail({ ...email, value: e.target.value })} placeholder="help@example.com" />
            <Switch label="Show on Contact page" checked={email.enabled} onChange={(enabled) => setEmail({ ...email, enabled })} />
          </div>
          <div className="space-y-1">
            <label htmlFor="support-contact-whatsapp" className="block text-xs font-semibold">WhatsApp number</label>
            <input id="support-contact-whatsapp" inputMode="tel" maxLength={20} className={inputCls} value={whatsapp.value} onChange={(e) => setWhatsapp({ ...whatsapp, value: e.target.value })} placeholder="+2348012345678" />
            <Switch label="Show on Contact page" checked={whatsapp.enabled} onChange={(enabled) => setWhatsapp({ ...whatsapp, enabled })} />
          </div>
        </div>
        <button type="button" onClick={() => void saveContacts()} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] text-sm font-semibold min-h-[44px]">
          Save contact details
        </button>
      </section>

      <div role="tablist" className="flex flex-wrap gap-2">
        {tabBtn('open', 'Open')}
        {tabBtn('resolved', 'Resolved')}
      </div>

      <ul className="space-y-3">
        {shown.length === 0 && <li className="text-sm text-[var(--ck-text-muted)]">No {tab} messages.</li>}
        {shown.map((r) => (
          <li key={r.id} className="ck-panel rounded-2xl p-4 space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold">{r.name}</h3>
                <p className="text-xs text-[var(--ck-text-muted)]">
                  <a href={`mailto:${r.email}`} className="text-[var(--ck-primary)] hover:underline">{r.email}</a>
                  {' · '}{SUPPORT_TOPICS.find((t) => t.value === r.topic)?.label ?? r.topic}
                  {' · '}{new Date(r.createdAt).toLocaleString()}
                </p>
              </div>
              {r.status === 'open' ? (
                <button type="button" className={btn} onClick={() => void setStatus(r, 'resolved')}><Check className="w-3.5 h-3.5" /> Mark resolved</button>
              ) : (
                <button type="button" className={btn} onClick={() => void setStatus(r, 'open')}><RotateCcw className="w-3.5 h-3.5" /> Reopen</button>
              )}
            </div>
            <p className="text-sm whitespace-pre-wrap break-words">{r.message}</p>
          </li>
        ))}
      </ul>
    </div>
  );
};
