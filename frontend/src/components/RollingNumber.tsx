import { useEffect, useRef, useState } from 'react';

interface RollingNumberProps {
  /** Text such as "21/1" or "1.5". Digits roll vertically when they change; other characters are static. */
  value: string;
  className?: string;
}

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const TICK_MS = 900;

/** One digit that scrolls vertically to its new value. */
function RollingDigit({ digit }: { digit: number }) {
  return (
    <span className="roll-digit" aria-hidden="true">
      <span className="roll-strip" style={{ transform: `translateY(${-digit * 1.2}em)` }}>
        {DIGITS.map((d) => (
          <span key={d} className="roll-cell">
            {d}
          </span>
        ))}
      </span>
    </span>
  );
}

/** Odometer-style number; each digit animates independently when `value` changes. */
export function RollingNumber({ value, className = '' }: RollingNumberProps) {
  const chars = value.split('');
  const previous = useRef(value);
  const [tick, setTick] = useState(0);

  // A changed value flashes the numerals lime once; the initial render never flashes.
  useEffect(() => {
    if (previous.current === value) return;
    previous.current = value;
    setTick((n) => n + 1);
    const timer = setTimeout(() => setTick(0), TICK_MS);
    return () => clearTimeout(timer);
  }, [value]);

  return (
    <span className={`inline-flex items-center leading-[1.2] ${className}`}>
      <span className="sr-only">{value}</span>
      <span className={`inline-flex ${tick > 0 ? 'kb-tick' : ''}`} aria-hidden="true">
        {chars.map((ch, i) =>
          /\d/.test(ch) ? (
            // Keyed from the right so a new leading digit (9 → 10) does not remount the others.
            <RollingDigit key={chars.length - i} digit={Number(ch)} />
          ) : (
            <span key={chars.length - i}>{ch}</span>
          )
        )}
      </span>
    </span>
  );
}
