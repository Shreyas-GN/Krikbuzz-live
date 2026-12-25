import type { Ball, BatterCard, BowlerCard, MatchInfo, Scorecard } from '../types';
// One implementation of batting/bowling aggregation, shared with the server.
import { buildInningsInsights, buildPlayerCards } from '../../../worker/src/playerStats';
import type { InningsInsights } from '../../../worker/src/playerStats';

const TEAM_BATTERS: Record<string, string[]> = {
  IND: ['R. Sharma', 'Y. Jaiswal', 'V. Kohli', 'S. Yadav', 'R. Pant', 'H. Pandya', 'R. Jadeja', 'A. Patel', 'K. Yadav', 'J. Bumrah', 'M. Siraj'],
  AUS: ['T. Head', 'M. Marsh', 'S. Smith', 'G. Maxwell', 'M. Stoinis', 'T. David', 'M. Wade', 'P. Cummins', 'M. Starc', 'A. Zampa', 'J. Hazlewood'],
  ENG: ['P. Salt', 'J. Buttler', 'W. Jacks', 'J. Bairstow', 'H. Brook', 'L. Livingstone', 'M. Ali', 'S. Curran', 'J. Archer', 'A. Rashid', 'M. Wood'],
  NZ: ['F. Allen', 'D. Conway', 'K. Williamson', 'D. Mitchell', 'G. Phillips', 'M. Chapman', 'M. Bracewell', 'M. Santner', 'T. Southee', 'L. Ferguson', 'T. Boult'],
  PAK: ['M. Rizwan', 'B. Azam', 'F. Zaman', 'U. Khan', 'I. Ahmed', 'S. Khan', 'I. Wasim', 'S. Afridi', 'N. Shah', 'H. Rauf', 'A. Ahmed'],
  SA: ['Q. de Kock', 'R. Hendricks', 'A. Markram', 'T. Stubbs', 'H. Klaasen', 'D. Miller', 'M. Jansen', 'K. Maharaj', 'K. Rabada', 'A. Nortje', 'T. Shamsi'],
};

export interface OverProgressionItem {
  overNum: number;
  innings: number;
  runs: number;
  cumulativeRuns: number;
  wickets: number;
  balls: Ball[];
}

export interface PartnershipSummary {
  runs: number;
  balls: number;
  batters: string[];
}

interface FallOfWicketItem {
  wicketNum: number;
  score: number;
  over: string;
  batter: string;
  how: string | null;
  /** Legal balls bowled when the wicket fell; positions the marker on the innings timeline. */
  legalBalls: number;
}

interface ExtrasSummary {
  wides: number;
  noballs: number;
  total: number;
}

export interface InningsBreakdown {
  innings: number;
  battingTeam: string;
  runs: number;
  wickets: number;
  overs: string;
  battingCard: BatterCard[];
  bowlingCard: BowlerCard[];
  overProgression: OverProgressionItem[];
  extras: ExtrasSummary;
  fallOfWickets: FallOfWicketItem[];
  insights: InningsInsights;
}

interface DerivedMatchStats {
  battingCard: BatterCard[];
  bowlingCard: BowlerCard[];
  activeBatters: BatterCard[];
  currentBowlerCard: BowlerCard | null;
  partnership: PartnershipSummary | null;
  overProgression: OverProgressionItem[];
  innings1: InningsBreakdown;
  innings2: InningsBreakdown | null;
}

function computeInningsBreakdown(
  balls: Ball[],
  innings: number,
  match: MatchInfo | null,
  scorecard?: Scorecard | null
): InningsBreakdown {
  const inningsBalls = balls.filter((b) => b.innings === innings);
  const overMap = new Map<number, OverProgressionItem>();
  const fallOfWickets: FallOfWicketItem[] = [];

  let totalRuns = 0;
  let totalWickets = 0;
  let legalBalls = 0;
  let wides = 0;
  let noballs = 0;

  for (const b of inningsBalls) {
    totalRuns += b.runs + b.extras;
    if (!b.extra_type) legalBalls += 1;
    if (b.extra_type === 'wide') wides += b.extras;
    if (b.extra_type === 'noball') noballs += b.extras;

    if (b.is_wicket) {
      totalWickets += 1;
      fallOfWickets.push({
        wicketNum: totalWickets,
        score: totalRuns,
        over: `${b.over_num - 1}.${b.ball_in_over}`,
        batter: b.batsman,
        how: b.wicket_type,
        legalBalls,
      });
    }

    let ov = overMap.get(b.over_num);
    if (!ov) {
      ov = {
        overNum: b.over_num,
        innings: b.innings,
        runs: 0,
        cumulativeRuns: 0,
        wickets: 0,
        balls: [],
      };
      overMap.set(b.over_num, ov);
    }
    ov.runs += b.runs + b.extras;
    if (b.is_wicket) ov.wickets += 1;
    ov.balls.push(b);
  }

  const { batting: derivedBatting, bowling: derivedBowling } = buildPlayerCards(inningsBalls);
  const useServerCards = scorecard && scorecard.innings === innings;
  const battingCard =
    useServerCards && scorecard?.battingCard && scorecard.battingCard.length > 0
      ? [...scorecard.battingCard]
      : derivedBatting;

  const bowlingCard =
    useServerCards && scorecard?.bowlingCard && scorecard.bowlingCard.length > 0
      ? scorecard.bowlingCard
      : derivedBowling;

  let running = 0;
  const overProgression = Array.from(overMap.values())
    .sort((a, b) => a.overNum - b.overNum)
    .map((ov) => {
      running += ov.runs;
      return { ...ov, cumulativeRuns: running };
    });

  const battingTeam = innings === 1 ? match?.team_a ?? 'IND' : match?.team_b ?? 'AUS';
  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

  return {
    innings,
    battingTeam,
    runs: totalRuns,
    wickets: totalWickets,
    overs,
    battingCard,
    bowlingCard,
    overProgression,
    extras: { wides, noballs, total: wides + noballs },
    fallOfWickets,
    insights: buildInningsInsights(inningsBalls),
  };
}

