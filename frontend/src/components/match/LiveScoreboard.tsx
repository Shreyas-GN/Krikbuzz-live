import { useState } from 'react';
import { Bell, BellOff, Check, Share2, Volume2, VolumeX } from 'lucide-react';
import type {
  Ball,
  BatterCard,
  BowlerCard,
  ConnectionStatus as ConnectionStatusType,
  EventFlash,
  InningsSummary,
  MatchInfo,
  Scorecard,
} from '../../types';
import type { PartnershipSummary } from '../../utils/matchStats';
import { ConnectionStatus } from './ConnectionStatus';
import { TeamMark } from '../tournament/TeamMark';
import { CurrentOverTracker } from './CurrentOverTracker';
import { LastBallStrip } from './LastBallStrip';
import { MomentumSparkline } from './MomentumSparkline';
import { WinProbability } from './WinProbability';
import { formatLabel, maxBallsOf, oversOf, resultLine, stateOf, whenLabel, winnerOf } from '../../utils/matchMeta';
import { teamBrand } from '../../utils/teams';

interface LiveScoreboardProps {
  match: MatchInfo | null;
  scorecard: Scorecard | null;
  inningsSummary?: InningsSummary | null;
  activeBatters: BatterCard[];
  currentBowler: BowlerCard | null;
  partnership: PartnershipSummary | null;
  connection: ConnectionStatusType;
  staleSince?: number;
  lastBall: Ball | null;
  lastBallReceivedAt: number | null;
  lastBallIsLive: boolean;
  flash: EventFlash | null;
  wicketAlerts: boolean;
  onToggleWicketAlerts: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
}

/** "176/6 (19.4)" -> { main: "176/6", sub: "19.4" }. */
function splitScore(text: string | null | undefined): { main: string; sub: string } {
  const m = text?.match(/^(\S+)\s*\(([^)]+)\)$/);
  return m ? { main: m[1], sub: m[2] } : { main: text ?? '', sub: '' };
}

