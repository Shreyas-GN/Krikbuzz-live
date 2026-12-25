import { Clock, RefreshCw, WifiOff } from 'lucide-react';
import type { ConnectionStatus as ConnectionStatusType } from '../../types';
import { useNow } from '../../utils/useNow';

interface ConnectionStatusProps {
  status: ConnectionStatusType;
  /** Timestamp (ms) of the last live delivery; the idle counter ticks locally while stale. */
  staleSince?: number;
}

/** Shows whether the live socket is connected, reconnecting, or serving stale data. */
export function ConnectionStatus({ status, staleSince }: ConnectionStatusProps) {
  const now = useNow(status === 'stale');
  const idleSeconds = staleSince !== undefined ? Math.round((now - staleSince) / 1000) : undefined;
  if (status === 'live') {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide bg-[var(--kb-surface-hover)] text-[var(--kb-text)]"
        aria-label="Connection live"
      >
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--kb-red)] opacity-75 motion-reduce:hidden" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--kb-red)]" />
        </span>
        LIVE
      </span>
    );
  }

  if (status === 'stale') {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide bg-[var(--kb-gold)] text-black"
        role="status"
      >
        <Clock className="h-3 w-3" aria-hidden="true" />
        Paused{idleSeconds !== undefined ? ` · ${idleSeconds}s` : ''}
      </span>
    );
  }

  if (status === 'reconnecting') {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide bg-[var(--kb-gold)] text-black"
        role="status"
      >
        <RefreshCw className="h-3 w-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        Reconnecting
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide bg-[var(--kb-red)] text-white"
      role="status"
    >
      <WifiOff className="h-3 w-3" aria-hidden="true" />
      Offline
    </span>
  );
}
