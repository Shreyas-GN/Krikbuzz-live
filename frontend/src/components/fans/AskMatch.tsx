import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowRight, Check, Copy, Maximize2, MessageSquareText, Mic, MicOff, Minimize2, SquarePen, X } from 'lucide-react';
import type { MatchInfo, Scorecard } from '../../types';
import { useScrollLock } from '../../utils/useScrollLock';

interface AskMatchProps {
  match?: MatchInfo | null;
  scorecard?: Scorecard | null;
  onAsk: (question: string) => Promise<string>;
}

interface ChatTurn {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  isError?: boolean;
}

let turnCounter = 0;
const nextId = () => ++turnCounter;

/**
 * "Umpire AI": floating match chatbot. Refer any question to the live feed.
 * Launcher opens a panel (card on desktop, full-screen on mobile). Styling follows
 * the app's own language: black/white, gold accent, condensed display type.
 */
export function AskMatch({ match, scorecard, onAsk }: AskMatchProps) {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [keyboardUp, setKeyboardUp] = useState(false);
  const dragStartY = useRef<number | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const launcherRef = useRef<HTMLButtonElement | null>(null);

  const teamA = match?.team_a ?? 'IND';
  const teamB = match?.team_b ?? 'AUS';
  const battingTeam = scorecard?.innings === 2 ? teamB : teamA;
  const suggestions =
    scorecard?.innings === 2 && match?.target
      ? [
          `How many runs does ${battingTeam} need?`,
          'Who is the top scorer?',
          'Who is the best bowler?',
          'What is the current run rate?',
        ]
      : [
          `What is ${battingTeam}'s run rate?`,
          'Who is the top scorer?',
          'Who is the best bowler?',
          'How is the partnership?',
        ];

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTo({ top: log.scrollHeight, behavior: 'smooth' });
  }, [turns.length, loading]);

  useScrollLock(open);

  // Phones: size the panel to the visual viewport so the
  // on-screen keyboard never covers the composer. Only a mouse user gets the input focused on open.
  useEffect(() => {
    if (!open) return;
    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) inputRef.current?.focus();
    const vv = window.visualViewport;
    const root = document.documentElement;
    const sync = () => {
      if (!vv) return;
      root.style.setProperty('--kb-vvh', `${vv.height}px`);
      root.style.setProperty('--kb-vvt', `${vv.offsetTop}px`);
      // The on-screen keyboard shrinks the visual viewport; the sheet then fills what is left above it.
      setKeyboardUp(window.innerHeight - vv.height > 120);
      logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
    };
    sync();
    vv?.addEventListener('resize', sync);
    vv?.addEventListener('scroll', sync);
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      vv?.removeEventListener('resize', sync);
      vv?.removeEventListener('scroll', sync);
      root.style.removeProperty('--kb-vvh');
      root.style.removeProperty('--kb-vvt');
    };
  }, [open]);

  // Grow the composer with its text (up to the CSS max-height) instead of scrolling a one-line box.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [draft, open]);

  function close() {
    setOpen(false);
    setExpanded(false);
    launcherRef.current?.focus();
  }

  // Swipe the handle down to dismiss, up to expand; a plain tap toggles the size.
  function handleGrabEnd(clientY: number) {
    const start = dragStartY.current;
    dragStartY.current = null;
    if (start === null) return;
    const dy = clientY - start;
    if (dy > 70) close();
    else if (dy < -50) setExpanded(true);
    else if (Math.abs(dy) < 8) setExpanded((v) => !v);
  }

  async function send(text: string) {
    const question = text.trim();
    if (!question || loading) return;
    setDraft('');
    setTurns((prev) => [...prev, { id: nextId(), role: 'user', text: question }]);
    setLoading(true);
    try {
      const answer = await onAsk(question);
      setTurns((prev) => [...prev, { id: nextId(), role: 'assistant', text: answer }]);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch match answer';
      setTurns((prev) => [
        ...prev,
        { id: nextId(), role: 'assistant', text: `Sorry, I couldn't answer that. ${message}`, isError: true },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void send(draft);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void send(draft);
    }
  }

  async function copyTurn(turn: ChatTurn) {
    try {
      await navigator.clipboard.writeText(turn.text);
      setCopiedId(turn.id);
      setTimeout(() => setCopiedId((id) => (id === turn.id ? null : id)), 1500);
    } catch {
      // Clipboard unavailable (insecure context / permission denied): nothing useful to show.
    }
  }

  function handleVoice() {
    const w = window as unknown as {
      SpeechRecognition?: new () => unknown;
      webkitSpeechRecognition?: new () => unknown;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setTurns((prev) => [
        ...prev,
        { id: nextId(), role: 'assistant', text: 'Voice input is not supported in this browser.', isError: true },
      ]);
      return;
    }
    const recognition = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onstart: () => void;
      onend: () => void;
      onerror: () => void;
      onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      start: () => void;
    };
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = () => {
      setListening(false);
      setTurns((prev) => [
        ...prev,
        { id: nextId(), role: 'assistant', text: 'Could not capture voice input.', isError: true },
      ]);
    };
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript;
      if (transcript) void send(transcript);
    };
    recognition.start();
  }

  return (
    <>
      <button
        ref={launcherRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Chat with Umpire AI"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`kb-umpire-launcher fixed bottom-[calc(62px+68px+env(safe-area-inset-bottom))] right-3 z-40 lg:bottom-[96px] lg:right-5 ${
          open ? 'pointer-events-none scale-75 opacity-0' : ''
        }`}
      >
        <span className="kb-umpire-mark" aria-hidden="true">
          <MessageSquareText className="h-[18px] w-[18px]" />
        </span>
        <span className="sr-only">Ask Umpire AI</span>
      </button>

      {open && (
        <div
          className="fixed inset-x-0 top-[var(--kb-vvt,0px)] z-50 flex h-[var(--kb-vvh,100dvh)] items-end justify-center overscroll-contain sm:pointer-events-none sm:inset-auto sm:bottom-5 sm:right-5 sm:top-auto sm:block sm:h-auto"
        >
          <button
            type="button"
            aria-label="Close chat"
            tabIndex={-1}
            onClick={close}
            className="animate-fade-in absolute inset-0 touch-none bg-black/50 sm:hidden"
          />
          <section
            role="dialog"
            aria-label="Umpire AI chat"
            data-expanded={expanded || undefined}
            data-keyboard={keyboardUp || undefined}
            className="kb-umpire-panel pointer-events-auto relative flex w-full flex-col overflow-hidden overscroll-contain rounded-t-[24px] sm:h-[min(640px,calc(100dvh-40px))] sm:w-[400px] sm:rounded-[22px]"
          >
            <div
              className="kb-umpire-grab sm:hidden"
              onPointerDown={(e) => {
                dragStartY.current = e.clientY;
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerUp={(e) => handleGrabEnd(e.clientY)}
              onPointerCancel={() => {
                dragStartY.current = null;
              }}
              aria-hidden="true"
            >
              <span />
            </div>
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--kb-border-soft)] px-4 pb-3 pt-1 sm:pb-3.5 sm:pt-3.5">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="kb-umpire-mark kb-umpire-mark-sm" aria-hidden="true">
                <MessageSquareText className="h-3.5 w-3.5" />
              </span>
              <h2 className="kb-umpire-title truncate">Umpire AI</h2>
              <span className="kb-sticker">AI</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setTurns([])}
                disabled={turns.length === 0 || loading}
                aria-label="New chat"
                title="New chat"
                className="kb-icon-btn disabled:opacity-35"
              >
                <SquarePen className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-label={expanded ? 'Make chat smaller' : 'Make chat taller'}
                aria-pressed={expanded}
                className="kb-icon-btn sm:hidden"
              >
                {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button type="button" onClick={close} aria-label="Close chat" title="Close" className="kb-icon-btn">
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          <div
            ref={logRef}
            role="log"
            aria-live="polite"
            className="kb-scroll min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-4 py-4"
          >
            {turns.length === 0 && (
              <div className="flex min-h-full flex-col justify-end pb-2">
                <p className="kb-eyebrow mb-3">AI assistant · {teamA} v {teamB}</p>
                <p className="kb-umpire-headline text-[var(--kb-text)]">
                  Ask me
                  <br />
                  anything.
                </p>
                <p className="mt-4 max-w-[300px] text-sm leading-relaxed text-[var(--kb-text-2)]">
                  I’m an AI that reads the live feed. Ask about the score, batters, bowlers or run rate.
                </p>
                <div className="mt-6">
                  {suggestions.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={loading}
                      onClick={() => void send(prompt)}
                      className="kb-umpire-chip"
                    >
                      {prompt}
                      <ArrowRight className="h-4 w-4 shrink-0 text-[var(--kb-gold)]" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {turns.map((turn) =>
              turn.role === 'user' ? (
                <div key={turn.id} className="animate-panel-enter flex justify-end">
                  <p className="max-w-[85%] break-words whitespace-pre-wrap rounded-2xl rounded-br-sm bg-[var(--kb-cta-bg)] px-4 py-2.5 text-sm font-medium text-[var(--kb-cta-ink)]">
                    {turn.text}
                  </p>
                </div>
              ) : (
                <div key={turn.id} className="animate-panel-enter">
                  <p className="kb-eyebrow mb-1.5">Umpire AI</p>
                  <div className="kb-umpire-answer">
                    <p
                      className={`break-words whitespace-pre-wrap text-sm leading-relaxed ${
                        turn.isError ? 'text-[var(--kb-red)]' : 'text-[var(--kb-text)]'
                      }`}
                    >
                      {turn.text}
                    </p>
                    {!turn.isError && (
                      <button
                        type="button"
                        onClick={() => void copyTurn(turn)}
                        aria-label="Copy answer"
                        className="mt-1.5 inline-flex h-7 items-center gap-1.5 rounded-lg px-1.5 text-[11px] font-medium text-[var(--kb-muted)] transition-colors hover:bg-[var(--kb-surface-hover)] hover:text-[var(--kb-text)]"
                      >
                        {copiedId === turn.id ? (
                          <>
                            <Check className="h-3.5 w-3.5" /> Copied
                          </>
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              )
            )}

            {loading && (
              <div role="status" aria-label="Umpire AI is thinking">
                <p className="kb-eyebrow mb-1.5">Umpire AI is thinking</p>
                <div className="kb-umpire-answer">
                  <span className="kb-typing" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1 sm:px-4 sm:pb-4">
            <form onSubmit={handleSubmit} className="kb-umpire-composer flex items-end gap-1.5 p-1.5">
              <button
                type="button"
                onClick={handleVoice}
                aria-label={listening ? 'Listening…' : 'Voice input'}
                title="Ask by voice"
                className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] transition-colors ${
                  listening
                    ? 'bg-[var(--kb-red)]/15 text-[var(--kb-red)]'
                    : 'text-[var(--kb-muted)] hover:bg-[var(--kb-surface-hover)] hover:text-[var(--kb-text)]'
                }`}
              >
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </button>
              <textarea
                ref={inputRef}
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleKeyDown}
                maxLength={500}
                placeholder="Message Umpire AI…"
                aria-label="Message Umpire AI"
                className="max-h-28 min-h-10 min-w-0 flex-1 resize-none bg-transparent px-1 py-2.5 text-base text-[var(--kb-text)] placeholder-[var(--kb-muted)] focus:outline-none sm:text-sm"
              />
              <button type="submit" disabled={loading || !draft.trim()} aria-label="Send question" className="kb-umpire-send">
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
            <p className="mt-2 text-center text-[10px] text-[var(--kb-muted)]">
              Umpire AI can make mistakes. The scorecard is the final word.
            </p>
          </div>
          </section>
        </div>
      )}
    </>
  );
}
