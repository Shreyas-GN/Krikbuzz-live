export interface User {
  id: number;
  email: string;
  name: string;
  role: 'fan' | 'admin';
}

export interface BatterCard {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
}

export interface BowlerCard {
  name: string;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
}

export interface Momentum {
  battingTeam: string;
  bowlingTeam: string;
  batting: number;
  bowling: number;
}

export interface InningsSummary {
  innings: number;
  score: string;
  overs: string;
  highlights: string[];
}

export interface Scorecard {
  matchId: string;
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  currentOver: number;
  lastSeq: number;
  lastBallAt?: string | null;
  currentBatter: string;
  currentBowler: string;
  batterLine?: string;
  bowlerLine?: string;
  thisOver: string[];
  thisOverNum?: number;
  momentumTrail?: number[];
  battingCard?: BatterCard[];
  bowlingCard?: BowlerCard[];
  momentum?: Momentum;
}

export interface MatchInfo {
  id: string;
  title: string;
  team_a: string;
  team_b: string;
  status: string;
  current_innings: number;
  target: number | null;
  format?: MatchFormat;
  views?: number;
  /** Tournament fields; absent or defaulted for the legacy demo matches. */
  overs?: number;
  gender?: 'men' | 'women';
  series?: string | null;
  match_no?: number | null;
  venue?: string | null;
  scheduled_at?: string | null;
  result_text?: string | null;
  score_a?: string | null;
  score_b?: string | null;
  scorecard: Scorecard;
  inningsSummary?: InningsSummary | null;
}

export interface EventFlash {
  kind: 'FOUR' | 'SIX' | 'WICKET';
  detail: string;
}

export interface Ball {
  id: number;
  match_id: string;
  seq: number;
  innings: number;
  over_num: number;
  ball_in_over: number;
  batsman: string;
  bowler: string;
  runs: number;
  extras: number;
  extra_type: 'wide' | 'noball' | null;
  is_wicket: number;
  wicket_type: string | null;
  commentary: string | null;
  created_at: string;
}

export type MatchFormat = 'T10' | 'T20' | 'ODI' | 'TEST';
export type Bucket = string;
export type LeaderboardScope = 'match' | 'overall' | 'streak';

export interface Prediction {
  id: number;
  match_id: string;
  innings: number;
  over_num: number;
  bucket: Bucket;
  points_awarded: number | null;
}

export interface PickDistribution {
  innings: number;
  over: number;
  total: number;
  counts: Record<string, number>;
}

export interface LeaderboardEntry {
  userId: number;
  name: string;
  points: number;
  predictionsCount: number;
  streak?: number;
}

export interface ChatMessage {
  id: number;
  match_id: string;
  user_id: number;
  user_name: string;
  text: string;
  created_at: string;
}

/** `stale` = socket is open but no live delivery has arrived recently. */
export type ConnectionStatus = 'live' | 'stale' | 'reconnecting' | 'offline';

export interface SeriesStanding {
  team: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  points: number;
  nrr: number;
}

export interface PlayerBatterLeader {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  outs: number;
  strikeRate: number;
}

export interface PlayerBowlerLeader {
  name: string;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  economy: number;
}


export interface AdminStats {
  totals: { users: number; predictions: number; chatMessages: number; balls: number; matches: number };
  connectedClients: number;
  rooms: Array<{ matchId: string; status: string; connectedClients: number }>;
  generatedAt: string;
}

export interface RealTeam {
  name: string;
  code: string | null;
  score: string;
  logo: string | null;
}

export interface RealMatch {
  id: string;
  series: string;
  format: string;
  state: 'live' | 'upcoming' | 'result';
  status: string;
  startsAt: string | null;
  teams: [RealTeam, RealTeam];
}

export interface RealFeed {
  matches: RealMatch[];
  fetchedAt: string;
  stale: boolean;
}

export interface NewsStory {
  id: string;
  kind: 'result' | 'performance' | 'live';
  headline: string;
  body: string;
  matchId: string;
  at: string;
}

export interface ArchiveEntry {
  matchId: string;
  teamA: string;
  teamB: string;
  result: string;
  scoreA: string;
  scoreB: string;
  topBatter: { name: string; runs: number; balls: number } | null;
  topBowler: { name: string; wickets: number; runs: number } | null;
  at: string;
}

export interface ArchivePage {
  entries: ArchiveEntry[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface Competition {
  id: string;
  name: string;
  format: 'T20' | 'ODI';
  gender: 'men' | 'women';
  teams: string[];
}

export interface TeamInfo {
  code: string;
  short: string;
  name: string;
  gender: 'men' | 'women';
  color: string;
}

export interface BattingTotals {
  innings: number;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  notOuts: number;
  fifties: number;
  hundreds: number;
  highScore: string;
  average: number | null;
  strikeRate: number;
}

export interface BowlingTotals {
  innings: number;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  best: string;
  economy: number;
  average: number | null;
}

export type PlayerRole = 'BAT' | 'WK' | 'AR' | 'BOWL';

export interface SquadPlayer {
  slug: string;
  name: string;
  short: string;
  role: PlayerRole;
  battingHand: string;
  bowling: string;
  bowlingLabel: string;
  captain: boolean;
  keeper: boolean;
  inXI: boolean;
  batting: BattingTotals;
  bowling_stats: BowlingTotals;
}

export interface FixtureRow {
  id: string;
  team_a: string;
  team_b: string;
  status: string;
  format: MatchFormat;
  series: string;
  venue: string | null;
  result_text: string | null;
  score_a: string | null;
  score_b: string | null;
  scheduled_at: string | null;
}

export interface TeamStandingRow {
  team: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  points: number;
  nrr: number;
  form?: Array<'W' | 'L' | 'T'>;
}

export interface TeamPage {
  team: TeamInfo;
  squad: SquadPlayer[];
  results: FixtureRow[];
  upcoming: FixtureRow[];
  standings: Array<{
    competition: { id: string; name: string; format: 'T20' | 'ODI' };
    position: number | null;
    row: TeamStandingRow | null;
    size: number;
  }>;
}

export interface PlayerPage {
  team: { code: string; short: string; name: string; color: string };
  player: Omit<SquadPlayer, 'batting' | 'bowling_stats'>;
  overall: { batting: BattingTotals; bowling: BowlingTotals };
  formats: Record<'T20' | 'ODI', { batting: BattingTotals; bowling: BowlingTotals }>;
  form: Array<{ matchId: string; opponent: string; format: string; bat: string | null; bowl: string | null }>;
}

export interface CompetitionTable {
  seriesName: string;
  competition?: Competition;
  standings: TeamStandingRow[];
  matchesCount: number;
}

export interface LeaderBatter extends PlayerBatterLeader {
  team?: string;
  slug?: string | null;
  innings?: number;
  highScore?: string;
  average?: number | null;
}

export interface LeaderBowler extends PlayerBowlerLeader {
  team?: string;
  slug?: string | null;
  innings?: number;
  best?: string;
}
