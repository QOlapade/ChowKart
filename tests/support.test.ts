import assert from 'node:assert/strict';
import test from 'node:test';
import { contactHref, isValidEmail, normalizeWhatsapp } from '../src/lib/support';

test('normalizeWhatsapp accepts international numbers and strips formatting', () => {
  assert.equal(normalizeWhatsapp('+234 801 234 5678'), '2348012345678');
  assert.equal(normalizeWhatsapp('2348012345678'), '2348012345678');
});

test('normalizeWhatsapp rejects local or malformed numbers', () => {
  assert.equal(normalizeWhatsapp('08012345678'), null);
  assert.equal(normalizeWhatsapp('12345'), null);
  assert.equal(normalizeWhatsapp('+234abc'), null);
});

test('isValidEmail', () => {
  assert.equal(isValidEmail('help@chowkart.ng'), true);
  assert.equal(isValidEmail('help@'), false);
  assert.equal(isValidEmail('a b@c.d'), false);
});

test('contactHref builds links and hides empty values', () => {
  assert.equal(contactHref({ channel: 'email', value: 'help@x.com' }), 'mailto:help@x.com');
  assert.equal(contactHref({ channel: 'whatsapp', value: '2348012345678' }), 'https://wa.me/2348012345678');
  assert.equal(contactHref({ channel: 'email', value: '' }), null);
});

import { validateSupportRequest, whatsappHref } from '../src/lib/support';

test('whatsappHref prefills a message and hides invalid numbers', () => {
  assert.equal(
    whatsappHref('2348012345678', 'Hello from ChowKart'),
    'https://wa.me/2348012345678?text=Hello%20from%20ChowKart'
  );
  assert.equal(whatsappHref('+234 801 234 5678'), 'https://wa.me/2348012345678');
  assert.equal(whatsappHref('08012345678', 'hi'), null);
});

test('validateSupportRequest checks name, email and length', () => {
  assert.equal(validateSupportRequest({ name: 'Ada', email: 'a@x.com', message: 'Please help me with my list' }), null);
  assert.match(validateSupportRequest({ name: '', email: 'a@x.com', message: 'Please help me with my list' }) || '', /name/i);
  assert.match(validateSupportRequest({ name: 'Ada', email: 'nope', message: 'Please help me with my list' }) || '', /email/i);
  assert.match(validateSupportRequest({ name: 'Ada', email: 'a@x.com', message: 'short' }) || '', /at least/);
});
