import type { ChowieMessage } from '../types/chowkart';

export interface FailedChowieTurn {
  prompt: string;
  /** True when the user message was already persisted to DB and appended to local state. */
  userMessageSaved: boolean;
  threadId: string | null;
}

/**
 * One-shot guard for locally created threads:
 * - On the immediate effect run right after creating `threadId` locally, skip
 *   re-fetching from Supabase (messages are already in state) AND immediately
 *   clear the guard.
 * - On any subsequent switch away (e.g. "New chat" or another thread) and back,
 *   the guard is already cleared, so saved messages load from Supabase instead
 *   of showing a blank thread.
 */
export function consumeLocalThreadSkip(
  locallyCreatedThreadId: string | null,
  activeThreadId: string | null
): { skipFetch: boolean; nextLocalThreadId: string | null } {
  if (!activeThreadId) {
    return { skipFetch: true, nextLocalThreadId: null };
  }
  if (locallyCreatedThreadId && locallyCreatedThreadId === activeThreadId) {
    return { skipFetch: true, nextLocalThreadId: null };
  }
  return { skipFetch: false, nextLocalThreadId: null };
}

/**
 * Plan a Chowie chat send or retry so clicking Retry after an API failure
 * never inserts a duplicate user message or sends duplicate user turns.
 */
export function buildChowieSendPlan(opts: {
  content: string;
  messages: readonly ChowieMessage[];
  activeThreadId: string | null;
  failedTurn: FailedChowieTurn | null;
  isRetry: boolean;
}): {
  skipUserInsert: boolean;
  targetThreadId: string | null;
  historyForApi: Array<{ role: 'user' | 'assistant'; content: string }>;
  nextMessageCountAfterAssistant: number;
} {
  const { content, messages, activeThreadId, failedTurn, isRetry } = opts;
  const lastMsg = messages[messages.length - 1];
  const lastMatchesPrompt = Boolean(lastMsg && lastMsg.role === 'user' && lastMsg.content === content);
  const skipUserInsert = Boolean(
    isRetry && failedTurn && failedTurn.userMessageSaved && lastMatchesPrompt
  );

  const targetThreadId = skipUserInsert
    ? failedTurn?.threadId ?? activeThreadId
    : activeThreadId;

  const baseHistory = messages.map((m) => ({ role: m.role, content: m.content }));
  const historyForApi = (
    skipUserInsert ? baseHistory : [...baseHistory, { role: 'user' as const, content }]
  ).slice(-14);

  const nextMessageCountAfterAssistant = skipUserInsert
    ? messages.length + 1
    : messages.length + 2;

  return {
    skipUserInsert,
    targetThreadId,
    historyForApi,
    nextMessageCountAfterAssistant,
  };
}