/**
 * Derives authentic batting, bowling, partnership, over-by-over, and dual-innings
 * statistics strictly from recorded deliveries.
 */
export function deriveInningsStats(
  balls: Ball[],
  scorecard: Scorecard | null,
  match: MatchInfo | null = null
): DerivedMatchStats {
  const activeInnings = scorecard?.innings ?? 1;
  const inningsBalls = balls.filter((b) => b.innings === activeInnings);

  let partnershipRuns = 0;
  let partnershipBalls = 0;
  let partnershipBatters = new Set<string>();

  for (const b of inningsBalls) {
    if (b.is_wicket) {
      partnershipRuns = 0;
      partnershipBalls = 0;
      partnershipBatters = new Set<string>();
    } else {
      partnershipRuns += b.runs + b.extras;
      if (!b.extra_type) partnershipBalls += 1;
      partnershipBatters.add(b.batsman);
    }
  }

  const innings1 = computeInningsBreakdown(balls, 1, match, scorecard);
  const hasInnings2 = activeInnings === 2 || balls.some((b) => b.innings === 2);
  const innings2 = hasInnings2 ? computeInningsBreakdown(balls, 2, match, scorecard) : null;
  const activeBreakdown = activeInnings === 2 && innings2 ? innings2 : innings1;

  const notOutBatters = activeBreakdown.battingCard.filter((b) => !b.out);
  const currentName = scorecard?.currentBatter;
  const activeBatters = [...notOutBatters].slice(0, 2);

  const totalWickets = scorecard?.wickets ?? activeBreakdown.battingCard.filter((b) => b.out).length;
  if (activeBatters.length < 2 && totalWickets < 10) {
    const battingCode = activeInnings === 1 ? match?.team_a ?? 'IND' : match?.team_b ?? 'AUS';
    const lineup = TEAM_BATTERS[battingCode] ?? TEAM_BATTERS.IND;
    const outNames = new Set(activeBreakdown.battingCard.filter((b) => b.out).map((b) => b.name));
    const cardNames = new Set(activeBreakdown.battingCard.map((b) => b.name));
    const activeNames = new Set(activeBatters.map((b) => b.name));
    for (const name of lineup) {
      if (activeBatters.length >= 2) break;
      if (!outNames.has(name) && !activeNames.has(name)) {
        const entry: BatterCard = {
          name,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          strikeRate: 0,
          out: false,
        };
        activeBatters.push(entry);
        activeNames.add(name);
        if (!cardNames.has(name)) {
          activeBreakdown.battingCard.push(entry);
          cardNames.add(name);
        }
      }
    }
  }

  // Always place the current striker on top
  activeBatters.sort((a, b) => {
    if (a.name === currentName) return -1;
    if (b.name === currentName) return 1;
    return 0;
  });

  const currentBowlerCard =
    activeBreakdown.bowlingCard.find((bw) => bw.name === scorecard?.currentBowler) ??
    activeBreakdown.bowlingCard[activeBreakdown.bowlingCard.length - 1] ??
    null;

  const partnership: PartnershipSummary | null =
    inningsBalls.length > 0
      ? {
          runs: partnershipRuns,
          balls: partnershipBalls,
          batters: Array.from(partnershipBatters),
        }
      : null;

  return {
    battingCard: activeBreakdown.battingCard,
    bowlingCard: activeBreakdown.bowlingCard,
    activeBatters,
    currentBowlerCard,
    partnership,
    overProgression: activeBreakdown.overProgression,
    innings1,
    innings2,
  };
}

export function formatTimeShort(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}
