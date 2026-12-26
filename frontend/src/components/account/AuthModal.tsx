import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, Check, Eye, EyeOff, Loader2 } from 'lucide-react';
import { api } from '../../api';
import type { User } from '../../types';
import { BrandMark } from '../layout/BrandMark';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (token: string, user: User) => void;
}

type Mode = 'login' | 'signup';

const MIN_PASSWORD_LENGTH = 4;
/** Autofocus raises the on-screen keyboard and hides the form on touch devices, so only focus with a mouse. */
const canAutoFocus = typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Advisory password tips for signup. Only the minimum length is enforced; the API decides the rest. */
const PASSWORD_TIPS: Array<{ label: string; met: (pw: string) => boolean }> = [
  { label: '8+ characters', met: (pw) => pw.length >= 8 },
  { label: 'Upper & lower case', met: (pw) => /[a-z]/.test(pw) && /[A-Z]/.test(pw) },
  { label: 'A number', met: (pw) => /\d/.test(pw) },
];

const PREDICTION_OPTIONS = ['0–5', '6–10', '11–15', '16+'];
const PREVIEW_BOARD = [
  { rank: 1, name: 'Meera', pts: 240 },
  { rank: 2, name: 'Kabir', pts: 212 },
  { rank: 3, name: 'Aarav', pts: 198 },
];

/**
 * Full-screen auth page (sign up / log in). Form on the left, a preview of what
 * an account unlocks on the right (desktop only). Calls `onSuccess` once the API
 * has returned a token. Closing it returns to the match.
 */
