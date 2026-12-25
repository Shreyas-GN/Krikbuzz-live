import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send, ShieldAlert } from 'lucide-react';
import type { ChatMessage, User } from '../../types';
import { formatTimeShort } from '../../utils/matchStats';

interface LiveChatProps {
  messages: ChatMessage[];
  user: User | null;
  onSend: (text: string) => Promise<void>;
  onRequireAuth: () => void;
}

/** Full chat panel. Guests are prompted to sign in before they can post. */
export function LiveChat({ messages, user, onSend, onRequireAuth }: LiveChatProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distanceFromBottom < 80;
  }

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !isNearBottomRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onRequireAuth();
      return;
    }
    const trimmed = draft.trim();
    if (!trimmed || sending) return;

    setError(null);
    setSending(true);
    try {
      await onSend(trimmed);
      setDraft('');
      isNearBottomRef.current = true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message could not be sent');
    } finally {
      setSending(false);
    }
  }

  return (
    <section aria-label="Live Match Chat" className="flex flex-col">
      <div className="kb-section-head mb-3">
        <h2 className="kb-display text-3xl">Fan wire</h2>
        <span className="kb-eyebrow">5 msg / 10s</span>
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="glass-panel kb-scroll h-[calc(100vh-400px)] min-h-[300px] max-h-[560px] overflow-y-auto"
      >
        {messages.length === 0 ? (
          <p className="py-12 text-sm text-[var(--kb-muted)]">Quiet so far. Say something about the match.</p>
        ) : (
          messages.map((m) => {
            const isMe = user?.id === m.user_id;
            const timeStr = formatTimeShort(m.created_at);
            return (
              <div
                key={m.id}
                className={`animate-chat-in grid grid-cols-[64px_1fr] gap-3 border-b border-[var(--kb-border-soft)] px-4 py-3 ${
                  isMe ? 'bg-[var(--kb-surface-hover)]' : ''
                }`}
              >
                <span className="kb-eyebrow pt-0.5">{timeStr}</span>
                <div className="min-w-0">
                  <p className="text-sm font-bold">
                    {m.user_name}
                    {isMe && <span className="kb-sticker ml-2">You</span>}
                  </p>
                  <p className="mt-0.5 break-words text-[15px] leading-snug text-[var(--kb-text-2)]">{m.text}</p>
                </div>
              </div>
            );
          })
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-center gap-2 rounded-2xl bg-[var(--kb-red)]/12 text-[var(--kb-red)] px-3.5 py-2 text-sm font-medium text-[var(--kb-red)]"
        >
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-4 flex items-stretch gap-3">
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={user ? 'Write a message…' : 'Sign in to join the wire'}
          aria-label="Chat message"
          className="kb-field min-w-0 flex-1"
        />
        <button
          type="submit"
          disabled={sending || (!draft.trim() && Boolean(user))}
          aria-label="Send chat message"
          className="kb-btn kb-btn-primary kb-btn-flat"
        >
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Send</span>
        </button>
      </form>
    </section>
  );
}
