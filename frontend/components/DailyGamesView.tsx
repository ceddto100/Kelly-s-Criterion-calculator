/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Daily Games View — "Today's Slate"
 * ==================================
 * The first screen in this app that shows LIVE games instead of manual input.
 *
 * MLB: reads `/stats/mlb/mlb_slate.csv` for today's matchups and joins each one
 * to the team, bullpen, park and starter CSVs (`utils/mlbStatsLoader`), then
 * runs it through the unit-tested projectMLBGame() engine right here in the
 * browser — same math and same data as the manual MLB estimator. No backend
 * call: MLB now works exactly like the NBA/NFL/NHL tabs, off static CSVs.
 *
 * CFB: reads this week's slate and the SP+/FPI rating blend from `/stats/cfb/`
 * (`utils/cfbStatsLoader`) and projects each game with the Walters Protocol
 * engine using only the automatically detected factors. Top 25 is the default
 * filter; tapping a card opens the Walters tab with the matchup filled in.
 *
 * NBA / NFL / NHL: calls GET /api/games/daily?sport=X to show today's slate with
 * the consensus line and live status/score. Full client-side projections for
 * those sports need the team-stat CSVs the matchup tab loads; this view surfaces
 * the games + lines today and links the user to the matchup/estimator tabs.
 *
 * Honesty: MLB projections lean only when there is a book line AND the engine's
 * data-completeness clears its threshold. A blank cell in the CSV stays blank
 * all the way through — the model never substitutes a guess for a missing stat,
 * it just lowers confidence, and "no bet" stays a valid outcome.
 */
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useHiddenSports } from '../utils/sportVisibility';
import { projectMLBGame, type MLBProjectionResult } from '../utils/mlbProjection';
import {
  buildGenericSelection,
  mlbInputToFields,
  preloadSportStats,
  TeamsNotFoundError,
  type DailyGameSelection,
} from '../utils/dailyGameTransfer';
import { loadSlateGames, preloadMLBStats, type MLBSlateGame } from '../utils/mlbStatsLoader';
import {
  buildSlateGames,
  lineLabel,
  loadCFBData,
  teamLabel,
  type CFBData,
  type CFBSlateGame,
} from '../utils/cfbStatsLoader';
import { WALTERS_CFB } from '../utils/waltersCfb';
import { AutoTeamLogo } from './TeamLogo';
import { Icon, Loading, ResultChip, Segmented, StateMessage } from './ui';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || '';

type SportKey = 'MLB' | 'CFB' | 'NBA' | 'NFL' | 'NHL';

const SPORTS: SportKey[] = ['NBA', 'NFL', 'NHL', 'CFB', 'MLB'];

// ---- shapes returned by the backend -----------------------------------------

interface GenericDailyGame {
  gameId: string;
  sport: string;
  homeTeam: string;
  awayTeam: string;
  homeAbbr?: string;
  awayAbbr?: string;
  homeId?: string;
  awayId?: string;
  homeLogo?: string;
  awayLogo?: string;
  homeColor?: string;
  awayColor?: string;
  startTime: string;
  status: string;
  statusDetail?: string;
  homeScore: number | null;
  awayScore: number | null;
  overUnder: number | null;
  spread: string | null;
  homeSpread?: number | null;
  /** True when ESPN's line is a moneyline (e.g. "SJ -125"), not a point spread. */
  isMoneyline?: boolean;
  /** 'pregame' = closing line recovered after kickoff; 'live' = still on the scoreboard. */
  lineSource?: 'pregame' | 'live' | null;
  atsResult?: 'home' | 'away' | 'push' | null;
  totalResult?: 'over' | 'under' | 'push' | null;
}

function fmtSpread(n: number): string {
  return n === 0 ? 'PK' : `${n > 0 ? '+' : ''}${n}`;
}

