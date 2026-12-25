import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

interface PredictionSheetProps {
  open: boolean;
  onClose: () => void;
  /** The over currently open for predictions, for the dialog's accessible name. */
  over: number;
  /** Prediction panel shown inside the sheet. */
  children: ReactNode;
}

/** Bottom sheet that holds the prediction panel, opened from the fixed bar on every page. */
export function PredictionSheet({ open, onClose, over, children }: PredictionSheetProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    closeRef.current?.focus();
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

  return (
    <div className="fixed inset-0 z-50 sm:flex sm:items-center sm:justify-center" role="dialog" aria-modal="true" aria-label={`Predict over ${over}`}>
      <button
        type="button"
        aria-label="Close prediction"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 bg-black/55"
      />
      <div className="animate-modal-in absolute inset-x-0 bottom-0 mx-auto max-h-[85vh] max-w-[560px] overflow-y-auto rounded-t-[20px] bg-[var(--kb-bg)] px-3.5 pb-[max(2rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_0_0_1px_var(--kb-border-soft)] sm:relative sm:inset-auto sm:rounded-[20px] sm:pb-6">
        <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-[var(--kb-border)] sm:hidden" aria-hidden="true" />
        <div className="mb-2 flex justify-end">
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 place-items-center rounded-[10px] bg-[var(--kb-surface-2)] text-[var(--kb-text-2)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
