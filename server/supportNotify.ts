import { extractClientIp, hashIpKey, serviceRoleClient, type HeaderGetter } from './chowieSecurity.js';
import { isValidEmail, SUPPORT_MESSAGE_MAX, SUPPORT_MESSAGE_MIN, SUPPORT_TOPICS, type SupportTopic } from '../src/lib/support.js';

export const MAX_SUPPORT_NOTIFY_BODY_BYTES = 8 * 1024;
export const SUPPORT_NOTIFY_WINDOW_MS = 10 * 60 * 1000;
export const SUPPORT_NOTIFY_MAX_PER_WINDOW = 5;
const DEFAULT_FROM = 'ChowKart <onboarding@resend.dev>';
const TOPIC_VALUES = new Set<string>(SUPPORT_TOPICS.map((t) => t.value));

export interface SupportNotifyPayload {
  name: string;
  email: string;
  topic: SupportTopic;
  message: string;
}

export interface SupportNotifyRequest {
  ip?: string;
  body: unknown;
}

export interface SupportNotifyDeps {
  env?: NodeJS.ProcessEnv;
  now?: () => number;
  fetchImpl?: typeof fetch;
  getRecipient?: (env: NodeJS.ProcessEnv) => Promise<string | null>;
}

type NotifyJson = { notified: boolean; error?: string; message?: string };

const rateWindows = new Map<string, { start: number; count: number }>();

export function resetSupportNotifyRateLimit(): void {
  rateWindows.clear();
}

export function parseSupportNotifyBody(body: unknown): { ok: true; value: SupportNotifyPayload } | { ok: false; message: string } {
  if (!body || typeof body !== 'object') return { ok: false, message: 'Request body must be a JSON object.' };
  const rec = body as Record<string, unknown>;
  const name = typeof rec.name === 'string' ? rec.name.replace(/\s+/g, ' ').trim() : '';
  const email = typeof rec.email === 'string' ? rec.email.trim() : '';
  const topicRaw = typeof rec.topic === 'string' ? rec.topic.trim() : 'other';
  const message = typeof rec.message === 'string' ? rec.message.trim() : '';
  if (!name || name.length > 120) return { ok: false, message: 'Enter your name (up to 120 characters).' };
  if (!isValidEmail(email)) return { ok: false, message: 'Enter a valid email address so we can reply.' };
  if (!TOPIC_VALUES.has(topicRaw)) return { ok: false, message: 'Choose a valid topic.' };
  if (message.length < SUPPORT_MESSAGE_MIN || message.length > SUPPORT_MESSAGE_MAX) {
    return { ok: false, message: `Please write between ${SUPPORT_MESSAGE_MIN} and ${SUPPORT_MESSAGE_MAX} characters.` };
  }
  return { ok: true, value: { name, email, topic: topicRaw as SupportTopic, message } };
}

function allowIp(ipKey: string, now: number): boolean {
  const cur = rateWindows.get(ipKey);
  if (!cur || now - cur.start >= SUPPORT_NOTIFY_WINDOW_MS) {
    rateWindows.set(ipKey, { start: now, count: 1 });
    return true;
  }
  if (cur.count >= SUPPORT_NOTIFY_MAX_PER_WINDOW) return false;
  cur.count += 1;
  return true;
}

function oneLine(value: string, max: number): string {
  return value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
}

function resolveFrom(raw: string | undefined): string {
  const v = (raw || '').trim();
  return v ? oneLine(v, 200) : DEFAULT_FROM;
}

export async function defaultGetRecipient(env: NodeJS.ProcessEnv): Promise<string | null> {
  const db = serviceRoleClient(env);
  if (!db) return null;
  const { data, error } = await db.from('support_contacts').select('value').eq('channel', 'email').maybeSingle();
  if (error || !data || typeof data.value !== 'string') return null;
  const value = data.value.trim();
  return isValidEmail(value) ? value : null;
}

const topicLabel = (topic: SupportTopic) => SUPPORT_TOPICS.find((t) => t.value === topic)?.label ?? topic;

export async function handleSupportNotify(
  req: SupportNotifyRequest,
  deps: SupportNotifyDeps = {}
): Promise<{ status: number; json: NotifyJson }> {
  const env = deps.env ?? process.env;
  const parsed = parseSupportNotifyBody(req.body);
  if (!parsed.ok) return { status: 400, json: { notified: false, error: 'INVALID_PAYLOAD', message: parsed.message } };

  const quiet = { status: 200, json: { notified: false } as NotifyJson };
  const key = (env.RESEND_API_KEY || '').trim();
  if (!key) return quiet;

  const now = deps.now?.() ?? Date.now();
  const ipKey = hashIpKey(req.ip || 'unknown', env);
  if (!allowIp(ipKey, now)) return quiet;

  const getRecipient = deps.getRecipient ?? defaultGetRecipient;
  let recipient: string | null;
  try {
    recipient = await getRecipient(env);
  } catch (err) {
    console.error('Could not load support email for notification:', err instanceof Error ? err.message : err);
    return quiet;
  }
  if (!recipient) return quiet;

  const { name, email, topic, message } = parsed.value;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const from = resolveFrom(env.SUPPORT_FROM_EMAIL);
  const subject = oneLine(`ChowKart support: ${topicLabel(topic)} from ${name}`, 160);
  const text = `From: ${oneLine(name, 120)} <${oneLine(email, 254)}>\nTopic: ${topicLabel(topic)}\n\n${message}`;

  try {
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [recipient],
        reply_to: email,
        subject,
        text,
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error('Resend support notification failed:', res.status, detail.slice(0, 200));
      return quiet;
    }
    return { status: 200, json: { notified: true } };
  } catch (err) {
    console.error('Resend support notification error:', err instanceof Error ? err.message : err);
    return quiet;
  }
}

export { extractClientIp };
export type { HeaderGetter };
