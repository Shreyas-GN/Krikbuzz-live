import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Target, X } from 'lucide-react';

interface PredictionDockProps {
  /** The over currently open for predictions. */
  over: number;
  /** True once the fan has locked a pick for that over; the bar then has nothing to ask. */
  locked: boolean;
  /** True while the full-width prediction strip is on screen, so the bar would only repeat it. */
  stripVisible: boolean;
  /** Prediction panel shown inside the sheet. */
  children: ReactNode;
}

/**
 * Mobile-only shortcut: a bar above the bottom nav that opens the prediction panel in a sheet,
 * so the main action is one tap away even after the strip has scrolled off screen.
 */
export function PredictionDock({ over, locked, stripVisible, children }: PredictionDockProps) {
  const [open, setOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  const showBar = !stripVisible && !locked && !open;

  return (
    <>
      {showBar && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="kb-predict-bar animate-panel-enter fixed bottom-[136px] left-1/2 z-30 flex min-h-[48px] w-[min(360px,calc(100%-24px))] -translate-x-1/2 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold lg:hidden"
          style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        >
          <Target className="h-4 w-4" aria-hidden="true" />
          Predict over {over}
        </button>
      )}

      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={`Predict over ${over}`}>
          <button
            type="button"
            aria-label="Close prediction"
            tabIndex={-1}
            onClick={() => setOpen(false)}
            className="absolute inset-0 bg-black/55"
          />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto rounded-t-[28px] bg-[var(--kb-bg)] px-3.5 pb-8 pt-3">
            <div className="mb-2 flex justify-end">
              <button
                ref={closeRef}
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="grid h-9 w-9 place-items-center rounded-full bg-[var(--kb-surface-2)] text-[var(--kb-text-2)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {children}
          </div>
        </div>
      )}
    </>
  );
}
