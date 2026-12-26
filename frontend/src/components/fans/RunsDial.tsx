import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Bucket, MatchFormat } from '../../types';
import { bucketLabel, dialZones, runsToBucket, zoneMidpoint } from '../../utils/formats';

interface RunsDialProps {
  format?: MatchFormat;
  /** The range currently picked (or locked in), or null before the fan has chosen. */
  bucket: Bucket | null;
  onChange: (bucket: Bucket) => void;
  disabled?: boolean;
  /** Run totals of the most recent overs, drawn as small marks for context. */
  recentRuns?: number[];
}

/**
 * Drag-to-guess control that sits above the three range buttons. It is a native range input (keyboard,
 * screen-reader and touch behaviour come for free) painted as three zones; the range buttons stay as the
 * precise, tappable alternative and the two always agree.
 */
export function RunsDial({ format = 'T20', bucket, onChange, disabled = false, recentRuns = [] }: RunsDialProps) {
  const { max, zones } = useMemo(() => dialZones(format), [format]);
  const [runs, setRuns] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const lastBucket = useRef<Bucket | null>(bucket);

  // A range button (or a locked pick) moves the thumb to the middle of that range.
  useEffect(() => {
    lastBucket.current = bucket;
    if (!bucket) return;
    setRuns((current) => {
      if (current !== null && runsToBucket(current, format) === bucket) return current;
      const zone = zones.find((z) => z.bucket === bucket);
      return zone ? zoneMidpoint(zone) : current;
    });
  }, [bucket, format, zones]);

  function handleInput(value: number) {
    setRuns(value);
    const next = runsToBucket(value, format);
    if (next !== lastBucket.current) {
      lastBucket.current = next;
      // A short tick each time the thumb crosses into another range (ignored where vibration is unsupported).
      navigator.vibrate?.(8);
      onChange(next);
    }
  }

  const shown = runs ?? Math.round(max / 2);
  const percent = (shown / max) * 100;
  const active = runs === null ? null : runsToBucket(runs, format);
  const valueText = active ? `${runs}${runs === max ? ' or more' : ''} runs, range ${bucketLabel(active)}` : 'No range chosen';

  return (
    <div className="kb-dial" data-idle={runs === null || undefined} data-dragging={dragging || undefined} data-disabled={disabled || undefined}>
      <div className="kb-dial-stage" style={{ '--p': percent } as CSSProperties}>
        <div className="kb-dial-bubble" aria-hidden="true">
          {active ? (
            <>
              <span className="font-score text-[26px] leading-none">
                {runs}
                {runs === max ? '+' : ''}
              </span>
              <span className="kb-dial-bubble-sub">{bucketLabel(active)} range</span>
            </>
          ) : (
            <span className="kb-dial-bubble-sub">Drag to guess</span>
          )}
        </div>

        <div className="kb-dial-track" aria-hidden="true">
          {zones.map((zone) => (
            <span
              key={zone.bucket}
              className="kb-dial-zone"
              data-active={zone.bucket === active || undefined}
              style={{ flexGrow: zone.to - zone.from + 1 }}
            />
          ))}
          {recentRuns.map((r, i) => (
            <span key={i} className="kb-dial-mark" style={{ left: `${(Math.min(r, max) / max) * 100}%` }} />
          ))}
        </div>

        <input
          type="range"
          min={0}
          max={max}
          step={1}
          value={shown}
          disabled={disabled}
          aria-label="Runs in the over"
          aria-valuetext={valueText}
          onChange={(e) => handleInput(Number(e.target.value))}
          onPointerDown={() => setDragging(true)}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
          onBlur={() => setDragging(false)}
          className="kb-dial-input"
        />
      </div>

      <div className="kb-dial-scale" aria-hidden="true">
        {zones.map((zone) => (
          <span key={zone.bucket} data-active={zone.bucket === active || undefined} style={{ flexGrow: zone.to - zone.from + 1 }}>
            {bucketLabel(zone.bucket)}
          </span>
        ))}
      </div>
      {recentRuns.length > 0 && (
        <p className="kb-dial-legend">
          <i aria-hidden="true" /> Last {recentRuns.length} {recentRuns.length === 1 ? 'over' : 'overs'}
        </p>
      )}
    </div>
  );
}