/** Hero scoreboard: score, overs, run rates, target and the batting side's momentum. */
export function LiveScoreboard({
  match,
  scorecard,
  inningsSummary,
  activeBatters,
  currentBowler,
  partnership,
  connection,
  staleSince,
  lastBall,
  lastBallReceivedAt,
  lastBallIsLive,
  flash,
  wicketAlerts,
  onToggleWicketAlerts,
  soundEnabled,
  onToggleSound,
}: LiveScoreboardProps) {
  const [copied, setCopied] = useState(false);

  const battingTeam = scorecard?.innings === 2 ? match?.team_b ?? 'AUS' : match?.team_a ?? 'IND';
  const bowlingTeam = scorecard?.innings === 2 ? match?.team_a ?? 'IND' : match?.team_b ?? 'AUS';
  const strikerName = scorecard?.currentBatter;

  const maxBalls = maxBallsOf(match);
  const legalBalls = scorecard?.legalBalls ?? 0;
  const ballsRemaining = Math.max(0, maxBalls - legalBalls);

  const isCompleted = match?.status === 'completed';
  const isUpcoming = match?.status === 'upcoming';
  const isBreak = match?.status === 'innings_break';

  const runsNeeded =
    !isCompleted && match?.target && scorecard?.innings === 2 ? Math.max(0, match.target - scorecard.runs) : null;
  const requiredRunRate =
    runsNeeded !== null && ballsRemaining > 0 ? (runsNeeded / (ballsRemaining / 6)).toFixed(2) : null;
  const chaseProgressPct =
    match?.target && scorecard?.innings === 2 && match.target > 0
      ? Math.min(100, Math.round((scorecard.runs / match.target) * 100))
      : null;

  async function handleCopyScore() {
    const scoreText = scorecard
      ? `${battingTeam} ${scorecard.runs}/${scorecard.wickets} (${scorecard.overs} ov) · CRR ${scorecard.runRate.toFixed(2)} — Krikbuzz Live`
      : 'Krikbuzz Live — Match Centre';
    try {
      await navigator.clipboard.writeText(scoreText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  const stale = connection === 'stale' || connection === 'offline';
  const iconBtn = 'kb-icon-btn !h-9 !w-9';

  return (
    <section aria-label="Live Match Stage">
      <div className="kb-lead" data-flash={flash?.kind} style={{ ['--team' as string]: teamBrand(battingTeam).color }}>
        {flash && (
          <div
            role="status"
            aria-live="assertive"
            className="animate-banner-in pointer-events-none absolute inset-x-0 top-12 z-20 flex justify-center px-3"
          >
            <div
              className={`flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold ${
                flash.kind === 'WICKET'
                  ? 'bg-[var(--kb-red)] text-white'
                  : flash.kind === 'SIX'
                    ? 'bg-[var(--kb-gold)] text-black'
                    : 'bg-[var(--kb-blue)] text-white'
              }`}
            >
              <span className="font-score text-xl">{flash.kind}</span>
              <span>{flash.detail}</span>
            </div>
          </div>
        )}

        <div className="kb-lead-body relative z-10">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-3">
              {isCompleted ? (
                <span className="kb-pill">Final</span>
              ) : isUpcoming ? (
                <span className="kb-pill">Upcoming</span>
              ) : (
                <ConnectionStatus status={connection} staleSince={staleSince} />
              )}
              <span className="kb-eyebrow truncate">
                {match ? [match.match_no ? `Match ${match.match_no}` : null, formatLabel(match), match.venue].filter(Boolean).join(' · ') : 'Match'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => void handleCopyScore()} aria-label="Share live score" className={iconBtn}>
                {copied ? <Check className="animate-lock-pop h-4 w-4" /> : <Share2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={onToggleSound}
                aria-pressed={soundEnabled}
                aria-label={soundEnabled ? 'Mute sound cues' : 'Enable sound cues'}
                className={`${iconBtn} ${soundEnabled ? '!bg-[var(--kb-cta-bg)] !text-[var(--kb-cta-ink)]' : ''}`}
              >
                {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={onToggleWicketAlerts}
                aria-pressed={wicketAlerts}
                aria-label={wicketAlerts ? 'Wicket alerts on' : 'Turn on wicket alerts'}
                className={`${iconBtn} ${wicketAlerts ? '!bg-[var(--kb-cta-bg)] !text-[var(--kb-cta-ink)]' : ''}`}
              >
                {wicketAlerts ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <h1 className="sr-only">
            {battingTeam} vs {bowlingTeam} live cricket score
          </h1>

          <div className={`mt-5 ${stale ? 'opacity-60' : ''}`}>
            {(['a', 'b'] as const).map((side) => {
              if (!match) return null;
              const code = side === 'a' ? match.team_a : match.team_b;
              const brand = teamBrand(code);
              const inn = scorecard?.innings ?? 1;
              const batsNow = !isCompleted && !isUpcoming && ((side === 'a' && inn === 1) || (side === 'b' && inn === 2));
              const liveText = scorecard ? `${scorecard.runs}/${scorecard.wickets}` : '0/0';
              let line = { main: '', sub: '' };
              if (isCompleted && match.score_a && match.score_b) line = splitScore(side === 'a' ? match.score_a : match.score_b);
              else if (batsNow) line = { main: liveText, sub: scorecard?.overs ?? '' };
              else if (!isUpcoming && side === 'a') line = { main: inningsSummary?.score ?? (match.target ? String(match.target - 1) : ''), sub: inningsSummary?.overs ?? '' };
              else if (!isUpcoming && side === 'b' && inn === 1) line = { main: '', sub: 'Yet to bat' };
              else if (isCompleted) line = { main: side === 'a' && match.target ? String(match.target - 1) : liveText, sub: '' };
              const winner = isCompleted ? winnerOf(match) : null;
              const dim = isCompleted ? winner !== null && winner !== side : !batsNow && !isUpcoming;
              return (
                <div key={side} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <TeamMark code={code} size="sm" />
                    <span className={`truncate text-[17px] sm:text-xl ${batsNow ? 'font-bold' : 'font-semibold'} ${dim ? 'text-[var(--kb-muted)]' : ''}`}>{brand.name}</span>
                    {batsNow && <span className="kb-pill hidden shrink-0 sm:inline-flex">Batting</span>}
                  </div>
                  <div className={`flex shrink-0 items-baseline gap-2 ${dim ? 'text-[var(--kb-muted)]' : ''}`}>
                    {batsNow && scorecard ? (
                      <span className="flex items-baseline">
                        <span key={scorecard.runs} className="font-score animate-score-settle text-[34px] sm:text-[56px]">{scorecard.runs}</span>
                        <span className="font-score text-[22px] opacity-70 sm:text-[34px]">/{scorecard.wickets}</span>
                      </span>
                    ) : (
                      <span className="font-score text-[34px] sm:text-[56px]">{line.main}</span>
                    )}
                    {line.sub && <span className="tabular-score min-w-[2.6rem] text-right text-[12px] sm:min-w-[3.2rem] sm:text-sm text-[var(--kb-muted)]">{line.sub}{/^\d/.test(line.sub) ? ' ov' : ''}</span>}
                  </div>
                </div>
              );
            })}
          </div>

          <p className="mt-3 text-[15px] font-semibold" aria-live="polite">
            {isCompleted
              ? resultLine(match!) || inningsSummary?.highlights?.[0] || 'Match complete'
              : isUpcoming
                ? `Starts ${match?.scheduled_at ? whenLabel(match.scheduled_at) : 'shortly'}`
                : isBreak
                  ? `Innings break · ${teamBrand(match?.team_b ?? '').name} need ${match?.target ?? '–'} to win`
                  : runsNeeded !== null
                    ? `${teamBrand(match?.team_b ?? '').name} need ${runsNeeded} from ${ballsRemaining} ${ballsRemaining === 1 ? 'ball' : 'balls'}`
                    : `${oversOf(match)}-over match · first innings`}
          </p>

          {chaseProgressPct !== null && !isCompleted && (
            <div
              className="kb-rule-track mt-3"
              role="progressbar"
              aria-label="Chase progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={chaseProgressPct}
            >
              <div className="kb-rule-fill" style={{ width: `${chaseProgressPct}%` }} />
            </div>
          )}

          {!isCompleted && !isUpcoming && (
            <dl className="mt-4 flex gap-x-8">
              {[
                { label: 'Run rate', value: scorecard ? scorecard.runRate.toFixed(2) : '0.00' },
                { label: 'Required', value: requiredRunRate ?? '—' },
                { label: 'Partnership', value: partnership ? `${partnership.runs} (${partnership.balls})` : '—' },
              ].map((x) => (
                <div key={x.label}>
                  <dd className="font-display text-base font-bold tabular-score">{x.value}</dd>
                  <dt className="kb-eyebrow mt-0.5">{x.label}</dt>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>


      <div className="mt-6 grid gap-4 xl:grid-cols-2">
        <div className="glass-panel space-y-4 p-4">
          {!isUpcoming && <LastBallStrip ball={lastBall} receivedAt={lastBallReceivedAt} animate={lastBallIsLive} />}
          <CurrentOverTracker
            overNum={scorecard?.thisOverNum ?? scorecard?.currentOver ?? 1}
            deliveries={scorecard?.thisOver ?? []}
          />
          {match && scorecard && !isCompleted && !isUpcoming && <WinProbability match={match} scorecard={scorecard} maxOvers={oversOf(match)} />}
          {scorecard?.momentumTrail && !isCompleted && !isUpcoming && (
            <MomentumSparkline trail={scorecard.momentumTrail} battingTeam={battingTeam} />
          )}
        </div>

        <div className="glass-panel px-4 py-2">
          <div className="flex items-center justify-between pt-2">
            <span className="kb-eyebrow">At the crease</span>
            <span className="kb-th grid grid-cols-4 gap-3 text-right">
              <span className="w-7">R</span>
              <span className="w-7">B</span>
              <span className="w-7">4s</span>
              <span className="w-10">SR</span>
            </span>
          </div>
          {activeBatters.map((batter) => {
            const isStriker = batter.name === strikerName;
            return (
              <div key={batter.name} className="flex items-center justify-between border-t border-[var(--kb-border-soft)] py-2.5">
                <span className="flex min-w-0 items-center gap-2 pr-2">
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${isStriker ? 'bg-[var(--kb-gold)]' : 'bg-transparent'}`}
                    aria-hidden="true"
                  />
                  <span className={`truncate text-sm ${isStriker ? 'font-bold' : 'font-medium text-[var(--kb-text-2)]'}`}>
                    {batter.name}
                    {isStriker && <span className="sr-only"> (on strike)</span>}
                  </span>
                </span>
                <span className="font-display tabular-score grid shrink-0 grid-cols-4 gap-3 text-right text-sm">
                  <span className="w-7 font-bold">{batter.runs}</span>
                  <span className="w-7 text-[var(--kb-text-2)]">{batter.balls}</span>
                  <span className="w-7 text-[var(--kb-muted)]">{batter.fours}</span>
                  <span className="w-10 text-[var(--kb-text-2)]">{batter.strikeRate.toFixed(0)}</span>
                </span>
              </div>
            );
          })}

          <div className="mt-2 flex items-center justify-between border-t border-[var(--kb-border-soft)] pt-3">
            <span className="kb-eyebrow">Bowling</span>
            <span className="kb-th grid grid-cols-4 gap-2 text-right">
              <span className="w-7">O</span>
              <span className="w-7">R</span>
              <span className="w-6">W</span>
              <span className="w-10">Eco</span>
            </span>
          </div>
          {currentBowler ? (
            <div className="flex items-center justify-between py-2.5">
              <span className="truncate pr-2 text-sm font-bold">{currentBowler.name}</span>
              <span className="font-display tabular-score grid shrink-0 grid-cols-4 gap-2 text-right text-sm">
                <span className="w-7 text-[var(--kb-text-2)]">{currentBowler.overs}</span>
                <span className="w-7 text-[var(--kb-text-2)]">{currentBowler.runs}</span>
                <span className="w-6 font-bold text-[var(--kb-red)]">{currentBowler.wickets}</span>
                <span className="w-10 text-[var(--kb-text-2)]">{currentBowler.economy.toFixed(1)}</span>
              </span>
            </div>
          ) : (
            <p className="py-2.5 text-sm text-[var(--kb-text-2)]">{scorecard?.currentBowler ?? 'Awaiting bowler'}</p>
          )}
        </div>
      </div>
    </section>
  );
}
