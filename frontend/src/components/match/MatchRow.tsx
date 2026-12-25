import { ChevronRight } from 'lucide-react';
import type { FixtureRow, MatchInfo } from '../../types';
import { formatLabel, resultLine, shortResult, stateOf, whenLabel, winnerOf, type MatchState } from '../../utils/matchMeta';
import { teamBrand } from '../../utils/teams';
import { TeamMark } from '../tournament/TeamMark';

export interface RowData {
  id: string;
  teamA: string;
  teamB: string;
  state: MatchState;
  scoreA: string;
  scoreB: string;
  winner: 'a' | 'b' | null;
  label: string;
  venue: string | null;
  when: string | null;
  result: string;
}

function liveScores(m: MatchInfo): { a: string; b: string } {
  const sc = m.scorecard;
  const cur = `${sc.runs}/${sc.wickets}`;
  const first = m.inningsSummary?.score ?? (m.target ? String(m.target - 1) : '');
  return sc.innings === 1 ? { a: cur, b: '' } : { a: first, b: cur };
}

export function rowFromMatch(m: MatchInfo): RowData {
  const state = stateOf(m);
  const live = state === 'live' || state === 'break' ? liveScores(m) : { a: '', b: '' };
  return {
    id: m.id,
    teamA: m.team_a,
    teamB: m.team_b,
    state,
    scoreA: state === 'final' ? m.score_a ?? '' : live.a,
    scoreB: state === 'final' ? m.score_b ?? '' : live.b,
    winner: state === 'final' ? winnerOf(m) : null,
    label: formatLabel(m),
    venue: m.venue ?? null,
    when: m.scheduled_at ?? null,
    result: state === 'final' ? resultLine(m) : '',
  };
}

export function rowFromFixture(f: FixtureRow): RowData {
  const state = stateOf(f);
  const asMatch = { team_a: f.team_a, team_b: f.team_b, result_text: f.result_text };
  return {
    id: f.id,
    teamA: f.team_a,
    teamB: f.team_b,
    state,
    scoreA: f.score_a ?? '',
    scoreB: f.score_b ?? '',
    winner: state === 'final' ? winnerOf(asMatch) : null,
    label: f.format,
    venue: f.venue,
    when: f.scheduled_at,
    result: state === 'final' ? resultLine(asMatch) : '',
  };
}

/** Score cell: "176/6" large, the overs quieter. */
function Score({ text, muted }: { text: string; muted: boolean }) {
  const m = text.match(/^(\S+)\s*\(([^)]+)\)$/);
  return (
    <span className={`flex items-baseline justify-end gap-1.5 ${muted ? 'text-[var(--kb-muted)]' : ''}`}>
      <span className={`font-score text-[24px] ${muted ? 'opacity-60' : ''}`}>{m ? m[1] : text}</span>
      {m && <span className="w-12 text-right text-[12px] text-[var(--kb-muted)]">{m[2]}</span>}
    </span>
  );
}

/** One fixture or result: status column, two team lines (winner bold, loser grey), a status pill. */
export function MatchRow({ row, onOpen }: { row: RowData; onOpen: () => void }) {
  const when = row.when ? whenLabel(row.when, false) : '';
  const clock = row.when ? new Date(row.when).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '';
  return (
    <div className="@container">
    <button
      type="button"
      onClick={onOpen}
      className="kb-index-row group grid-cols-[56px_minmax(0,1fr)_auto_16px] gap-x-3 px-1 py-3 @md:grid-cols-[72px_minmax(0,1fr)_minmax(0,200px)_16px] @md:px-2"
    >
      <span className="text-[12px] font-semibold leading-tight text-[var(--kb-muted)]">
        {row.state === 'live' || row.state === 'break' ? (
          <span className="flex items-center gap-1.5 text-[var(--kb-red)]">
            <span className="kb-live-dot h-1.5 w-1.5 rounded-full bg-[var(--kb-red)]" aria-hidden="true" />
            {row.state === 'break' ? 'BREAK' : 'LIVE'}
          </span>
        ) : row.state === 'final' ? (
          'Final'
        ) : (
          <>
            <span className="block">{when}</span>
            <span className="block font-medium">{clock}</span>
          </>
        )}
      </span>

      <span className="min-w-0 space-y-1.5">
        {(['a', 'b'] as const).map((side) => {
          const code = side === 'a' ? row.teamA : row.teamB;
          const lost = row.winner !== null && row.winner !== side;
          return (
            <span key={side} className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2.5">
                <TeamMark code={code} size="xs" />
                <span className={`truncate text-[15px] ${lost ? 'font-medium text-[var(--kb-muted)]' : 'font-semibold'}`}>
                  {teamBrand(code).name}
                </span>
              </span>
              <Score text={side === 'a' ? row.scoreA : row.scoreB} muted={lost} />
            </span>
          );
        })}
      </span>

      <span className="hidden min-w-0 flex-col items-end gap-1 text-right @md:flex">
        {row.state === 'final' && <span className="kb-pill">{shortResult(row.result)}</span>}
        {row.state === 'break' && <span className="kb-pill">Innings break</span>}
        <span className="truncate text-[12px] text-[var(--kb-muted)]">{[row.label, row.venue].filter(Boolean).join(' · ')}</span>
      </span>
      <span className="col-start-3 flex items-center @md:hidden">
        {row.state === 'final' && <span className="kb-pill">{shortResult(row.result)}</span>}
        {row.state === 'break' && <span className="kb-pill">Break</span>}
        {(row.state === 'next' || row.state === 'live') && <span className="text-[11px] text-[var(--kb-muted)]">{row.label}</span>}
      </span>

      <ChevronRight className="hidden h-4 w-4 text-[var(--kb-muted)] @md:block" aria-hidden="true" />
    </button>
    </div>
  );
}