/** "Packers -3.5 covered" / "Over 44.5 hit" style result lines for live & final games. */
function gameResults(game: GenericDailyGame): { text: string; hit: boolean }[] {
  const out: { text: string; hit: boolean }[] = [];
  const isFinal = game.status === 'final';
  const verbCover = isFinal ? 'covered' : 'covering';
  if (game.isMoneyline && game.homeScore !== null && game.awayScore !== null) {
    if (game.homeScore !== game.awayScore) {
      const team = game.homeScore > game.awayScore ? game.homeTeam : game.awayTeam;
      out.push({ text: `${team} ML ${isFinal ? 'won' : 'leading'}`, hit: true });
    }
  } else if (game.atsResult) {
    if (game.atsResult === 'push') {
      out.push({ text: isFinal ? 'Spread: push' : 'Spread: on the number', hit: false });
    } else if (game.homeSpread !== null && game.homeSpread !== undefined) {
      const home = game.atsResult === 'home';
      const team = home ? game.homeTeam : game.awayTeam;
      const line = home ? game.homeSpread : -game.homeSpread;
      out.push({ text: `${team} ${fmtSpread(line)} ${verbCover}`, hit: true });
    }
  }
  if (game.totalResult && game.overUnder !== null) {
    if (game.totalResult === 'push') {
      out.push({ text: `Total ${game.overUnder}: push`, hit: false });
    } else {
      const label = game.totalResult === 'over' ? 'Over' : 'Under';
      out.push({
        text: `${label} ${game.overUnder} ${isFinal ? 'hit' : 'pacing'}`,
        hit: true,
      });
    }
  }
  return out;
}

// ---- helpers ----------------------------------------------------------------

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  } catch {
    return '';
  }
}

// ---- shared game row ---------------------------------------------------------

interface RowSide {
  name: string;
  abbr?: string | null;
  id?: string | number | null;
  logo?: string | null;
  color?: string | null;
  rank?: number;
  score?: number | null;
}

interface Figure { label: string; value: React.ReactNode; tone?: 'pos' | 'neg' }

/**
 * One game on the slate: the teams on the left, the numbers that matter on the
 * right, and the whole row opens the estimator. The row itself is not a button
 * so its text stays selectable; the button's hit area is stretched over it.
 */
