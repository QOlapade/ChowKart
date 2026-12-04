// Run: npm run test:chowietyping
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChowieComposer } from '../src/components/ChowieComposer.tsx';
import { ChowieMarkdown } from '../src/components/ChowieMarkdown.tsx';

const read = (p: string) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const MEMO = Symbol.for('react.memo');

const REPLY = `## Cheaper swaps for your list

**Chicken** is your biggest line. Try these:

1. Swap *frozen chicken* for **panla fish** and save about ₦1,500
2. Buy **eggs** by the crate: ₦200–₦250 each

| Item | Now | Swap |
| --- | --- | --- |
| Chicken | ₦5,200 | ₦3,700 |

- Bargain in the morning
- Ask for a small extra`;

function median(run: () => unknown, n = 9): number {
  run();
  const t: number[] = [];
  for (let i = 0; i < n; i++) {
    const s = performance.now();
    run();
    t.push(performance.now() - s);
  }
  return t.sort((a, b) => a - b)[Math.floor(n / 2)];
}

test('the markdown and the composer are memoised', () => {
  assert.equal((ChowieMarkdown as unknown as { $$typeof: symbol }).$$typeof, MEMO);
  assert.equal((ChowieComposer as unknown as { $$typeof: symbol }).$$typeof, MEMO);
});

test('typed text lives in the composer, not in ChowiePage', () => {
  const page = read('../src/pages/ChowiePage.tsx');
  assert.ok(!/const \[input, setInput\]/.test(page));
  assert.match(page, /<ChowieComposer /);
  assert.match(read('../src/components/ChowieComposer.tsx'), /const \[text, setText\] = useState\(''\)/);
});

test('a keystroke re-renders the composer, which is far cheaper than the 200-message history it used to re-render', () => {
  const msgs = Array.from({ length: 200 }, (_, i) => ({ id: i, assistant: i % 2 === 1 }));
  const history = () =>
    renderToStaticMarkup(
      createElement(
        'div',
        null,
        msgs.map((m) =>
          m.assistant
            ? createElement(ChowieMarkdown, { key: m.id, content: REPLY })
            : createElement('p', { key: m.id }, REPLY)
        )
      )
    );
  const composer = () => renderToStaticMarkup(createElement(ChowieComposer, { sending: false, initialText: '', onSend: () => undefined }));
  const historyMs = median(history);
  const composerMs = median(composer);
  console.log(`200 messages: history render ${historyMs.toFixed(1)} ms, composer render ${composerMs.toFixed(2)} ms`);
  assert.ok(composerMs * 20 < historyMs, `composer ${composerMs}ms vs history ${historyMs}ms`);
});
