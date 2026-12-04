import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChowieMarkdown, sanitizeMarkdownHref } from '../src/components/ChowieMarkdown.tsx';

const SOURCE = fs.readFileSync(path.resolve('src/pages/ChowiePage.tsx'), 'utf8');

function render(content: string): string {
  return renderToStaticMarkup(createElement(ChowieMarkdown, { content }));
}

test('sanitizes javascript and other unsafe hrefs', () => {
  assert.equal(sanitizeMarkdownHref('javascript:alert(1)'), undefined);
  assert.equal(sanitizeMarkdownHref('data:text/html,hi'), undefined);
  assert.equal(sanitizeMarkdownHref('https://example.com/swap'), 'https://example.com/swap');
  assert.equal(sanitizeMarkdownHref('mailto:hello@example.com'), 'mailto:hello@example.com');
});

test('renders bold, headings, lists and line breaks without leftover markers', () => {
  const html = render(
    '# Bargain tips\n\n**Eggs** stay cheaper at the stall.\n\n1. Substitutes work well\n2. Ask for a small extra\n\n- Bargain in the morning\n- Buy a full crate'
  );
  assert.match(html, /<h1[^>]*>Bargain tips<\/h1>/);
  assert.match(html, /<strong>Eggs<\/strong>/);
  assert.doesNotMatch(html, /\*\*/);
  assert.doesNotMatch(html, /># /);
  assert.match(html, /<ol[^>]*>[\s\S]*Substitutes work well/);
  assert.match(html, /<ul[^>]*>[\s\S]*Bargain in the morning/);
  assert.doesNotMatch(html, /dangerouslySetInnerHTML/);
});

test('renders safe links in a new tab and drops unsafe ones', () => {
  const html = render('See [this stall](https://example.com/market) and [bad](javascript:alert(1)).');
  assert.match(html, /href="https:\/\/example.com\/market"/);
  assert.match(html, /target="_blank"/);
  assert.match(html, /rel="noopener noreferrer"/);
  assert.doesNotMatch(html, /javascript:/);
  assert.match(html, /bad/);
});

test('turns markdown images into safe links instead of injecting images', () => {
  const html = render('![chart](https://example.com/chart.png) ![xss](javascript:alert(1))');
  assert.doesNotMatch(html, /<img\b/);
  assert.match(html, /href="https:\/\/example.com\/chart.png"/);
  assert.doesNotMatch(html, /javascript:/);
});

test('does not render raw HTML from the model', () => {
  const html = render('Hello <script>alert(1)</script> **world** <img src=x onerror=alert(1)>');
  assert.doesNotMatch(html, /<script/);
  assert.doesNotMatch(html, /<img\b/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /<strong>world<\/strong>/);
});

test('renders incomplete markers in a partial stream without throwing', () => {
  const html = render('Try **Eggs and 1. Substitutes');
  assert.match(html, /Eggs/);
  assert.match(html, /Substitutes/);
});

test('ChowiePage renders assistant replies through ChowieMarkdown and keeps user text plain', () => {
  assert.match(SOURCE, /import \{ ChowieMarkdown \} from '\.\.\/components\/ChowieMarkdown'/);
  assert.match(SOURCE, /msg\.role === 'assistant' \? <ChowieMarkdown content=\{msg\.content\} \/> : msg\.content/);
  assert.doesNotMatch(SOURCE, /dangerouslySetInnerHTML/);
  assert.doesNotMatch(SOURCE, /rehype-raw/);
});
