import type { MatchInfo, Scorecard } from '../types';
import { winProbability } from '../../../worker/src/winProbability';

interface WinProbabilityProps {
  match: MatchInfo;
  scorecard: Scorecard;
  maxOvers: number;
}

/** Two-sided bar of each team's model-estimated chance of winning, updated every ball. */
export function WinProbability({ match, scorecard, maxOvers }: WinProbabilityProps) {
  const { teamA, teamB } = winProbability({
    innings: scorecard.innings,
    runs: scorecard.runs,
    wickets: scorecard.wickets,
    legalBalls: scorecard.legalBalls,
    target: match.target,
    maxOvers,
  });

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--kb-muted)]">Win probability</p>
        <span className="text-[10px] text-[var(--kb-muted)]">model estimate</span>
      </div>
      <div className="mt-1 flex items-center justify-between font-display tabular-score text-sm font-bold text-[var(--kb-text)]">
        <span>
          {match.team_a} {teamA}%
        </span>
        <span>
          {teamB}% {match.team_b}
        </span>
      </div>
      <div
        role="img"
        aria-label={`Win probability: ${match.team_a} ${teamA} percent, ${match.team_b} ${teamB} percent`}
        className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-[var(--kb-border)]"
      >
        <div className="h-full bg-[var(--kb-green)] transition-[width] duration-700 ease-out" style={{ width: `${teamA}%` }} />
        <div className="h-full bg-[var(--kb-amber)] transition-[width] duration-700 ease-out" style={{ width: `${teamB}%` }} />
      </div>
    </div>
  );
}
