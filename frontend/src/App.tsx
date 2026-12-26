import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, LogOut, Moon, Play, Sun, User as UserIcon } from 'lucide-react';
import {
  api,
  clearStoredAuth,
  getStoredAuth,
  getWsBaseUrl,
  loadOfflineSnapshot,
  saveOfflineSnapshot,
  setStoredAuth,
} from './api';
import type {
  Ball,
  Bucket,
  ChatMessage,
  ConnectionStatus as ConnectionStatusType,
  EventFlash,
  InningsSummary,
  LeaderboardEntry,
  PickDistribution,
  MatchInfo,
  Prediction,
  Scorecard,
  User,
} from './types';
import { deriveInningsStats } from './utils/matchStats';
import { nextPredictionOver } from './utils/formats';
import { playBallCue, playLockCue, playWinCue, type BallCue } from './utils/soundEffects';
import { readSession, readStorage, writeSession, writeStorage } from './utils/safeStorage';
import { LiveScoreboard } from './components/match/LiveScoreboard';
import { MatchStatsTabs } from './components/match/MatchStatsTabs';
import { MatchCommentary } from './components/match/MatchCommentary';
import { AskMatch } from './components/fans/AskMatch';
import { PredictionPanel } from './components/fans/PredictionPanel';
import { PredictionSheet } from './components/fans/PredictionSheet';
import { OverResultToast, type OverResult } from './components/fans/OverResultToast';
import { LeaderboardTable } from './components/fans/LeaderboardTable';
import { ScopedLeaderboard } from './components/fans/ScopedLeaderboard';
import { LiveChat } from './components/fans/LiveChat';
import { BottomNavigation, type NavSection } from './components/layout/BottomNavigation';
import { PrimaryNav } from './components/layout/PrimaryNav';
import { BrandMark } from './components/layout/BrandMark';
import { AuthModal } from './components/account/AuthModal';
import { MatchesHub } from './components/match/MatchesHub';
import { StandingsPage } from './components/tournament/StandingsPage';
import { TeamsPage } from './components/tournament/TeamsPage';
import { TeamPage } from './components/tournament/TeamPage';
import { PlayerPage } from './components/tournament/PlayerPage';
import { MatchSquads } from './components/match/MatchSquads';
import { PageHeader } from './components/layout/PageHeader';
import { AdminPage } from './components/account/AdminPage';
import { RealCricket } from './components/tournament/RealCricket';
import { NewsFeed } from './components/tournament/NewsFeed';
import { ArchivesPage } from './components/tournament/ArchivesPage';
import { MatchTabBar } from './components/match/MatchTabBar';
import { ChatPreview } from './components/fans/ChatPreview';
import { ScoresStrip } from './components/match/ScoresStrip';
import { LiveStatusBar } from './components/match/LiveStatusBar';
import { useScrollProgress } from './utils/useScrollProgress';
import { oversOf } from './utils/matchMeta';
import { matchPath, playerPath, standingsPath, teamPath, useRoute, type MatchTab } from './utils/useRoute';

/** No live delivery for this long while a live match's socket is open => show the feed as paused. */
// Must stay well above the server ball interval (default 20 s, max 30 s), or every gap reads as a stall.
const STALE_AFTER_MS = 45_000;
const HEARTBEAT_MS = 10_000;
const DEAD_SOCKET_MS = 25_000;
const MAX_BACKOFF_MS = 10_000;
const THEME_KEY = 'krikbuzz_theme_v3';
const SOUND_KEY = 'krikbuzz_sound';

/** What a live delivery should trigger: a sound cue, plus a banner flash for the big moments. */
function describeBallEvent(ball: Ball): { cue: BallCue; flash: EventFlash | null } {
  if (ball.is_wicket) return { cue: 'WICKET', flash: { kind: 'WICKET', detail: `${ball.batsman} out` } };
  if (ball.runs === 6) return { cue: 'SIX', flash: { kind: 'SIX', detail: `${ball.batsman} · 6 runs` } };
  if (ball.runs === 4) return { cue: 'FOUR', flash: { kind: 'FOUR', detail: `${ball.batsman} · 4 runs` } };
  return { cue: 'RUN', flash: null };
}