function GameRow({ sport, away, home, when, live, verdict, figures, notes, results, cta, busy, onSelect }: {
  sport: string;
  away: RowSide;
  home: RowSide;
  when: React.ReactNode;
  live?: boolean;
  verdict?: { text: string; bet: boolean };
  figures: Figure[];
  notes?: React.ReactNode[];
  results?: { text: string; hit: boolean }[];
  cta: string;
  busy?: boolean;
  onSelect?: () => void;
}) {
  const scored = away.score != null && home.score != null;
  const side = (t: RowSide, other: RowSide) => (
    <div className={scored && t.score! > other.score! ? 'is-ahead' : ''}>
      <AutoTeamLogo sport={sport} name={t.name} abbr={t.abbr} id={t.id} src={t.logo} color={t.color} size={34} />
      <span>{t.rank !== undefined && <small>#{t.rank}</small>}{t.name}</span>
      {scored && <b className="num">{t.score}</b>}
    </div>
  );
  return (
    <li className={`game ${onSelect ? 'is-tappable' : ''}`} aria-busy={busy || undefined}>
      <div className="game-teams">
        {side(away, home)}
        {side(home, away)}
        <p>{live && <ResultChip result="live">Live</ResultChip>}{when}</p>
      </div>
      <div className="game-read">
        {verdict && <span className={`verdict ${verdict.bet ? 'verdict-bet' : 'verdict-no-bet'}`}>{verdict.text}</span>}
        {figures.length > 0 && <dl className="figures">{figures.map((f) => <div key={f.label}><dt>{f.label}</dt><dd className={`num ${f.tone ?? ''}`}>{f.value}</dd></div>)}</dl>}
        {results && results.length > 0 && <p className="game-results">{results.map((r) => <span key={r.text}>{r.hit && <Icon name="check" size={14} />}{r.text}</span>)}</p>}
        {notes?.filter(Boolean).map((n, i) => <p key={i} className="field-hint">{n}</p>)}
      </div>
      {onSelect && (
        <button type="button" className="game-open" disabled={busy} onClick={onSelect} aria-label={`${cta}: ${away.name} at ${home.name}`}>
          <span>{busy ? 'Loading stats…' : cta}</span><Icon name="arrow" />
        </button>
      )}
    </li>
  );
}

const signedNum = (n: number, dp: number) => `${n > 0 ? '+' : ''}${n.toFixed(dp)}`;

// ---- MLB projection ---------------------------------------------------------

function MLBGameRow({ game, onSelect }: { game: MLBSlateGame; onSelect?: () => void }) {
  const result: MLBProjectionResult = projectMLBGame(game.input);
  const t = result.totals;
  const s = game.slate;
  return (
    <GameRow
      sport="MLB"
      away={{ name: s.awayTeam, abbr: s.awayAbbr }}
      home={{ name: s.homeTeam, abbr: s.homeAbbr }}
      when={[formatTime(s.gameTime), s.venue].filter(Boolean).join(', ')}
      verdict={{ bet: t.lean !== 'no-bet', text: t.lean === 'no-bet' ? 'No bet' : `${t.lean === 'over' ? 'Over' : 'Under'}${t.bookTotal !== null ? ` ${t.bookTotal}` : ''}` }}
      figures={[
        { label: 'Projected', value: t.projectedTotal.toFixed(1) },
        { label: 'Line', value: t.bookTotal !== null ? t.bookTotal : 'None' },
        ...(t.edgeRuns !== null ? [{ label: 'Edge, runs', value: signedNum(t.edgeRuns, 2), tone: t.lean !== 'no-bet' ? 'pos' as const : undefined }] : []),
        { label: 'Confidence', value: `${t.confidence}/100` },
      ]}
      notes={[
        `Starters: ${s.awayTeam.split(' ').pop()} ${s.awayStarter || 'to be named'}, ${s.homeTeam.split(' ').pop()} ${s.homeStarter || 'to be named'}.`,
        t.bookTotal === null && 'No total posted yet, so there is a projection but no lean.',
        game.missingTeams.length > 0 && `No stats found for ${game.missingTeams.join(' and ')}, so this projection is incomplete.`,
      ]}
      cta="Open in estimator"
      onSelect={onSelect}
    />
  );
}

// ---- college football (Walters Protocol) ------------------------------------

const CONFIDENCE_WORD: Record<string, string> = { STRONG: 'Strong', BET: 'Bet', LEAN: 'Lean' };

function kickoff(iso: string, tbd: boolean): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return tbd
    ? `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}, time to be set`
    : d.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

function CFBGameRow({ game, onSelect }: { game: CFBSlateGame; onSelect?: () => void }) {
  const { row, prefill, projection: p } = game;
  const home = prefill.teamA;
  const away = prefill.teamB;
  const homeLabel = teamLabel(home);
  const awayLabel = teamLabel(away);
  const hasPick = p !== null && p.pick !== null && p.confidence !== 'NO_BET' && !game.started;

  const verdict = row.completed
    ? 'Final'
    : game.started
      ? 'Kicked off'
      : prefill.marketSpread === null
        ? 'No line yet'
        : p === null
          ? 'Not rated'
          : hasPick
            ? `${CONFIDENCE_WORD[p.confidence]}: ${teamLabel(p.pick === 'A' ? home : away)} ${fmtSpread(p.pickSpread!)}`
            : 'No bet';

  // Automatic factors, named per team (a lookahead is only a suggestion).
  const factorNames: [keyof typeof prefill.auto.A, string][] = [
    ['bye', 'off a bye'], ['shortWeek', 'on a short week'], ['travel', 'on a long trip'],
    ['altitude', 'at altitude'], ['bounceback', 'in a bounceback spot'], ['lookahead', 'may be looking ahead'],
  ];
  const factors = [
    ...factorNames.filter(([k]) => prefill.auto.A[k]).map(([, label]) => `${homeLabel} ${label}`),
    ...factorNames.filter(([k]) => prefill.auto.B[k]).map(([, label]) => `${awayLabel} ${label}`),
  ];

  return (
    <GameRow
      sport="CFB"
      away={{ name: away.name, abbr: row.away.abbreviation, id: row.away.teamId, rank: away.rank, score: row.completed ? row.away.points : null }}
      home={{ name: home.name, abbr: row.home.abbreviation, id: row.home.teamId, rank: home.rank, score: row.completed ? row.home.points : null }}
      when={[kickoff(row.startDate, row.startTimeTbd), row.venue, row.neutralSite ? 'neutral site' : ''].filter(Boolean).join(', ')}
      verdict={{ text: verdict, bet: hasPick }}
      figures={[
        ...(prefill.marketSpread !== null ? [{ label: 'Book line', value: lineLabel(prefill.marketSpread, homeLabel, awayLabel) }] : []),
        ...(p ? [{ label: 'True line', value: lineLabel(Math.round(p.trueLine * 10) / 10, homeLabel, awayLabel) }] : []),
        ...(p?.edge != null ? [{ label: 'Edge, points', value: p.edge.toFixed(1), tone: hasPick ? 'pos' as const : undefined }] : []),
        ...(p?.pickProbability != null ? [{ label: 'Covers', value: `${p.pickProbability.toFixed(1)}%` }] : []),
      ]}
      notes={[
        factors.length > 0 && `${factors.join(', ')}.`,
        prefill.notRated.length > 0 && `No power rating for ${prefill.notRated.join(' and ')}, so no projection.`,
        p?.cappedForBigSpread && hasPick && `${WALTERS_CFB.bigSpread}+ point line, so capped at Lean.`,
        hasPick && p!.edge! >= WALTERS_CFB.thresholds.checkNews && `A ${p!.edge!.toFixed(1)}-point edge usually means the market knows something. Check QB and injury news before betting.`,
      ]}
      cta="Open in Walters"
      onSelect={onSelect}
    />
  );
}

// ---- NBA / NFL / NHL slate --------------------------------------------------

function GenericGameRow({ game, sport, onSelect, busy }: {
  game: GenericDailyGame;
  sport: SportKey;
  onSelect?: () => void;
  busy?: boolean;
}) {
  const isLive = game.status === 'in_progress';
  const isFinal = game.status === 'final';
  const started = isLive || isFinal;
  const hasTotal = game.overUnder !== null && game.overUnder !== undefined;
  const scored = started && game.homeScore !== null && game.awayScore !== null;
  const pre = (label: string) => (started ? `Closing ${label.toLowerCase()}` : label);
  return (
    <GameRow
      sport={sport}
      away={{ name: game.awayTeam, abbr: game.awayAbbr, id: game.awayId, logo: game.awayLogo, color: game.awayColor, score: started ? game.awayScore : null }}
      home={{ name: game.homeTeam, abbr: game.homeAbbr, id: game.homeId, logo: game.homeLogo, color: game.homeColor, score: started ? game.homeScore : null }}
      when={started ? game.statusDetail : formatTime(game.startTime)}
      live={isLive}
      figures={[
        // Only label a line when there is a number to show.
        ...(game.spread ? [{ label: pre(game.isMoneyline ? 'Moneyline' : 'Spread'), value: game.spread }] : []),
        ...(hasTotal ? [{ label: pre('Total'), value: game.overUnder }] : []),
        ...(scored ? [{ label: isFinal ? 'Final total' : 'Scored so far', value: game.homeScore! + game.awayScore! }] : []),
      ]}
      results={started ? gameResults(game) : undefined}
      notes={[!hasTotal && !game.spread && !started && 'No spread or total posted yet.']}
      // NHL projects on the total; NBA/NFL project against the spread.
      cta={sport === 'NHL' ? 'Price the total' : 'Price the spread'}
      onSelect={onSelect}
      busy={busy}
    />
  );
}

// ---- main view --------------------------------------------------------------

export default function DailyGamesView({
  onSelectGame,
}: {
  onSelectGame?: (selection: DailyGameSelection) => void;
}) {
  const [sport, setSport] = useState<SportKey>('NBA');
  const hiddenSports = useHiddenSports();
  const visibleSports = SPORTS.filter((sp) => !hiddenSports.includes(sp));

  // If the admin hides the selected sport, jump to the first one still shown.
  useEffect(() => {
    if (visibleSports.length && !visibleSports.includes(sport)) {
      setSport(visibleSports[0]);
    }
  }, [hiddenSports]); // eslint-disable-line react-hooks/exhaustive-deps
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mlbGames, setMlbGames] = useState<MLBSlateGame[]>([]);
  const [genericGames, setGenericGames] = useState<GenericDailyGame[]>([]);
  const [cfbData, setCfbData] = useState<CFBData | null>(null);
  const [cfbFilter, setCfbFilter] = useState<'top25' | 'all'>('top25');
  const [busyGameId, setBusyGameId] = useState<string | null>(null);
  const [selectError, setSelectError] = useState<string | null>(null);

  // Warm the CSV cache for the active sport so the first card tap is instant.
  useEffect(() => {
    if (sport === 'MLB') preloadMLBStats();
    else if (sport !== 'CFB') preloadSportStats(sport);
  }, [sport]);

  const cfbGames = useMemo(() => (cfbData ? buildSlateGames(cfbData) : []), [cfbData]);
  const visibleCfbGames = cfbFilter === 'top25' ? cfbGames.filter((g) => g.isTop25) : cfbGames;

  const handleCfbSelect = useCallback((game: CFBSlateGame) => {
    if (!onSelectGame) return;
    setSelectError(null);
    onSelectGame({ sport: 'CFB', walters: game.prefill });
  }, [onSelectGame]);

  const handleMlbSelect = useCallback((game: MLBSlateGame) => {
    if (!onSelectGame) return;
    setSelectError(null);
    onSelectGame({
      sport: 'MLB',
      mlb: mlbInputToFields({
        homeTeam: game.slate.homeTeam,
        awayTeam: game.slate.awayTeam,
        homeAbbr: game.slate.homeAbbr,
        awayAbbr: game.slate.awayAbbr,
        homeStarter: game.slate.homeStarter,
        awayStarter: game.slate.awayStarter,
        bookTotal: game.slate.bookTotal ?? null,
        input: game.input,
      }),
    });
  }, [onSelectGame]);

  const handleGenericSelect = useCallback(async (game: GenericDailyGame) => {
    if (!onSelectGame || sport === 'MLB' || sport === 'CFB') return;
    setSelectError(null);
    setBusyGameId(game.gameId);
    try {
      const selection = await buildGenericSelection(sport, game);
      onSelectGame(selection);
    } catch (e) {
      if (e instanceof TeamsNotFoundError) {
        setSelectError(
          `${e.message}. Enter this matchup in the Probability Estimator.`,
        );
      } else {
        setSelectError(e instanceof Error ? e.message : 'Could not load that matchup.');
      }
    } finally {
      setBusyGameId(null);
    }
  }, [onSelectGame, sport]);

  const load = useCallback(async (s: SportKey) => {
    setLoading(true);
    setError(null);
    try {
      if (s === 'MLB') {
        // Straight from /stats/mlb/*.csv — no backend, same as NBA/NFL/NHL.
        setMlbGames(await loadSlateGames());
      } else if (s === 'CFB') {
        // This week's slate + ratings from /stats/cfb; Refresh skips the 1-minute cache.
        setCfbData(await loadCFBData(true));
      } else {
        const res = await fetch(`${BACKEND_URL}/api/games/daily?sport=${s}`);
        if (!res.ok) throw new Error(`Server returned ${res.status}`);
        const data = await res.json();
        setGenericGames(data.games || []);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load games');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(sport); }, [sport, load]);

  const count = sport === 'CFB' ? visibleCfbGames.length : sport === 'MLB' ? mlbGames.length : genericGames.length;
  const day = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const top25Count = cfbGames.filter((g) => g.isTop25).length;

  return (
    <div className="stack">
      <section className="panel" aria-label="Games">
        <div className="slate-top">
          <Segmented label="Sport" value={sport} onChange={setSport} options={visibleSports.map((sp) => ({ value: sp, label: <><Icon name={sp} size={18} />{sp}</> }))} />
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => load(sport)} disabled={loading}><Icon name="refresh" size={18} /> {loading ? 'Loading…' : 'Refresh'}</button>
        </div>

        <div className="section-head">
          <h2>{sport === 'CFB' ? `Week${cfbData?.meta?.week ? ` ${cfbData.meta.week}` : ''} slate` : day}</h2>
          {!loading && !error && count > 0 && <span className="count">{count} {count === 1 ? 'game' : 'games'}</span>}
        </div>
        {sport === 'CFB' && cfbData?.meta?.updatedAt && (
          <p className="muted">Updated {new Date(cfbData.meta.updatedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>
        )}

        {sport === 'CFB' && !loading && !error && cfbGames.length > 0 && (
          <Segmented label="College football filter" value={cfbFilter} onChange={setCfbFilter}
            options={[{ value: 'top25', label: `Top 25 (${top25Count})` }, { value: 'all', label: `All FBS (${cfbGames.length})` }]} />
        )}

        {selectError && <p className="alert" role="alert">{selectError}</p>}

        {loading ? <Loading label={`Loading ${sport} games…`} rows={6} />
          : error ? (
            <StateMessage kind="error" title={`${sport} games didn't load`} action={<button type="button" className="btn" onClick={() => load(sport)}><Icon name="refresh" /> Try again</button>}>
              <p>{error}. You can still price a game by hand in the estimator.</p>
            </StateMessage>
          )
          : count === 0 ? (
            <StateMessage title={sport === 'CFB' && cfbGames.length > 0 ? 'No Top 25 games left this week' : sport === 'CFB' ? 'No college football this week' : `No ${sport} games today`}
              action={sport === 'CFB' && cfbGames.length > 0 ? <button type="button" className="btn btn-quiet" onClick={() => setCfbFilter('all')}>Show all FBS games</button> : undefined}>
              <p>{sport === 'CFB' && cfbGames.length > 0 ? 'The rest of the slate is still on.' : 'Try another sport, or check back tomorrow.'}</p>
            </StateMessage>
          ) : (
            <ul className="games">
              {sport === 'CFB'
                ? visibleCfbGames.map((g) => <CFBGameRow key={g.row.gameId} game={g} onSelect={onSelectGame ? () => handleCfbSelect(g) : undefined} />)
                : sport === 'MLB'
                  ? mlbGames.map((g) => <MLBGameRow key={g.id} game={g} onSelect={onSelectGame ? () => handleMlbSelect(g) : undefined} />)
                  : genericGames.map((g) => <GenericGameRow key={g.gameId} game={g} sport={sport} busy={busyGameId === g.gameId} onSelect={onSelectGame ? () => handleGenericSelect(g) : undefined} />)}
            </ul>
          )}
        {sport !== 'MLB' && !loading && count > 0 && <p className="field-hint">Projections don't factor in injuries.</p>}
      </section>
    </div>
  );
}
