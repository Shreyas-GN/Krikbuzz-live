/**
 * Subtle, zero-dependency Web Audio API broadcast cues.
 * Opt-in only; gracefully no-ops if AudioContext is unavailable.
 */

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.04, delay = 0) {
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export type BallCue = 'WICKET' | 'SIX' | 'FOUR' | 'RUN';

export function playBallCue(kind: BallCue) {
  if (kind === 'WICKET') {
    playTone(220, 0.22, 'triangle', 0.06, 0);
    playTone(165, 0.3, 'triangle', 0.05, 0.12);
    return;
  }
  if (kind === 'SIX') {
    playTone(523.25, 0.16, 'sine', 0.05, 0);
    playTone(659.25, 0.18, 'sine', 0.05, 0.08);
    playTone(783.99, 0.26, 'sine', 0.05, 0.16);
    return;
  }
  if (kind === 'FOUR') {
    playTone(440, 0.15, 'sine', 0.045, 0);
    playTone(587.33, 0.22, 'sine', 0.045, 0.09);
    return;
  }
  // Subtle bat-on-ball tap
  playTone(290, 0.06, 'sine', 0.02, 0);
}

export function playLockCue() {
  playTone(520, 0.1, 'sine', 0.035, 0);
  playTone(740, 0.14, 'sine', 0.035, 0.06);
}


/** Rising arpeggio for a correct over prediction. */
export function playWinCue() {
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => playTone(freq, 0.22, 'sine', 0.05, i * 0.07));
}