export function App() {
  const [matches, setMatches] = useState<MatchInfo[]>([]);
  const [route, go] = useRoute();
  const [selectedMatchId, setSelectedMatchId] = useState<string>(route.page === 'match' ? route.matchId : '');
  const heroRef = useRef<HTMLDivElement>(null);
  const [predictOpen, setPredictOpen] = useState(false);
  const [fanShare, setFanShare] = useState<PickDistribution | null>(null);
  const headerRef = useRef<HTMLElement>(null);
  useScrollProgress(headerRef);
  const [match, setMatch] = useState<MatchInfo | null>(null);
  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [loading, setLoading] = useState(true);
  const [connection, setConnection] = useState<ConnectionStatusType>('reconnecting');

  const activeNav: NavSection = route.page;
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    readStorage(THEME_KEY) === 'light' ? 'light' : 'dark'
  );

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('light', theme === 'light');
    root.classList.toggle('dark', theme === 'dark');
    writeStorage(THEME_KEY, theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'light' ? '#f2f2f7' : '#0b0b0e');
    }
  }, [theme]);

  const initialAuth = getStoredAuth();
  const [token, setToken] = useState<string | null>(initialAuth.token);
  const [user, setUser] = useState<User | null>(initialAuth.user);

  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [overResult, setOverResult] = useState<OverResult | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [flash, setFlash] = useState<EventFlash | null>(null);
  const [wicketAlerts, setWicketAlerts] = useState<boolean>(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readStorage(SOUND_KEY) === '1');
  const [inningsSummary, setInningsSummary] = useState<InningsSummary | null>(null);
  const [lastLive, setLastLive] = useState<{ at: number; seq: number } | null>(null);
  const [feedStale, setFeedStale] = useState(false);

  const predictionsRef = useRef<Prediction[]>([]);
  predictionsRef.current = predictions;
  const leaderboardRef = useRef<LeaderboardEntry[]>([]);
  leaderboardRef.current = leaderboard;
  const userRef = useRef<User | null>(null);
  userRef.current = user;

  const lastSeqRef = useRef<number>(0);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wicketAlertsRef = useRef<boolean>(false);
  wicketAlertsRef.current = wicketAlerts;
  const soundEnabledRef = useRef<boolean>(false);
  soundEnabledRef.current = soundEnabled;

  const derivedStats = useMemo(
    () => deriveInningsStats(balls, scorecard, match),
    [balls, scorecard, match]
  );

  // One timeout per delivery instead of a global 1 s ticker, so the whole tree is not re-rendered every second.
  const feedWatched = connection === 'live' && match?.status === 'live' && lastLive !== null;
  useEffect(() => {
    setFeedStale(false);
    if (!feedWatched || !lastLive) return;
    const remaining = Math.max(0, STALE_AFTER_MS - (Date.now() - lastLive.at));
    const timer = setTimeout(() => setFeedStale(true), remaining);
    return () => clearTimeout(timer);
  }, [feedWatched, lastLive]);

  const feedState: ConnectionStatusType = feedWatched && feedStale ? 'stale' : connection;
  const lastBall = balls.length > 0 ? balls[balls.length - 1] : null;

  /** Ignores a scorecard older than the one on screen (replay snapshots can arrive after newer balls). */
  function applyScorecard(next: Scorecard) {
    setScorecard((prev) =>
      prev && prev.matchId === next.matchId && prev.innings === next.innings && next.lastSeq < prev.lastSeq
        ? prev
        : next
    );
  }

  function handleSelectMatch(nextId: string) {
    if (nextId === selectedMatchId) return;
    lastSeqRef.current = 0;
    setBalls([]);
    setFlash(null);
    setInningsSummary(null);
    setLastLive(null);
    setLoading(true);
    setSelectedMatchId(nextId);
    const found = matches.find((m) => m.id === nextId) || null;
    setMatch(found);
    setScorecard(found?.scorecard ?? null);
    if (found?.inningsSummary) setInningsSummary(found.inningsSummary);
  }

  // The URL is the source of truth for which match is open (deep links, back button).
  const routeMatchId = route.page === 'match' ? route.matchId : null;
  useEffect(() => {
    if (routeMatchId && routeMatchId !== selectedMatchId) handleSelectMatch(routeMatchId);
    // handleSelectMatch only reads state that these deps already cover.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeMatchId, selectedMatchId, matches]);

  // One view per match per browser session; the server also rate-limits per visitor.
  const [viewCounts, setViewCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!routeMatchId) return;
    const key = `krikbuzz_viewed_${routeMatchId}`;
    if (readSession(key)) return;
    writeSession(key);
    api
      .recordView(routeMatchId)
      .then((res) => setViewCounts((prev) => ({ ...prev, [routeMatchId]: res.views })))
      .catch(() => {
        // Counting views is best-effort and must never disturb the page.
      });
  }, [routeMatchId]);

  const pickTarget = nextPredictionOver(scorecard);

  // Fan split for the over open for predictions: refetched when the over changes, when this fan
  // locks a pick, and every few seconds so the percentages move while the over is still open.
  useEffect(() => {
    if (!selectedMatchId || match?.status !== 'live') return;
    let cancelled = false;
    const load = () => {
      api
        .getPickDistribution(selectedMatchId, pickTarget.innings, pickTarget.over)
        .then((d) => {
          if (!cancelled) setFanShare(d);
        })
        .catch(() => {
          // The percentages are decoration; the pick itself works without them.
        });
    };
    load();
    const timer = window.setInterval(load, 8000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [selectedMatchId, match?.status, pickTarget.innings, pickTarget.over, predictions.length]);

  /** Opening a tab brings its content to the top, just under the sticky header and tab bar. */
  function handleTabChange(tab: MatchTab) {
    go(matchPath(selectedMatchId, tab));
    const hero = heroRef.current;
    if (!hero) return;
    const target = hero.getBoundingClientRect().bottom + window.scrollY - 56; // sticky header height
    if (window.scrollY < target) window.scrollTo({ top: target });
  }

  const navPath = (key: NavSection) =>
    key === 'match' ? (selectedMatchId ? matchPath(selectedMatchId) : '/') : key === 'matches' ? '/' : `/${key}`;

  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        if (!selectedMatchId) {
          // Not on a match page: follow whichever match is live (there is only ever one).
          const { matches: fetchedMatches } = await api.getMatches();
          if (cancelled) return;
          setMatches(fetchedMatches);
          const target =
            fetchedMatches.find((m) => m.status === 'live' || m.status === 'innings_break') ?? fetchedMatches[0];
          if (target) setSelectedMatchId(target.id);
          else setLoading(false);
          return;
        }
        const [{ matches: fetchedMatches }, lbRes, chatRes] = await Promise.all([
          api.getMatches(),
          api.getLeaderboard(selectedMatchId),
          api.getChat(selectedMatchId),
        ]);
        if (cancelled) return;
        setMatches(fetchedMatches);
        const active =
          fetchedMatches.find((m) => m.id === selectedMatchId) || fetchedMatches[0] || null;
        if (active) {
          setMatch(active);
          setScorecard(active.scorecard);
          setInningsSummary(active.inningsSummary ?? null);
        }
        setLeaderboard(lbRes.leaderboard);
        setLeaderboardError(null);
        setChatMessages(chatRes.messages);
      } catch (err) {
        const cached = loadOfflineSnapshot();
        // Offline: show the last scorecard this device saw, if it is for the match being opened.
        if (cached && !cancelled && (!selectedMatchId || cached.match?.id === selectedMatchId)) {
          setMatch(cached.match);
          setScorecard(cached.scorecard);
          setBalls(cached.balls);
          setConnection('offline');
        }
        if (!cancelled) {
          setLeaderboardError(err instanceof Error ? err.message : 'Unable to load standings');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [selectedMatchId]);

  // Outside a match page the app follows the live fixture: when it ends, move to the next once the server starts it.
  useEffect(() => {
    if (route.page === 'match' || !selectedMatchId) return;
    const live = matches.find((m) => m.status === 'live' || m.status === 'innings_break');
    if (live && live.id !== selectedMatchId) handleSelectMatch(live.id);
    // handleSelectMatch only reads state that these deps already cover.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matches, route.page, selectedMatchId]);

  // While a finished match waits for the next fixture to start, check the list now and then.
  useEffect(() => {
    if (route.page === 'match' || match?.status !== 'completed') return;
    const timer = window.setInterval(() => {
      api
        .getMatches()
        .then((res) => setMatches(res.matches))
        .catch(() => {});
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [route.page, match?.status]);

  useEffect(() => {
    if (!token || !selectedMatchId) {
      setPredictions([]);
      return;
    }
    api
      .getMyPredictions(selectedMatchId, token)
      .then((res) => setPredictions(res.predictions))
      .catch(() => {});
  }, [token, selectedMatchId]);

  useEffect(() => {
    if (scorecard || balls.length > 0) {
      saveOfflineSnapshot(match, scorecard, balls);
    }
  }, [match, scorecard, balls]);

  useEffect(() => {
    if (!selectedMatchId) return;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;
    let attempt = 0;

    /** Re-reads the match list (statuses and fixtures change on reset/completion); failures are non-fatal. */
    const refreshMatches = () => {
      api
        .getMatches()
        .then((res) => setMatches(res.matches))
        .catch(() => {});
    };

    function connect() {
      if (disposed) return;
      setConnection(navigator.onLine ? 'reconnecting' : 'offline');

      const url = `${getWsBaseUrl()}/ws?matchId=${selectedMatchId}&since=${lastSeqRef.current}`;
      const socket = new WebSocket(url);
      ws = socket;
      let lastAnyMessageAt = Date.now();
      let heartbeat: ReturnType<typeof setInterval> | null = null;

      socket.onopen = () => {
        if (disposed) return;
        attempt = 0;
        lastAnyMessageAt = Date.now();
        setConnection('live');
        setLastLive({ at: Date.now(), seq: -1 });
        // Detect half-open sockets (common on mobile networks) and force a replay-backed reconnect.
        heartbeat = setInterval(() => {
          if (socket.readyState !== WebSocket.OPEN) return;
          if (Date.now() - lastAnyMessageAt > DEAD_SOCKET_MS) {
            socket.close();
            return;
          }
          socket.send('ping');
        }, HEARTBEAT_MS);
      };

      socket.onmessage = (event) => {
        lastAnyMessageAt = Date.now();
        if (event.data === 'pong') return;
        try {
          const msg = JSON.parse(event.data as string);
          if (msg.type === 'snapshot' && msg.scorecard) {
            applyScorecard(msg.scorecard);
            setMatches((prev) =>
              prev.map((m) => (m.id === selectedMatchId ? { ...m, scorecard: msg.scorecard } : m))
            );
          } else if (msg.type === 'match_reset') {
            // seq keeps increasing across fixtures, so the cursor is intentionally kept.
            setBalls([]);
            setLastLive({ at: Date.now(), seq: lastSeqRef.current });
            setInningsSummary(null);
            setMatch((prev) => (prev ? { ...prev, status: 'live', target: null } : prev));
            refreshMatches();
          } else if (msg.type === 'match_completed') {
            setMatch((prev) => (prev ? { ...prev, status: 'completed' } : prev));
            if (msg.scorecard) setScorecard(msg.scorecard);
            if (msg.inningsSummary) setInningsSummary(msg.inningsSummary);
            refreshMatches();
          } else if (msg.type === 'innings_summary') {
            setInningsSummary({
              innings: msg.innings,
              score: msg.score,
              overs: msg.overs,
              highlights: msg.highlights,
            });
          } else if (msg.type === 'ball') {
            const incoming = msg as Ball & { scorecard?: Scorecard; live?: boolean };
            if (incoming.seq > lastSeqRef.current) {
              lastSeqRef.current = incoming.seq;
              setBalls((prev) => {
                if (prev.some((b) => b.seq === incoming.seq)) return prev;
                return [...prev, incoming].slice(-120);
              });

              if (incoming.live) {
                setLastLive({ at: Date.now(), seq: incoming.seq });
                const { cue, flash: nextFlash } = describeBallEvent(incoming);
                if (soundEnabledRef.current) playBallCue(cue);
                if (
                  incoming.is_wicket &&
                  wicketAlertsRef.current &&
                  'Notification' in window &&
                  Notification.permission === 'granted'
                ) {
                  new Notification('WICKET! — Krikbuzz Live', {
                    body: `${incoming.bowler} dismisses ${incoming.batsman}!`,
                  });
                }
                if (nextFlash) {
                  setFlash(nextFlash);
                  if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
                  flashTimerRef.current = setTimeout(() => setFlash(null), 1800);
                }
              }
            }
            if (incoming.scorecard) {
              applyScorecard(incoming.scorecard);
              setMatches((prev) =>
                prev.map((m) =>
                  m.id === selectedMatchId ? { ...m, scorecard: incoming.scorecard! } : m
                )
              );
            }
          } else if (msg.type === 'commentary') {
            setBalls((prev) =>
              prev.map((b) => (b.seq === msg.seq ? { ...b, commentary: msg.commentary } : b))
            );
          } else if (msg.type === 'chat' && msg.message) {
            setChatMessages((prev) => {
              if (prev.some((m) => m.id === msg.message.id)) return prev;
              return [...prev, msg.message].slice(-60);
            });
          } else if (msg.type === 'leaderboard_update') {
            if (Array.isArray(msg.leaderboard)) {
              // The hub ships the standings with the event, so fans do not all refetch at once.
              setLeaderboard(msg.leaderboard);
              setLeaderboardError(null);
            } else {
              api
                .getLeaderboard(selectedMatchId)
                .then((res) => {
                  setLeaderboard(res.leaderboard);
                  setLeaderboardError(null);
                })
                .catch(() => {});
            }
            if (token) {
              api
                .getMyPredictions(selectedMatchId, token)
                .then((res) => {
                  announceOverResult(res.predictions, msg.innings, msg.over, msg.actualRuns);
                  setPredictions(res.predictions);
                })
                .catch(() => {});
            }
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      socket.onclose = () => {
        if (heartbeat) clearInterval(heartbeat);
        if (disposed) return;
        setConnection(navigator.onLine ? 'reconnecting' : 'offline');
        // Exponential backoff with jitter so a network blip does not become a reconnect storm.
        const delay = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt) * (0.5 + Math.random() * 0.5);
        attempt += 1;
        reconnectTimer = setTimeout(connect, delay);
      };
    }

    connect();

    const reconnectNow = () => {
      if (disposed || ws?.readyState === WebSocket.OPEN || ws?.readyState === WebSocket.CONNECTING) return;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      attempt = 0;
      connect();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') reconnectNow();
    };
    const handleOffline = () => setConnection('offline');

    window.addEventListener('online', reconnectNow);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      window.removeEventListener('online', reconnectNow);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
      ws?.close();
    };
  }, [token, selectedMatchId]);

  useEffect(() => {
    if (!scorecard || !match) return;
    const batTeam = scorecard.innings === 2 ? match.team_b : match.team_a;
    document.title = `${batTeam} ${scorecard.runs}/${scorecard.wickets} (${scorecard.overs}) · Krikbuzz Live`;
  }, [scorecard, match]);

  /** Shows the result card when the over the fan picked has just been scored (not for scores seen on load). */
  function announceOverResult(next: Prediction[], innings: number, over: number, actualRuns: unknown) {
    const before = predictionsRef.current.find((p) => p.innings === innings && p.over_num === over);
    const after = next.find((p) => p.innings === innings && p.over_num === over);
    if (!before || before.points_awarded !== null || !after || after.points_awarded === null) return;
    // Predictions arrive newest first; unscored picks do not break a streak.
    let streak = 0;
    for (const p of next) {
      if (p.points_awarded === null) continue;
      if (p.points_awarded <= 0) break;
      streak += 1;
    }
    const board = leaderboardRef.current;
    const me = board.findIndex((e) => e.userId === userRef.current?.id);
    if (after.points_awarded >= 10 && soundEnabledRef.current) playWinCue();
    setOverResult({
      points: after.points_awarded,
      innings,
      over,
      bucket: after.bucket,
      actualRuns: typeof actualRuns === 'number' ? actualRuns : 0,
      streak,
      rank: me >= 0 ? board.findIndex((e) => e.points === board[me].points) + 1 : null,
      totalPoints: me >= 0 ? board[me].points : null,
    });
  }

  async function handlePredict(innings: number, over: number, bucket: Bucket) {
    if (!token) return;
    const res = await api.submitPrediction(selectedMatchId, innings, over, bucket, token);
    if (soundEnabledRef.current) playLockCue();
    setPredictions((prev) => [res.prediction, ...prev]);
    const lb = await api.getLeaderboard(selectedMatchId);
    setLeaderboard(lb.leaderboard);
  }

  async function handleSendChat(text: string) {
    if (!token) return;
    await api.sendChat(selectedMatchId, text, token);
  }

  async function handleAsk(question: string) {
    const res = await api.askMatch(selectedMatchId, question);
    return res.answer;
  }

  async function handleAdminSimulate() {
    if (!token) return;
    await api.simulateBall(selectedMatchId, token);
  }

  function handleAuthSuccess(newToken: string, newUser: User) {
    setStoredAuth(newToken, newUser);
    setToken(newToken);
    setUser(newUser);
  }

  function handleToggleWicketAlerts() {
    if (wicketAlerts) {
      setWicketAlerts(false);
      return;
    }
    if ('Notification' in window) {
      if (Notification.permission === 'granted') {
        setWicketAlerts(true);
      } else if (Notification.permission !== 'denied') {
        void Notification.requestPermission().then((perm) => {
          if (perm === 'granted') setWicketAlerts(true);
        });
      }
    }
  }

  function handleToggleSound() {
    setSoundEnabled((prev) => {
      const next = !prev;
      writeStorage(SOUND_KEY, next ? '1' : '0');
      if (next) playLockCue();
      return next;
    });
  }

  function handleLogout() {
    clearStoredAuth();
    setToken(null);
    setUser(null);
  }


  const battingTeam = scorecard?.innings === 2 ? match?.team_b ?? 'AUS' : match?.team_a ?? 'IND';

  const scoreboard = (
    <LiveScoreboard
      match={match}
      scorecard={scorecard}
      inningsSummary={inningsSummary}
      activeBatters={derivedStats.activeBatters}
      currentBowler={derivedStats.currentBowlerCard}
      partnership={derivedStats.partnership}
      connection={feedState}
      staleSince={lastLive ? lastLive.at : undefined}
      lastBall={lastBall}
      lastBallReceivedAt={lastLive && lastBall && lastLive.seq === lastBall.seq ? lastLive.at : null}
      lastBallIsLive={Boolean(lastLive && lastBall && lastLive.seq === lastBall.seq)}
      flash={flash}
      wicketAlerts={wicketAlerts}
      onToggleWicketAlerts={handleToggleWicketAlerts}
      soundEnabled={soundEnabled}
      onToggleSound={handleToggleSound}
    />
  );
  const predictCard = (
    <PredictionPanel
      scorecard={scorecard}
      format={match?.format}
      recentOvers={derivedStats.overProgression}
      user={user}
      predictions={predictions}
      onPredict={handlePredict}
      onRequireAuth={() => setAuthModalOpen(true)}
      compact
    />
  );
  const lockedPick = predictions.find(
    (p) => p.innings === pickTarget.innings && p.over_num === pickTarget.over
  );
  const predictFeatured = (
    <PredictionPanel
      scorecard={scorecard}
      format={match?.format}
      recentOvers={derivedStats.overProgression}
      user={user}
      predictions={predictions}
      onPredict={handlePredict}
      onRequireAuth={() => setAuthModalOpen(true)}
      fanShare={fanShare}
      compact
      featured
    />
  );
  const leaderboardWidget = (
    <LeaderboardTable
      variant="widget"
      limit={5}
      entries={leaderboard}
      currentUser={user}
      loading={loading}
      error={leaderboardError}
      movementKey={selectedMatchId}
      onViewAll={() => handleTabChange('leaderboard')}
      onRequireAuth={() => setAuthModalOpen(true)}
      onPredict={() => setPredictOpen(true)}
    />
  );
  const chatPreview = (
    <ChatPreview messages={chatMessages} onOpen={() => go(matchPath(selectedMatchId, 'chat'))} />
  );
  const openTab = (tab: MatchTab) => () => go(matchPath(selectedMatchId, tab));
  const matchStats = (sections: Array<'batting' | 'bowling' | 'overs' | 'graphs'>, ariaLabel: string) => (
    <MatchStatsTabs
      innings1={derivedStats.innings1}
      innings2={derivedStats.innings2}
      activeInnings={scorecard?.innings ?? 1}
      momentum={scorecard?.momentum}
      strikerName={scorecard?.currentBatter}
      sections={sections}
      ariaLabel={ariaLabel}
    />
  );

  const activeMatchId = route.page === 'match' ? route.matchId : selectedMatchId;
  const columns = 'kb-stagger grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-7';

  return (
    <div className="stadium-backdrop min-h-screen text-[var(--kb-text)]">
      {/* Hash routing owns the URL, so the skip link moves focus instead of changing the hash. */}
      <button type="button" className="kb-skip-link" onClick={() => document.getElementById("main-content")?.focus()}>Skip to content</button>
      {/* Black masthead: wordmark, mono nav, controls. */}
      <header ref={headerRef} className="kb-masthead sticky top-0 z-30 px-2.5 sm:px-4">
        <div className="kb-topbar mx-auto grid h-14 max-w-[1100px] xl:max-w-[1280px] grid-cols-[auto_1fr_auto] items-center gap-2 px-2.5 sm:gap-3 sm:px-5">
          <button
            type="button"
            onClick={() => go('/')}
            aria-label="Krikbuzz Live home"
            className="flex min-w-0 items-center gap-2 text-left"
          >
            <BrandMark size={26} />
            <span className="kb-wordmark">Krikbuzz</span>
            <span className="kb-sticker max-[359px]:hidden">Live</span>
          </button>

          <PrimaryNav active={activeNav} onChange={(key) => go(navPath(key))} />
          <span className="lg:hidden" />

          <div className="flex min-w-0 items-center gap-2">
            {scorecard && route.page !== 'match' && (
              <button
                type="button"
                onClick={() => go(matchPath(selectedMatchId))}
                aria-label={`Open live match: ${battingTeam} ${scorecard.runs} for ${scorecard.wickets}`}
                className="kb-live-chip hidden sm:inline-flex"
              >
                <span className="kb-live-dot h-1.5 w-1.5 rounded-full bg-[var(--kb-red)]" />
                <span className="font-display tabular-score">
                  {battingTeam} {scorecard.runs}/{scorecard.wickets}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="kb-icon-btn"
              data-spin
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {user?.role === 'admin' && (
              <button type="button" onClick={() => go('/admin')} className="kb-btn kb-btn-secondary min-h-[38px] px-4">
                Admin
              </button>
            )}

            {user?.role === 'admin' && (
              <button type="button" onClick={() => void handleAdminSimulate()} className="kb-btn kb-btn-secondary min-h-[38px] px-4">
                <Play className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sim ball</span>
                <span className="sr-only sm:hidden">Simulate ball</span>
              </button>
            )}

            {user ? (
              <>
                <span className="hidden rounded-lg bg-[var(--kb-surface-hover)] px-3 py-2 text-xs font-semibold sm:inline-block">
                  {user.name}
                </span>
                <button type="button" onClick={handleLogout} aria-label="Log out" title="Sign out" className="kb-icon-btn">
                  <LogOut className="h-4 w-4" />
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setAuthModalOpen(true)} className="kb-btn kb-btn-primary min-h-[38px] gap-1.5 px-3 sm:px-4">
                <UserIcon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>
        <span className="kb-scroll-progress" aria-hidden="true" />
      </header>

      <ScoresStrip matches={matches} activeId={activeMatchId} onOpen={(id) => go(matchPath(id))} />

      <main id="main-content" tabIndex={-1} className="outline-none mx-auto max-w-[1100px] xl:max-w-[1280px] px-3.5 pb-[calc(11rem+env(safe-area-inset-bottom))] pt-6 sm:px-6 lg:pb-32 lg:pt-8">
        {route.page === 'matches' && (
          <div className="animate-panel-enter grid gap-12 lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-x-10">
            <section aria-label="Featured match" className="min-w-0">
              {!match && loading ? (
                <div role="status" aria-label="Loading the live match" className="kb-skeleton h-72 !rounded-[14px]" />
              ) : (
                <>
                  <p className="kb-eyebrow mb-3">{match?.status === 'completed' ? 'Latest result' : match?.status === 'upcoming' ? 'Up next' : 'Live now'}</p>
                  {scoreboard}
                </>
              )}

              {match?.status === 'live' && <div className="mt-5">{predictFeatured}</div>}

              {match && match.status !== 'upcoming' && (
                <div className="kb-stagger mt-8 grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
                  <MatchCommentary
                    balls={balls}
                    loading={loading}
                    inningsSummary={inningsSummary}
                    limit={6}
                    onViewAll={openTab('commentary')}
                  />
                  <div className="space-y-5">
                    {leaderboardWidget}
                    {chatPreview}
                  </div>
                </div>
              )}

              <button type="button" onClick={openTab('overview')} className="kb-btn kb-btn-primary mt-8">
                Open match centre
                <span className="kb-btn-tile">
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </button>
            </section>

            <div className="min-w-0 space-y-12 lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:pr-1 kb-scroll">
              <MatchesHub loading={loading} matches={matches} onOpenMatch={(id) => go(matchPath(id))} onOpenArchives={() => go('/archives')} />

              <section aria-label="Latest news">
                <h2 className="kb-display mb-3 text-[28px]">News</h2>
                <NewsFeed limit={3} onOpenMatch={(id) => go(matchPath(id))} onOpenAll={() => go('/news')} />
              </section>
            </div>
          </div>
        )}

        {route.page === 'match' && (
          <div>
            <div ref={heroRef} className="animate-panel-enter">
              {scoreboard}
            </div>

            <div className="mt-6">
              <p className="kb-eyebrow mb-2">
                {(() => {
                  const views = viewCounts[activeMatchId] ?? match?.views ?? 0;
                  return `${views.toLocaleString()} ${views === 1 ? 'view' : 'views'}`;
                })()}
              </p>
              <MatchTabBar active={route.tab} onChange={handleTabChange} />

              <div key={route.tab} className="animate-panel-enter mt-6 min-h-[calc(100dvh-10rem)] min-w-0">
                {route.tab === 'overview' && (
                  <div className={columns}>
                    <MatchCommentary
                      balls={balls}
                      loading={loading}
                      inningsSummary={inningsSummary}
                      limit={8}
                      onViewAll={openTab('commentary')}
                    />
                    <div className="space-y-5">
                      {match?.status === 'live' && predictCard}
                      {leaderboardWidget}
                      {chatPreview}
                    </div>
                  </div>
                )}

                {route.tab === 'commentary' && (
                  <MatchCommentary balls={balls} loading={loading} inningsSummary={inningsSummary} />
                )}

                {route.tab === 'scorecard' && matchStats(['batting', 'bowling'], 'Scorecard')}
                {route.tab === 'squads' && match && (
                  <MatchSquads
                    match={match}
                    onOpenPlayer={(team, slug) => go(playerPath(team, slug))}
                    onOpenTeam={(code) => go(teamPath(code))}
                  />
                )}
                {route.tab === 'statistics' && matchStats(['graphs'], 'Match statistics')}
                {route.tab === 'overs' && matchStats(['overs'], 'Over by over')}

                {route.tab === 'predict' && (
                  <div className="max-w-xl">
                    <PredictionPanel
                      scorecard={scorecard}
                      format={match?.format}
                      user={user}
                      predictions={predictions}
                      onPredict={handlePredict}
                      onRequireAuth={() => setAuthModalOpen(true)}
                    />
                  </div>
                )}

                {route.tab === 'leaderboard' && (
                  <div className="max-w-xl">
                    <LeaderboardTable
                      entries={leaderboard}
                      currentUser={user}
                      loading={loading}
                      error={leaderboardError}
                      movementKey={selectedMatchId}
                      onRequireAuth={() => setAuthModalOpen(true)}
                      onPredict={() => handleTabChange('predict')}
                    />
                  </div>
                )}

                {route.tab === 'chat' && (
                  <div className="max-w-3xl">
                    <LiveChat
                      messages={chatMessages}
                      user={user}
                      onSend={handleSendChat}
                      onRequireAuth={() => setAuthModalOpen(true)}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {route.page === 'series' && (
          <div>
            <PageHeader eyebrow="Tournament" title="Standings" description="Points, net run rate and the players carrying their sides." />
            <StandingsPage
              competition={route.competition}
              onCompetition={(id) => go(standingsPath(id))}
              onOpenTeam={(code) => go(teamPath(code))}
              onOpenPlayer={(team, slug) => go(playerPath(team, slug))}
            />
          </div>
        )}

        {route.page === 'teams' && (
          <div>
            <PageHeader eyebrow="Squads and stats" title="Teams" description="Eleven sides across men's and women's cricket." />
            <TeamsPage onOpenTeam={(code) => go(teamPath(code))} />
          </div>
        )}

        {route.page === 'team' && (
          <TeamPage
            code={route.code}
            tab={route.tab}
            onTab={(tab) => go(teamPath(route.code, tab))}
            onBack={() => go('/teams')}
            onOpenMatch={(id) => go(matchPath(id))}
            onOpenPlayer={(team, slug) => go(playerPath(team, slug))}
            onOpenStandings={(id) => go(standingsPath(id))}
          />
        )}

        {route.page === 'player' && (
          <PlayerPage
            code={route.code}
            slug={route.slug}
            onBack={() => go(teamPath(route.code, 'squad'))}
            onOpenMatch={(id) => go(matchPath(id))}
          />
        )}

        {route.page === 'news' && (
          <div>
            <PageHeader eyebrow="Match stories" title="News" description="Written from the recorded balls, so every headline matches the scorecard." />
            <NewsFeed onOpenMatch={(id) => go(matchPath(id))} />
            <button type="button" onClick={() => go('/archives')} className="kb-btn kb-btn-secondary mt-8">
              Match archives
            </button>
          </div>
        )}

        {route.page === 'archives' && (
          <div>
            <PageHeader eyebrow="Completed matches" title="Archives" description="Every finished match with its result and top performers." />
            <ArchivesPage onOpenMatch={(id) => go(matchPath(id))} />
          </div>
        )}

        {route.page === 'real' && (
          <div>
            <PageHeader
              eyebrow="Real cricket"
              title="Real"
              description="Live scores, fixtures and results from CricketData.org. Separate from the simulated Krikbuzz matches: no predictions or live ball feed here."
            />
            <RealCricket />
          </div>
        )}

        {route.page === 'admin' && (
          <div>
            <PageHeader eyebrow="Operations" title="Admin" description="Live totals from the database and open sockets." />
            <AdminPage token={token} isAdmin={user?.role === 'admin'} matchId={selectedMatchId} />
          </div>
        )}

        {route.page === 'leaderboard' && (
          <div>
            <PageHeader
              eyebrow="Predictions"
              title="Ranks"
              description="10 points for the exact range, 3 for the adjacent one."
              action={
                matches.length > 1 ? (
                  <label className="kb-eyebrow flex items-center gap-2">
                    Match
                    <select
                      value={selectedMatchId}
                      onChange={(e) => handleSelectMatch(e.target.value)}
                      className="rounded-full bg-[var(--kb-surface-hover)] px-4 py-2 text-sm font-bold text-[var(--kb-text)]"
                    >
                      {matches.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.team_a} vs {m.team_b}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : undefined
              }
            />
            <div className="max-w-xl">
              <ScopedLeaderboard
                matchId={selectedMatchId}
                currentUser={user}
                onRequireAuth={() => setAuthModalOpen(true)}
                onPredict={() => go(matchPath(selectedMatchId, 'predict'))}
              />
            </div>
            <button type="button" onClick={() => go(matchPath(selectedMatchId, 'predict'))} className="kb-btn kb-btn-primary mt-8">
              Make a prediction
              <span className="kb-btn-tile">
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </button>
          </div>
        )}
      </main>

      <LiveStatusBar
        visible={(route.page === 'matches' || route.page === 'match') && (match?.status === 'live')}
        scorecard={scorecard}
        battingTeam={battingTeam}
        maxOvers={oversOf(match)}
        predictOver={pickTarget.over}
        lockedBucket={lockedPick?.bucket ?? null}
        onPredict={() => setPredictOpen(true)}
      />

      {overResult && (
        <OverResultToast
          key={`${overResult.innings}-${overResult.over}`}
          result={overResult}
          onClose={() => setOverResult(null)}
          onOpenLeaderboard={() => handleTabChange('leaderboard')}
        />
      )}

      <AskMatch match={match} scorecard={scorecard} onAsk={handleAsk} />
      <PredictionSheet open={predictOpen} onClose={() => setPredictOpen(false)} over={pickTarget.over}>
        {predictFeatured}
      </PredictionSheet>

      <BottomNavigation active={activeNav} onChange={(key) => go(navPath(key))} />

      <AuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} onSuccess={handleAuthSuccess} />
    </div>
  );
}

export default App;
