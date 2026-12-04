export const SUPPORT_TOPICS = [
  { value: 'order', label: 'An order or shopping list' },
  { value: 'account', label: 'My account' },
  { value: 'vendor', label: 'A market or vendor' },
  { value: 'other', label: 'Something else' },
] as const;

export type SupportTopic = (typeof SUPPORT_TOPICS)[number]['value'];

export const SUPPORT_MESSAGE_MIN = 10;
export const SUPPORT_MESSAGE_MAX = 2000;

export const isValidEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;

/** Digits with country code (E.164 without the "+"), or null when it isn't a valid number. */
export function normalizeWhatsapp(raw: string): string | null {
  const digits = raw.trim().replace(/^\+/, '').replace(/[\s\-()]/g, '');
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

export interface SupportContact {
  channel: 'email' | 'whatsapp';
  value: string;
}

/** Link for each switched-on contact; the database only returns the ones an admin turned on. */
export function contactHref(c: SupportContact): string | null {
  if (!c.value) return null;
  return c.channel === 'email' ? `mailto:${c.value}` : `https://wa.me/${c.value}`;
}

export function whatsappHref(number: string, text?: string): string | null {
  const digits = normalizeWhatsapp(number);
  if (!digits) return null;
  const base = `https://wa.me/${digits}`;
  const msg = text?.trim();
  return msg ? `${base}?text=${encodeURIComponent(msg)}` : base;
}

export interface SupportRequestInput {
  name: string;
  email: string;
  topic: SupportTopic;
  message: string;
  userId: string | null;
}

export function validateSupportRequest(
  input: Pick<SupportRequestInput, 'name' | 'email' | 'message'>
): string | null {
  if (!input.name.trim() || input.name.trim().length > 120) return 'Enter your name (up to 120 characters).';
  if (!isValidEmail(input.email.trim())) return 'Enter a valid email address so we can reply.';
  if (input.message.trim().length < SUPPORT_MESSAGE_MIN) {
    return `Please write at least ${SUPPORT_MESSAGE_MIN} characters so we can help.`;
  }
  if (input.message.trim().length > SUPPORT_MESSAGE_MAX) {
    return `Please keep your message within ${SUPPORT_MESSAGE_MAX} characters.`;
  }
  return null;
}