export function AuthModal({ open, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<Mode>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailTouched, setEmailTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Escape closes the page and the document behind it stops scrolling; both only exist while open.
  useEffect(() => {
    if (!open) {
      setPassword('');
      setShowPassword(false);
      setError(null);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  const isSignup = mode === 'signup';
  const emailInvalid = emailTouched && email.length > 0 && !EMAIL_PATTERN.test(email);

  function switchMode(next: Mode) {
    if (next === mode) return;
    setError(null);
    setMode(next);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = isSignup ? await api.signup(email, password, name) : await api.login(email, password);
      onSuccess(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-title"
      className="animate-sheet-in fixed inset-0 z-50 grid overflow-y-auto overscroll-contain bg-[var(--kb-bg)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]"
    >
      {/* ── Form side ─────────────────────────────────────────── */}
      <div className="flex min-h-dvh min-w-0 flex-col px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] sm:px-10 lg:px-14">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2" aria-hidden="true">
            <BrandMark size={24} />
            <span className="kb-wordmark">Krikbuzz</span>
            <span className="kb-sticker">Live</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center gap-2 rounded-full px-3.5 text-[13px] font-semibold text-[var(--kb-text-2)] transition-colors hover:bg-[var(--kb-surface-hover)] hover:text-[var(--kb-text)] focus-visible:outline-2 focus-visible:outline-[var(--kb-gold)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back<span className="hidden sm:inline">&nbsp;to match</span>
          </button>
        </header>

        <main className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-6 sm:py-10">
          <h1 id="auth-title" className="font-score text-[clamp(38px,12vw,56px)] uppercase leading-[0.95] text-[var(--kb-text)] sm:text-[64px]">
            {isSignup ? 'Create your account' : 'Welcome back'}
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-[var(--kb-text-2)]">
            {isSignup
              ? 'Free, takes 20 seconds. Predict overs, chat live and rank against other fans.'
              : 'Log in to pick up your predictions, points and rank.'}
          </p>

          {error && (
            <div
              role="alert"
              className="animate-banner-in mt-6 flex items-start gap-2.5 rounded-xl border border-[var(--kb-red)]/40 bg-[var(--kb-red)]/10 px-3.5 py-3 text-sm font-medium text-[var(--kb-red)]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form key={mode} onSubmit={handleSubmit} className="mt-6 space-y-4 sm:mt-7">
            {isSignup && (
              <div>
                <label htmlFor="auth-name" className="mb-1.5 block text-[13px] font-semibold text-[var(--kb-text)]">
                  Display name
                </label>
                <input
                  id="auth-name"
                  autoComplete="nickname"
                  autoFocus={canAutoFocus}
                  enterKeyHint="next"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Shown on the leaderboard"
                  className="kb-field !h-12"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="mb-1.5 block text-[13px] font-semibold text-[var(--kb-text)]">
                Email
              </label>
              <input
                id="auth-email"
                autoComplete="email"
                autoFocus={!isSignup && canAutoFocus}
                enterKeyHint="next"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setEmailTouched(true)}
                aria-invalid={emailInvalid}
                aria-describedby={emailInvalid ? 'auth-email-error' : undefined}
                placeholder="you@example.com"
                className={`kb-field !h-12 ${emailInvalid ? '!shadow-[inset_0_0_0_2px_var(--kb-red)]' : ''}`}
              />
              {emailInvalid && (
                <p id="auth-email-error" className="mt-1.5 text-xs font-medium text-[var(--kb-red)]">
                  Enter a valid email address.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="auth-password" className="mb-1.5 block text-[13px] font-semibold text-[var(--kb-text)]">
                Password
              </label>
              <div className="relative">
                <input
                  id="auth-password"
                  autoComplete={isSignup ? 'new-password' : 'current-password'}
                  enterKeyHint="go"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isSignup ? 'Create a password' : 'Your password'}
                  className="kb-field !h-12 !pr-12"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--kb-muted)] transition-colors hover:text-[var(--kb-text)] focus-visible:outline-2 focus-visible:outline-[var(--kb-gold)]"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>

              {isSignup && (
                <ul className="mt-3 grid grid-cols-1 gap-1.5 min-[400px]:grid-cols-2" aria-label="Password tips">
                  {PASSWORD_TIPS.map(({ label, met }) => {
                    const ok = met(password);
                    return (
                      <li
                        key={label}
                        className={`flex items-center gap-1.5 text-xs font-medium transition-colors ${
                          ok ? 'text-[var(--kb-text)]' : 'text-[var(--kb-muted)]'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`inline-flex h-4 w-4 items-center justify-center rounded-full transition-colors ${
                            ok ? 'bg-[var(--kb-gold)] text-black' : 'bg-[var(--kb-surface-hover)]'
                          }`}
                        >
                          {ok && <Check className="h-3 w-3" strokeWidth={3} />}
                        </span>
                        {label}
                        <span className="sr-only">{ok ? ' (done)' : ''}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <button
              type="submit"
              disabled={loading}
              className="kb-btn kb-btn-primary kb-btn-flat !mt-6 h-12 w-full gap-2 transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-[var(--kb-text)] disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {isSignup ? 'Creating account…' : 'Signing in…'}
                </>
              ) : (
                <>
                  {isSignup ? 'Create account' : 'Log in'}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-[var(--kb-text-2)]">
            {isSignup ? 'Already have an account?' : 'New to Krikbuzz?'}{' '}
            <button
              type="button"
              onClick={() => switchMode(isSignup ? 'login' : 'signup')}
              className="font-bold text-[var(--kb-text)] underline decoration-[var(--kb-gold)] decoration-2 underline-offset-4 focus-visible:outline-2 focus-visible:outline-[var(--kb-gold)]"
            >
              {isSignup ? 'Log in' : 'Create an account'}
            </button>
          </p>
          <p className="mt-2 text-center text-[13px] text-[var(--kb-muted)]">
            Just watching?{' '}
            <button type="button" onClick={onClose} className="font-semibold underline underline-offset-4 hover:text-[var(--kb-text)]">
              Continue without an account
            </button>
          </p>
        </main>
      </div>

      {/* ── Preview side (desktop): what an account unlocks ───── */}
      <aside
        aria-hidden="true"
        className="relative hidden overflow-hidden border-l border-[var(--kb-border-soft)] bg-[var(--kb-surface)] p-12 text-[var(--kb-text)] lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:justify-between"
      >
        <p className="relative font-score text-[64px] uppercase leading-[0.9] xl:text-[88px]">
          Call every over.
          <br />
          <span className="text-[var(--kb-gold)]">Climb the ranks.</span>
        </p>

        <div className="relative mx-auto w-full max-w-[460px] space-y-3">
          <div className="rounded-2xl bg-[var(--kb-surface-2)] p-5">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.09em] text-[var(--kb-muted)]">
              <span className="flex items-center gap-2">
                <span className="kb-live-dot h-1.5 w-1.5 rounded-full bg-[var(--kb-red)]" />
                Live · IND v AUS
              </span>
              <span>18.2 ov</span>
            </div>
            <p className="font-score mt-2 text-[72px] leading-none">
              187<span className="text-[var(--kb-muted)]">/4</span>
            </p>
          </div>

          <div className="rounded-2xl bg-[var(--kb-surface-2)] p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold">How many runs in over 19?</p>
              <span className="kb-sticker">+10 pts</span>
            </div>
            <div className="mt-3 grid grid-cols-4 gap-2">
              {PREDICTION_OPTIONS.map((opt, i) => (
                <span
                  key={opt}
                  className={`rounded-xl py-2.5 text-center text-sm font-bold ${
                    i === 1 ? 'bg-[var(--kb-gold)] text-black' : 'bg-[var(--kb-surface-hover)] text-[var(--kb-text-2)]'
                  }`}
                >
                  {opt}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-[var(--kb-surface-2)] p-5 [@media(max-height:900px)]:hidden">
            <p className="text-[11px] font-bold uppercase tracking-[0.09em] text-[var(--kb-muted)]">Leaderboard</p>
            <ul className="mt-3 space-y-2.5">
              {PREVIEW_BOARD.map((row) => (
                <li key={row.rank} className="flex items-center gap-3 text-sm">
                  <span className="w-4 font-score text-lg text-[var(--kb-muted)]">{row.rank}</span>
                  <span className="flex-1 font-semibold">{row.name}</span>
                  <span className="tabular-score font-bold text-[var(--kb-text-2)]">{row.pts}</span>
                </li>
              ))}
              <li className="flex items-center gap-3 rounded-xl bg-[var(--kb-gold)]/15 px-2 py-2 text-sm ring-1 ring-[var(--kb-gold)]/40">
                <span className="w-4 font-score text-lg text-[var(--kb-gold)]">4</span>
                <span className="flex-1 font-semibold text-[var(--kb-gold)]">You could be here</span>
              </li>
            </ul>
          </div>
        </div>

        <p className="relative text-xs text-[var(--kb-muted)]">Preview with sample data. Predictions are for fun and bragging rights.</p>
      </aside>
    </div>
  );
}
