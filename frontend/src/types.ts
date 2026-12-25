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
