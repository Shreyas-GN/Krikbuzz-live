import type {
  AdminStats,
  ArchivePage,
  NewsStory,
  Ball,
  Bucket,
  ChatMessage,
  LeaderboardEntry,
  LeaderboardScope,
  MatchInfo,
  PickDistribution,
  RealFeed,
  Prediction,
  Scorecard,
  SeriesStanding,
  User,
  Competition,
  CompetitionTable,
  LeaderBatter,
  LeaderBowler,
  PlayerPage,
  TeamInfo,
  TeamPage,
} from './types';

const TOKEN_KEY = 'krikbuzz_token';
const USER_KEY = 'krikbuzz_user';
const OFFLINE_CACHE_KEY = 'krikbuzz_offline_snapshot';

export function getStoredAuth(): { token: string | null; user: User | null } {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const rawUser = localStorage.getItem(USER_KEY);
    return { token, user: rawUser ? (JSON.parse(rawUser) as User) : null };
  } catch {
    return { token: null, user: null };
  }
}

export function setStoredAuth(token: string, user: User): void {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearStoredAuth(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function saveOfflineSnapshot(match: MatchInfo | null, scorecard: Scorecard | null, balls: Ball[]): void {
  try {
    localStorage.setItem(
      OFFLINE_CACHE_KEY,
      JSON.stringify({
        match,
        scorecard,
        balls: balls.slice(-50),
        savedAt: new Date().toISOString(),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOfflineSnapshot(): {
  match: MatchInfo | null;
  scorecard: Scorecard | null;
  balls: Ball[];
  savedAt?: string;
} | null {
  try {
    const raw = localStorage.getItem(OFFLINE_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/+$/, '') || '';

export function getWsBaseUrl(): string {
  if (API_BASE) {
    return API_BASE.replace(/^http/i, 'ws');
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}`;
}

async function apiRequest<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data as { error?: string }).error || `Request failed (${res.status})`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

const MATCHES_REUSE_MS = 1_500;
let recentMatches: { at: number; promise: Promise<{ matches: MatchInfo[] }> } | null = null;

export const api = {
  signup: (email: string, password: string, name: string) =>
    apiRequest<{ token: string; user: User }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    }),

  login: (email: string, password: string) =>
    apiRequest<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  // The always-live `demo` match exists for the API contract and tests; the site does not list it.
  getMatches: () => {
    // Start-up asks for the list twice in a row (pick the live match, then load it); reuse a very recent answer.
    if (recentMatches && Date.now() - recentMatches.at < MATCHES_REUSE_MS) return recentMatches.promise;
    const promise = apiRequest<{ matches: MatchInfo[] }>('/api/matches').then((r) => ({
      ...r,
      matches: r.matches.filter((m) => m.id !== 'demo'),
    }));
    recentMatches = { at: Date.now(), promise };
    promise.catch(() => {
      if (recentMatches?.promise === promise) recentMatches = null;
    });
    return promise;
  },

  getSeries: (competition?: string) =>
    apiRequest<CompetitionTable & { standings: SeriesStanding[] }>(
      `/api/series${competition ? `?competition=${encodeURIComponent(competition)}` : ''}`
    ),

  getPlayers: (competition?: string) =>
    apiRequest<{ topBatters: LeaderBatter[]; topBowlers: LeaderBowler[] }>(
      `/api/players${competition ? `?competition=${encodeURIComponent(competition)}` : ''}`
    ),

  getCompetitions: () => apiRequest<{ competitions: Competition[] }>('/api/competitions'),

  getTeams: () => apiRequest<{ teams: TeamInfo[] }>('/api/teams'),

  getTeam: (code: string) => apiRequest<TeamPage>(`/api/teams/${encodeURIComponent(code)}`),

  getPlayer: (code: string, slug: string) =>
    apiRequest<PlayerPage>(`/api/teams/${encodeURIComponent(code)}/players/${encodeURIComponent(slug)}`),

  getBalls: (matchId: string, since = 0) =>
    apiRequest<{ balls: Ball[] }>(`/api/matches/${matchId}/balls?since=${since}`),

  submitPrediction: (matchId: string, innings: number, over: number, bucket: Bucket, token: string) =>
    apiRequest<{ prediction: Prediction }>(
      `/api/matches/${matchId}/predictions`,
      { method: 'POST', body: JSON.stringify({ innings, over, bucket }) },
      token
    ),

  getMyPredictions: (matchId: string, token: string) =>
    apiRequest<{ predictions: Prediction[] }>(`/api/matches/${matchId}/predictions`, {}, token),

  getLeaderboard: (matchId: string, scope: LeaderboardScope = 'match') =>
    apiRequest<{ leaderboard: LeaderboardEntry[]; scope: LeaderboardScope }>(
      `/api/matches/${matchId}/leaderboard${scope === 'match' ? '' : `?scope=${scope}`}`
    ),

  getPickDistribution: (matchId: string, innings: number, over: number) =>
    apiRequest<PickDistribution>(
      `/api/matches/${matchId}/predictions/distribution?innings=${innings}&over=${over}`
    ),

  getChat: (matchId: string) =>
    apiRequest<{ messages: ChatMessage[] }>(`/api/matches/${matchId}/chat`),

  sendChat: (matchId: string, text: string, token: string) =>
    apiRequest<{ message: ChatMessage }>(
      `/api/matches/${matchId}/chat`,
      { method: 'POST', body: JSON.stringify({ text }) },
      token
    ),

  askMatch: (matchId: string, question: string) =>
    apiRequest<{ answer: string }>(`/api/matches/${matchId}/ask`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  simulateBall: (matchId: string, token: string) =>
    apiRequest<{ ball: Ball; scorecard: Scorecard }>(
      `/api/matches/${matchId}/simulate`,
      { method: 'POST' },
      token
    ),

  getNews: () => apiRequest<{ stories: NewsStory[] }>('/api/news'),

  getArchives: (page: number, pageSize = 10) =>
    apiRequest<ArchivePage>(`/api/archives?page=${page}&pageSize=${pageSize}`),

  recordView: (matchId: string) =>
    apiRequest<{ views: number; counted: boolean }>(`/api/matches/${encodeURIComponent(matchId)}/view`, { method: 'POST' }),

  getRealMatches: () => apiRequest<RealFeed>('/api/real/matches'),

  getAdminStats: (token: string) =>
    apiRequest<AdminStats>('/api/admin/stats', {}, token),
};

