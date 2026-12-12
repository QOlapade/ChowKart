import React, { useEffect, useState } from 'react';
import { Send } from 'lucide-react';

interface ChowieComposerProps {
  sending: boolean;
  initialText: string;
  onSend: (text: string, clear: () => void) => void;
}

/** Owns the typed text, so a keystroke re-renders this box and not the whole chat history. */
export const ChowieComposer = React.memo(function ChowieComposer({ sending, initialText, onSend }: ChowieComposerProps) {
  const [text, setText] = useState('');

  useEffect(() => {
    if (initialText) setText(initialText);
  }, [initialText]);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSend(text, () => setText(''));
      }}
      className="p-3.5 sm:p-4 border-t border-[var(--ck-border)] bg-[var(--ck-surface)] flex items-center gap-2.5"
    >
      <input
        type="text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Ask Chowie..."
        aria-label="Ask Chowie, for example: what can I cook with ₦3,000?"
        className="flex-1 rounded-xl border border-[var(--ck-border)] bg-[var(--ck-bg)] px-4 py-2.5 text-sm min-h-[46px] focus:outline-none focus:border-[var(--ck-primary)]"
      />
      <button
        type="submit"
        disabled={sending || !text.trim()}
        aria-label="Send message to Chowie"
        className="ck-btn-lift px-5 py-2.5 rounded-xl bg-[var(--ck-primary)] text-[var(--ck-primary-fg)] font-semibold text-sm min-h-[46px] inline-flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap shrink-0"
      >
        <Send className="w-4 h-4" />
        <span className="hidden sm:inline">Send</span>
      </button>
    </form>
  );
});
