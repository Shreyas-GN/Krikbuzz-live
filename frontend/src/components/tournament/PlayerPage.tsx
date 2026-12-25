import { useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { api } from '../../api';
import type { BattingTotals, BowlingTotals, PlayerPage as PlayerPageData } from '../../types';
import { teamBrand } from '../../utils/teams';
import { TeamMark } from './TeamMark';

type Scope = 'overall' | 'T20' | 'ODI';

const ROLE_LABEL: Record<string, string> = { BAT: 'Batter', WK: 'Wicketkeeper-batter', AR: 'All-rounder', BOWL: 'Bowler' };

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="bg-[var(--kb-surface)] px-4 py-3">
      <dd className="font-display text-[22px] font-bold tabular-score">{value}</dd>
      <dt className="kb-eyebrow mt-0.5">{label}</dt>
    </div>
  );
}

interface PlayerPageProps {
  code: string;
  slug: string;
  onBack: () => void;
  onOpenMatch: (id: string) => void;
}

export function PlayerPage({ code, slug, onBack, onOpenMatch }: PlayerPageProps) {
  const [data, setData] = useState<PlayerPageData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scope, setScope] = useState<Scope>('overall');

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    setScope('overall');
    api
      .getPlayer(code, slug)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Unable to load player'));
    return () => {
      cancelled = true;
    };
  }, [code, slug]);

  const brand = teamBrand(code);
  const lines: { batting: BattingTotals; bowling: BowlingTotals } | null = data ? (scope === 'overall' ? data.overall : data.formats[scope]) : null;
  const bowls = data ? data.player.role === 'BOWL' || data.player.role === 'AR' || (lines?.bowling.innings ?? 0) > 0 : false;

  return (
    <div>
      <button type="button" onClick={onBack} className="mb-4 inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--kb-muted)] hover:text-[var(--kb-text)]">
        <ChevronLeft className="h-4 w-4" aria-hidden="true" /> {brand.name}
      </button>

      {error && (
        <p role="alert" className="text-sm text-[var(--kb-red)]">
          {error}
        </p>
      )}
      {!error && !data && <div className="kb-skeleton h-64" />}

      {data && lines && (
        <>
          <header className="flex items-center gap-4 border-t-[3px] pt-5" style={{ borderColor: brand.color }}>
            <TeamMark code={code} size="lg" />
            <div className="min-w-0">
              <h1 className="kb-display text-[30px] sm:text-[40px]">{data.player.name}</h1>
              <p className="mt-1.5 text-[13px] text-[var(--kb-text-2)]">
                {ROLE_LABEL[data.player.role]}
                {data.player.captain ? ' · Captain' : ''} · {data.player.battingHand} bat
                {bowls ? ` · ${data.player.bowlingLabel}` : ''}
              </p>
              <p className="mt-0.5 text-[12px] text-[var(--kb-muted)]">{data.player.inXI ? 'Playing XI' : 'Reserve'}</p>
            </div>
          </header>

          <div role="group" aria-label="Format" className="mt-6 flex gap-2">
            {(['overall', 'T20', 'ODI'] as const).map((s) => (
              <button key={s} type="button" className="kb-chip" aria-pressed={scope === s} onClick={() => setScope(s)}>
                {s === 'overall' ? 'All formats' : s}
              </button>
            ))}
          </div>

          <section aria-label="Batting" className="mt-6">
            <h2 className="mb-2 text-[13px] font-bold uppercase tracking-wider text-[var(--kb-muted)]">Batting</h2>
            {lines.batting.innings === 0 ? (
              <p className="text-sm text-[var(--kb-muted)]">Has not batted in this view.</p>
            ) : (
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] bg-[var(--kb-border-soft)] sm:grid-cols-4">
                <Stat label="Innings" value={lines.batting.innings} />
                <Stat label="Runs" value={lines.batting.runs} />
                <Stat label="Average" value={lines.batting.average?.toFixed(1) ?? '–'} />
                <Stat label="Strike rate" value={lines.batting.strikeRate.toFixed(1)} />
                <Stat label="High score" value={lines.batting.highScore} />
                <Stat label="50s / 100s" value={`${lines.batting.fifties} / ${lines.batting.hundreds}`} />
                <Stat label="Fours" value={lines.batting.fours} />
                <Stat label="Sixes" value={lines.batting.sixes} />
              </dl>
            )}
          </section>

          {bowls && (
            <section aria-label="Bowling" className="mt-8">
              <h2 className="mb-2 text-[13px] font-bold uppercase tracking-wider text-[var(--kb-muted)]">Bowling</h2>
              {lines.bowling.innings === 0 ? (
                <p className="text-sm text-[var(--kb-muted)]">Has not bowled in this view.</p>
              ) : (
                <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] bg-[var(--kb-border-soft)] sm:grid-cols-4">
                  <Stat label="Innings" value={lines.bowling.innings} />
                  <Stat label="Overs" value={lines.bowling.overs} />
                  <Stat label="Wickets" value={lines.bowling.wickets} />
                  <Stat label="Economy" value={lines.bowling.economy.toFixed(2)} />
                  <Stat label="Best" value={lines.bowling.best} />
                  <Stat label="Average" value={lines.bowling.average?.toFixed(1) ?? '–'} />
                </dl>
              )}
            </section>
          )}

          <section aria-label="Recent form" className="mt-8">
            <h2 className="mb-1 text-[13px] font-bold uppercase tracking-wider text-[var(--kb-muted)]">Recent matches</h2>
            {data.form.length === 0 ? (
              <p className="py-4 text-sm text-[var(--kb-muted)]">No appearances yet.</p>
            ) : (
              <ul className="border-t border-[var(--kb-border-soft)]">
                {data.form.map((f) => (
                  <li key={f.matchId}>
                    <button type="button" onClick={() => onOpenMatch(f.matchId)} className="kb-index-row grid-cols-[1fr_auto_auto] gap-x-5 px-1 py-3 text-[14px]">
                      <span className="flex items-center gap-2.5">
                        <TeamMark code={f.opponent} size="xs" />
                        <span className="font-semibold">vs {teamBrand(f.opponent).name}</span>
                        <span className="kb-pill">{f.format}</span>
                      </span>
                      <span className="tabular-score font-semibold">{f.bat ?? ''}</span>
                      <span className="tabular-score text-[var(--kb-text-2)]">{f.bowl ?? ''}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
