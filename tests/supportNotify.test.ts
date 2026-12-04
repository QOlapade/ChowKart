import assert from 'node:assert/strict';
import test from 'node:test';
import {
  handleSupportNotify,
  parseSupportNotifyBody,
  resetSupportNotifyRateLimit,
  SUPPORT_NOTIFY_MAX_PER_WINDOW,
} from '../server/supportNotify.js';

const validBody = {
  name: 'Ada Okafor',
  email: 'ada@example.com',
  topic: 'other',
  message: 'I need help with my grocery list please.',
};

function env(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'test',
    RESEND_API_KEY: 're_test_key',
    SUPPORT_FROM_EMAIL: 'ChowKart <onboarding@resend.dev>',
    ...overrides,
  };
}

test('parseSupportNotifyBody accepts a valid payload and rejects short or invalid fields', () => {
  assert.deepEqual(parseSupportNotifyBody(validBody), { ok: true, value: validBody });
  assert.equal(parseSupportNotifyBody({ ...validBody, email: 'nope' }).ok, false);
  assert.equal(parseSupportNotifyBody({ ...validBody, message: 'too short' }).ok, false);
  assert.equal(parseSupportNotifyBody({ ...validBody, topic: 'billing' }).ok, false);
  assert.equal(parseSupportNotifyBody({ ...validBody, name: '' }).ok, false);
});

test('handleSupportNotify returns notified false when RESEND_API_KEY is missing', async () => {
  resetSupportNotifyRateLimit();
  let called = 0;
  const res = await handleSupportNotify(
    { ip: '203.0.113.1', body: validBody },
    {
      env: env({ RESEND_API_KEY: '' }),
      getRecipient: async () => 'help@example.com',
      fetchImpl: async () => {
        called += 1;
        return new Response('{}', { status: 200 });
      },
    }
  );
  assert.equal(res.status, 200);
  assert.deepEqual(res.json, { notified: false });
  assert.equal(called, 0);
});

test('handleSupportNotify returns notified false when no support email is saved', async () => {
  resetSupportNotifyRateLimit();
  let called = 0;
  const res = await handleSupportNotify(
    { ip: '203.0.113.2', body: validBody },
    {
      env: env(),
      getRecipient: async () => null,
      fetchImpl: async () => {
        called += 1;
        return new Response('{}', { status: 200 });
      },
    }
  );
  assert.equal(res.status, 200);
  assert.deepEqual(res.json, { notified: false });
  assert.equal(called, 0);
});

test('handleSupportNotify returns 400 for an invalid payload and does not send', async () => {
  resetSupportNotifyRateLimit();
  let called = 0;
  const res = await handleSupportNotify(
    { ip: '203.0.113.3', body: { ...validBody, email: 'bad' } },
    {
      env: env(),
      getRecipient: async () => 'help@example.com',
      fetchImpl: async () => {
        called += 1;
        return new Response('{}', { status: 200 });
      },
    }
  );
  assert.equal(res.status, 400);
  assert.equal(res.json.notified, false);
  assert.equal(res.json.error, 'INVALID_PAYLOAD');
  assert.equal(called, 0);
});

test('handleSupportNotify emails the inbox with Reply-To set to the shopper', async () => {
  resetSupportNotifyRateLimit();
  const sent: Array<{ url: string; init: RequestInit }> = [];
  const res = await handleSupportNotify(
    { ip: '203.0.113.4', body: validBody },
    {
      env: env(),
      getRecipient: async () => 'help@example.com',
      fetchImpl: async (url, init) => {
        sent.push({ url: String(url), init: init || {} });
        return new Response(JSON.stringify({ id: 're_1' }), { status: 200 });
      },
    }
  );
  assert.equal(res.status, 200);
  assert.deepEqual(res.json, { notified: true });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url, 'https://api.resend.com/emails');
  const headers = new Headers(sent[0].init.headers);
  assert.equal(headers.get('Authorization'), 'Bearer re_test_key');
  const payload = JSON.parse(String(sent[0].init.body));
  assert.equal(payload.to[0], 'help@example.com');
  assert.equal(payload.from, 'ChowKart <onboarding@resend.dev>');
  assert.equal(payload.reply_to, 'ada@example.com');
  assert.match(payload.subject, /Ada Okafor/);
  assert.match(payload.text, /I need help with my grocery list please/);
  assert.equal(payload.text.includes('re_test_key'), false);
});

test('handleSupportNotify stays quiet after the per-IP window is used up', async () => {
  resetSupportNotifyRateLimit();
  let called = 0;
  const deps = {
    env: env(),
    now: () => 1_000,
    getRecipient: async () => 'help@example.com',
    fetchImpl: async () => {
      called += 1;
      return new Response('{}', { status: 200 });
    },
  };
  for (let i = 0; i < SUPPORT_NOTIFY_MAX_PER_WINDOW; i++) {
    const res = await handleSupportNotify({ ip: '203.0.113.9', body: validBody }, deps);
    assert.equal(res.json.notified, true);
  }
  const blocked = await handleSupportNotify({ ip: '203.0.113.9', body: validBody }, deps);
  assert.equal(blocked.status, 200);
  assert.deepEqual(blocked.json, { notified: false });
  assert.equal(called, SUPPORT_NOTIFY_MAX_PER_WINDOW);
});
