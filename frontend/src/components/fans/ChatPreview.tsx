import type { ChatMessage } from '../../types';

interface ChatPreviewProps {
  messages: ChatMessage[];
  onOpen: () => void;
}

/** Last few fan messages, so chat stays visible from the Live tab without being a second competing feed. */
export function ChatPreview({ messages, onOpen }: ChatPreviewProps) {
  const recent = messages.slice(-3);
  return (
    <section aria-label="Fan chat preview" className="glass-panel p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="kb-eyebrow flex items-center gap-1.5 !text-[var(--kb-text)]">
          Chat
        </h2>
        <button
          type="button"
          onClick={onOpen}
          className="text-xs font-semibold text-[var(--kb-green)] hover:underline focus-visible:outline-2 focus-visible:outline-[var(--kb-green)]"
        >
          Open chat
        </button>
      </div>
      {recent.length === 0 ? (
        <p className="text-xs text-[var(--kb-muted)]">No messages yet.</p>
      ) : (
        <ul className="space-y-2">
          {recent.map((m) => (
            <li key={m.id} className="text-xs leading-snug">
              <span className="font-semibold text-[var(--kb-text)]">{m.user_name}</span>{' '}
              <span className="text-[var(--kb-text-2)]">{m.text}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
