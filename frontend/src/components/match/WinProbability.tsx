import type { MatchInfo, Scorecard } from '../../types';
import { teamBrand } from '../../utils/teams';
import { winProbability } from '../../../../shared/winProbability';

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

  const colorA = teamBrand(match.team_a).color;
  const colorB = teamBrand(match.team_b).color;

  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className="kb-eyebrow">Win probability</p>
        <span className="text-[10px] text-[var(--kb-muted)]">model estimate</span>
      </div>
      <div className="mt-1.5 flex items-end justify-between gap-3">
        <span className="flex items-baseline gap-1.5">
          <span className="font-score text-[28px]" style={{ color: colorA }}>{teamA}%</span>
          <span className="text-xs font-semibold text-[var(--kb-text-2)]">{match.team_a}</span>
        </span>
        <span className="flex items-baseline gap-1.5">
          <span className="text-xs font-semibold text-[var(--kb-text-2)]">{match.team_b}</span>
          <span className="font-score text-[28px]" style={{ color: colorB }}>{teamB}%</span>
        </span>
      </div>
      <div
        role="img"
        aria-label={`Win probability: ${match.team_a} ${teamA} percent, ${match.team_b} ${teamB} percent`}
        className="mt-1.5 flex h-1.5 gap-0.5 overflow-hidden rounded-full"
      >
        <div className="h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${teamA}%`, background: colorA }} />
        <div className="h-full rounded-full transition-[width] duration-700 ease-out" style={{ width: `${teamB}%`, background: colorB }} />
      </div>
    </div>
  );
}
