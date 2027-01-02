/**
 * BetLogger.tsx - Component for logging bets and viewing bet history
 * Integrates with the Kelly Calculator workflow
 */
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import ReactDOM from 'react-dom';
import { AutoTeamLogo } from './TeamLogo';
import { TrackRecordPanel } from './TrackRecordPanel';
import { EdgeLane, Field, Icon, Loading, ResultChip, Segmented, StateMessage } from './ui';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "";

// Supported sports/leagues. League codes are the canonical values; the
// generic football/basketball/hockey/baseball values are kept for
// backward compatibility with bets logged via the calculator workflow.
export type SportKey =
  | 'nfl' | 'cfb' | 'nba' | 'wnba' | 'cbb' | 'mlb' | 'nhl'
  | 'football' | 'basketball' | 'hockey' | 'baseball';

// Options shown in the manual logger / filter dropdowns
export const SPORT_OPTIONS: { value: SportKey; label: string }[] = [
  { value: 'nfl', label: 'NFL' },
  { value: 'cfb', label: 'College Football' },
  { value: 'nba', label: 'NBA' },
  { value: 'wnba', label: 'WNBA' },
  { value: 'cbb', label: 'College Basketball' },
  { value: 'mlb', label: 'MLB' },
  { value: 'nhl', label: 'NHL' },
];

// Full metadata map including legacy generic values
const SPORT_META: Record<string, { label: string }> = {
  ...Object.fromEntries(SPORT_OPTIONS.map(o => [o.value, { label: o.label }])),
  football: { label: 'Football' },
  basketball: { label: 'Basketball' },
  hockey: { label: 'Hockey' },
  baseball: { label: 'Baseball' },
};

export const getSportMeta = (sport: string) =>
  SPORT_META[sport] || { label: sport };

// Legacy generic sport values that should match a league filter
// (calculator bets are saved as basketball/football; those are NBA/NFL).
const SPORT_ALIASES: Record<string, string[]> = {
  nba: ['basketball'],
  nfl: ['football'],
  nhl: ['hockey'],
  mlb: ['baseball'],
};
const sportMatchesFilter = (betSport: string | undefined, filter: string) => {
  const s = (betSport || '').toLowerCase();
  return s === filter || (SPORT_ALIASES[filter] || []).includes(s);
};

// ---- Bet type (spread vs over/under) ----
export type BetType = 'spread' | 'total' | 'moneyline';
export type TotalSide = 'over' | 'under';

// Sports that are bet as over/under totals by default (no spread market in the app)
const TOTALS_SPORTS = new Set(['hockey', 'nhl']);

/** Bets logged before betType existed: hockey was always a total, everything else a spread. */
const resolveBetType = (sport: string, betType?: BetType): BetType =>
  betType || (TOTALS_SPORTS.has(sport) ? 'total' : 'spread');

/** What a total counts, for labels like "6.5 total goals". */
const totalUnit = (sport: string) =>
  TOTALS_SPORTS.has(sport) ? 'goals' : sport === 'mlb' || sport === 'baseball' ? 'runs' : 'points';

const sideLabel = (side?: TotalSide) =>
  side === 'over' ? 'Over' : side === 'under' ? 'Under' : 'Over/Under';

/** Short league code, which is also the pictogram name. */
const LEAGUE_CODE: Record<string, string> = { football: 'NFL', basketball: 'NBA', hockey: 'NHL', baseball: 'MLB' };
const leagueCode = (sport: string) => LEAGUE_CODE[sport] || sport.toUpperCase();

const formatSpread = (n: number) => `${n > 0 ? '+' : ''}${n}`;

// Types
interface BetLogData {
  matchup: {
    sport: SportKey;
    teamA: {
      name: string;
      abbreviation?: string;
      stats: Record<string, number>;
    };
    teamB: {
      name: string;
      abbreviation?: string;
      stats: Record<string, number>;
    };
    venue: 'home' | 'away' | 'neutral';
  };
  estimation: {
    /** 'total' = over/under; pointSpread then holds the total line. */
    betType?: BetType;
    totalSide?: TotalSide;
    pointSpread: number;
    calculatedProbability: number;
    expectedMargin?: number;
    impliedProbability?: number;
    edge?: number;
  };
  kelly: {
    bankroll: number;
    americanOdds: number;
    kellyFraction: number;
    recommendedStake: number;
    stakePercentage: number;
  };
  actualWager: number;
  notes?: string;
  tags?: string[];
}

interface SavedBet extends BetLogData {
  _id: string;
  outcome: {
    result: 'pending' | 'win' | 'loss' | 'push' | 'cancelled';
    actualScore?: { teamA: number; teamB: number };
    payout?: number;
    settledAt?: string;
    autoGraded?: boolean;
    gameId?: string;
  };
  createdAt: string;
  updatedAt: string;
}

/** Live game info for a pending bet, from POST /api/bets/sync-scores. */
interface LiveBetInfo {
  matched: boolean;
  gameId?: string;
  status?: 'scheduled' | 'in_progress' | 'final' | 'postponed';
  statusDetail?: string;
  startTime?: string;
  scoreA?: number | null;
  scoreB?: number | null;
  teamAIsHome?: boolean;
  currentGrade?: 'win' | 'loss' | 'push' | null;
}

// How often the Bets tab refreshes live scores while a game is on.
const LIVE_POLL_MS = 60 * 1000;

interface BetStats {
  totalBets: number;
  pendingBets: number;
  wins: number;
  losses: number;
  pushes: number;
  winRate: string;
  totalWagered: number;
  totalPayout: number;
  netProfit: number;
  roi: string;
  avgProbability: string;
  avgEdge: string;
}

interface LogBetButtonProps {
  // Data from the calculator workflow
  sport: SportKey;
  teamA: { name: string; abbreviation?: string; stats: Record<string, number> };
  teamB: { name: string; abbreviation?: string; stats: Record<string, number> };
  venue: 'home' | 'away' | 'neutral';
  pointSpread: number;
  betType?: BetType;
  totalSide?: TotalSide;
  calculatedProbability: number;
  expectedMargin?: number;
  impliedProbability?: number;
  edge?: number;
  bankroll: number;
  americanOdds: number;
  kellyFraction: number;
  recommendedStake: number;
  stakePercentage: number;
  // User auth state
  isAuthenticated: boolean;
  onLoginRequired?: () => void;
  onBankrollUpdate?: () => void;
}

// Helper to format currency
const formatCurrency = (v: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(v);

// ==================== Modal ====================
/** Full-height sheet on phones, centred dialog on desktop. Locks page scroll while open. */
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const scrollY = window.scrollY;
    const opener = document.activeElement as HTMLElement | null;
    document.body.classList.add('mobile-scroll-lock');
    document.body.style.top = `-${scrollY}px`;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
      if (e.key !== 'Tab' || !ref.current) return;
      // Keep keyboard focus inside the dialog.
      const items = ref.current.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, textarea, a[href]');
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('mobile-scroll-lock');
      document.body.style.top = '';
      window.scrollTo(0, scrollY);
      opener?.focus?.({ preventScroll: true });
    };
  }, []);

  return ReactDOM.createPortal(
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal"><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

// ==================== Log Bet Button Component ====================
export function LogBetButton({
  sport,
  teamA,
  teamB,
  venue,
  pointSpread,
  betType: betTypeProp,
  totalSide,
  calculatedProbability,
  expectedMargin,
  impliedProbability,
  edge,
  bankroll,
  americanOdds,
  kellyFraction,
  recommendedStake,
  stakePercentage,
  isAuthenticated,
  onLoginRequired,
  onBankrollUpdate
}: LogBetButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [actualWager, setActualWager] = useState(recommendedStake.toFixed(2));
  const [notes, setNotes] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const betType = resolveBetType(sport, betTypeProp);
  const isTotal = betType === 'total';

  // Reset wager when recommended stake changes
  useEffect(() => {
    setActualWager(recommendedStake.toFixed(2));
  }, [recommendedStake]);

  const handleLogBet = async () => {
    if (!isAuthenticated) {
      onLoginRequired?.();
      return;
    }

    setIsLoading(true);
    setError(null);

    const betData: BetLogData = {
      matchup: {
        sport,
        teamA,
        teamB,
        venue
      },
      estimation: {
        betType,
        totalSide: isTotal ? totalSide : undefined,
        pointSpread,
        calculatedProbability,
        expectedMargin,
        impliedProbability,
        edge
      },
      kelly: {
        bankroll,
        americanOdds,
        kellyFraction,
        recommendedStake,
        stakePercentage
      },
      actualWager: parseFloat(actualWager),
      notes: notes || undefined
    };

    try {
      const response = await fetch(`${BACKEND_URL}/api/bets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(betData)
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to log bet');
      }

      setSuccess(true);

      // Trigger bankroll refresh
      if (onBankrollUpdate) {
        onBankrollUpdate();
      }

      setTimeout(() => {
        setIsOpen(false);
        setSuccess(false);
        setNotes('');
      }, 1500);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const sideLine = isTotal ? `${sideLabel(totalSide)} ${pointSpread}` : betType === 'moneyline' ? 'Moneyline' : formatSpread(pointSpread);

  return (
    <>
      <button
        type="button"
        className="btn btn-block"
        onClick={() => {
          if (!isAuthenticated) onLoginRequired?.();
          else setIsOpen(true);
        }}
      >
        {isAuthenticated ? <Icon name="plus" /> : <Icon name="lock" />} {isAuthenticated ? 'Log this bet' : 'Sign in to log this bet'}
      </button>
      {isOpen && (
        <Modal title="Log this bet" onClose={() => setIsOpen(false)}>
          <div className="ticket">
            <span className="ticket-sport"><Icon name={leagueCode(sport)} size={18} />{getSportMeta(sport).label}</span>
            {isTotal ? <>
              <strong>{sideLine}</strong>
              <span>Total {totalUnit(sport)}, {teamB.abbreviation || teamB.name} at {teamA.abbreviation || teamA.name}</span>
            </> : <>
              <strong className="with-logo"><AutoTeamLogo sport={sport} name={teamA.name} abbr={teamA.abbreviation} size={32} />{teamA.abbreviation || teamA.name} {sideLine}</strong>
              <span>vs {teamB.abbreviation || teamB.name}, {venue === 'neutral' ? 'neutral site' : venue}</span>
            </>}
          </div>

          <dl className="figures">
            <div><dt>{isTotal ? `${totalSide === 'under' ? 'Under' : 'Over'} probability` : 'Win probability'}</dt><dd className="num">{calculatedProbability.toFixed(1)}%</dd></div>
            <div><dt>Odds</dt><dd className="num">{americanOdds > 0 ? '+' : ''}{americanOdds}</dd></div>
            {edge !== undefined && <div><dt>Your edge</dt><dd className={`num ${edge > 0 ? 'pos' : 'neg'}`}>{edge > 0 ? '+' : ''}{edge.toFixed(1)}%</dd></div>}
            <div><dt>Kelly says</dt><dd className="num">{formatCurrency(recommendedStake)}<small>{stakePercentage.toFixed(1)}%</small></dd></div>
          </dl>

          <Field label="Actual wager" htmlFor="actualWager">
            <span className="input-prefix"><i aria-hidden="true">$</i><input id="actualWager" type="number" className="input num input-lg" value={actualWager}
              onChange={(e) => setActualWager(e.target.value)} min="0" step="0.01" /></span>
            <div className="presets">
              <button type="button" onClick={() => setActualWager(recommendedStake.toFixed(2))}>Kelly <b className="num">{formatCurrency(recommendedStake)}</b></button>
              <button type="button" onClick={() => setActualWager((recommendedStake * 0.5).toFixed(2))}>Half <b className="num">{formatCurrency(recommendedStake * 0.5)}</b></button>
              <button type="button" onClick={() => setActualWager('0')}>Skip <b className="num">$0</b></button>
            </div>
          </Field>

          <Field label="Notes (optional)" htmlFor="betNotes">
            <textarea id="betNotes" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </Field>

          {error && <p className="alert" role="alert">{error}</p>}
          {success && <p className="alert alert-ok" role="status"><Icon name="check" /> Bet logged</p>}

          <div className="actions">
            <button type="button" className="btn btn-grow" onClick={handleLogBet} disabled={isLoading || success || !actualWager || parseFloat(actualWager) < 0}>
              {isLoading ? 'Logging…' : 'Log bet'}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setIsOpen(false)} disabled={isLoading}>Cancel</button>
          </div>
        </Modal>
      )}
    </>
  );
}

// ==================== Manual Log Bet Component ====================
// Compute the bookmaker's implied win probability (%) from American odds
const impliedProbabilityFromOdds = (odds: number): number => {
  if (!odds) return 0;
  if (odds > 0) {
    return (100 / (odds + 100)) * 100;
  }
  return (Math.abs(odds) / (Math.abs(odds) + 100)) * 100;
};

interface ManualLogBetButtonProps {
  isAuthenticated: boolean;
  onLoginRequired?: () => void;
  onBetLogged?: () => void;
}

export function ManualLogBetButton({
  isAuthenticated,
  onLoginRequired,
  onBetLogged
}: ManualLogBetButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [sport, setSport] = useState<SportKey>('nfl');
  const [teamA, setTeamA] = useState('');
  const [teamB, setTeamB] = useState('');
  const [venue, setVenue] = useState<'home' | 'away' | 'neutral'>('neutral');
  const [americanOdds, setAmericanOdds] = useState('');
  const [actualWager, setActualWager] = useState('');
  const [pointSpread, setPointSpread] = useState('');
  const [betType, setBetType] = useState<BetType>('spread');
  const [totalSide, setTotalSide] = useState<TotalSide>('over');
  const [notes, setNotes] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isTotal = betType === 'total';

  const handleSportChange = (next: SportKey) => {
    setSport(next);
    // NHL is bet as over/under totals by default
    if (TOTALS_SPORTS.has(next)) setBetType('total');
    else if (TOTALS_SPORTS.has(sport) && betType === 'total') setBetType('spread');
  };

  const resetForm = () => {
    setSport('nfl');
    setTeamA('');
    setTeamB('');
    setVenue('neutral');
    setAmericanOdds('');
    setActualWager('');
    setPointSpread('');
    setBetType('spread');
    setTotalSide('over');
    setNotes('');
    setError(null);
  };

  const handleLogBet = async () => {
    if (!isAuthenticated) {
      onLoginRequired?.();
      return;
    }

    // Validate the fields the user entered manually
    if (!teamA.trim() || !teamB.trim()) {
      setError('Enter both team names.');
      return;
    }
    const line = parseFloat(pointSpread);
    if (isTotal && (Number.isNaN(line) || line <= 0)) {
      setError('Enter the total (e.g. 6.5).');
      return;
    }
    const odds = parseInt(americanOdds, 10);
    if (!odds || Number.isNaN(odds)) {
      setError('Enter American odds (e.g. -110 or +150).');
      return;
    }
    const wager = parseFloat(actualWager);
    if (Number.isNaN(wager) || wager < 0) {
      setError('Enter a wager amount.');
      return;
    }

    setIsLoading(true);
    setError(null);

    // Pull the user's current bankroll so Kelly stats are meaningful.
    // Falls back to 0 if unavailable (manual bets don't require it).
    let bankroll = 0;
    try {
      const bankrollRes = await fetch(`${BACKEND_URL}/auth/bankroll`, { credentials: 'include' });
      if (bankrollRes.ok) {
        const bankrollData = await bankrollRes.json();
        if (bankrollData.bankroll !== undefined && bankrollData.bankroll !== null) {
          bankroll = parseFloat(bankrollData.bankroll) || 0;
        }
      }
    } catch {
      // Ignore — bankroll is best-effort for manually logged bets
    }

    const impliedProbability = impliedProbabilityFromOdds(odds);

    const betData: BetLogData = {
      matchup: {
        sport,
        teamA: { name: teamA.trim(), stats: {} },
        teamB: { name: teamB.trim(), stats: {} },
        venue: isTotal ? 'neutral' : venue
      },
      estimation: {
        betType,
        totalSide: isTotal ? totalSide : undefined,
        pointSpread: betType === 'moneyline' ? 0 : (parseFloat(pointSpread) || 0),
        // No model probability for a manual bet — use the odds-implied value
        calculatedProbability: impliedProbability,
        impliedProbability,
        edge: 0
      },
      kelly: {
        bankroll,
        americanOdds: odds,
        kellyFraction: 1,
        recommendedStake: wager,
        stakePercentage: bankroll > 0 ? (wager / bankroll) * 100 : 0
      },
      actualWager: wager,
      notes: notes || undefined,
      tags: ['manual']
    };

    try {
      const response = await fetch(`${BACKEND_URL}/api/bets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(betData)
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to log bet');
      }

      setSuccess(true);
      onBetLogged?.();

      setTimeout(() => {
        setIsOpen(false);
        setSuccess(false);
        resetForm();
      }, 1200);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const totalsSport = TOTALS_SPORTS.has(sport);

  return (
    <>
      <button
        type="button"
        className="btn"
        onClick={() => {
          if (!isAuthenticated) onLoginRequired?.();
          else setIsOpen(true);
        }}
      >
        <Icon name="plus" /> Log a bet manually
      </button>
      {isOpen && (
        <Modal title="Log a bet manually" onClose={() => setIsOpen(false)}>
          <p className="muted">No calculator needed. Win probability is estimated from the odds you enter.</p>

          <div className="field-row">
            <Field label="Sport" htmlFor="manualSport">
              <select id="manualSport" className="input" value={sport} onChange={(e) => handleSportChange(e.target.value as SportKey)}>
                {SPORT_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
              </select>
            </Field>
            <Field label="Bet type">
              <Segmented label="Bet type" className="seg-fill" value={betType} onChange={setBetType}
                options={[{ value: 'spread', label: 'Spread' }, { value: 'total', label: 'Over/Under' }, { value: 'moneyline', label: 'Moneyline' }]} />
            </Field>
          </div>

          {isTotal && (
            <div className="field-row">
              <Field label="Your pick">
                <Segmented label="Over or under" className="seg-fill" value={totalSide} onChange={setTotalSide}
                  options={[{ value: 'over', label: 'Over' }, { value: 'under', label: 'Under' }]} />
              </Field>
              <Field label={`Total line (${totalUnit(sport)})`} htmlFor="manualSpread">
                <input id="manualSpread" type="number" className="input num" value={pointSpread} onChange={(e) => setPointSpread(e.target.value)}
                  placeholder={totalsSport ? '6.5' : '47.5'} min="0" step="0.5" />
              </Field>
            </div>
          )}

          <div className="field-row">
            <Field label={isTotal ? 'Home team' : 'Your pick'} htmlFor="manualTeamA">
              <input id="manualTeamA" type="text" className="input" value={teamA} onChange={(e) => setTeamA(e.target.value)}
                placeholder={totalsSport ? 'Philadelphia Flyers' : 'Kansas City Chiefs'} />
            </Field>
            <Field label={isTotal ? 'Away team' : 'Opponent'} htmlFor="manualTeamB">
              <input id="manualTeamB" type="text" className="input" value={teamB} onChange={(e) => setTeamB(e.target.value)}
                placeholder={totalsSport ? 'Utah Mammoth' : 'Buffalo Bills'} />
            </Field>
          </div>

          {/* Venue and spread don't apply to a total: both teams share the result */}
          {!isTotal && (
            <div className="field-row">
              <Field label="Your pick plays">
                <Segmented label="Venue" className="seg-fill" value={venue} onChange={setVenue}
                  options={[{ value: 'home', label: 'Home' }, { value: 'neutral', label: 'Neutral' }, { value: 'away', label: 'Away' }]} />
              </Field>
              {betType === 'spread' && (
                <Field label="Point spread (optional)" htmlFor="manualSpread">
                  <input id="manualSpread" type="number" className="input num" value={pointSpread} onChange={(e) => setPointSpread(e.target.value)} placeholder="-3.5" step="0.5" />
                </Field>
              )}
            </div>
          )}

          <div className="field-row">
            <Field label="American odds" htmlFor="manualOdds">
              <input id="manualOdds" type="number" className="input num" value={americanOdds} onChange={(e) => setAmericanOdds(e.target.value)} placeholder="-110" step="1" />
            </Field>
            <Field label="Wager" htmlFor="manualWager">
              <span className="input-prefix"><i aria-hidden="true">$</i><input id="manualWager" type="number" className="input num" value={actualWager} onChange={(e) => setActualWager(e.target.value)} placeholder="50.00" min="0" step="0.01" /></span>
            </Field>
          </div>

          <Field label="Notes (optional)" htmlFor="manualNotes">
            <textarea id="manualNotes" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </Field>

          {error && <p className="alert" role="alert">{error}</p>}
          {success && <p className="alert alert-ok" role="status"><Icon name="check" /> Bet logged</p>}

          <div className="actions">
            <button type="button" className="btn btn-grow" onClick={handleLogBet} disabled={isLoading || success}>{isLoading ? 'Logging…' : 'Log bet'}</button>
            <button type="button" className="btn btn-quiet" onClick={() => setIsOpen(false)} disabled={isLoading}>Cancel</button>
          </div>
        </Modal>
      )}
    </>
  );
}

// ==================== Live score line ====================
/**
 * What to show under a bet card: the live/final score, game status and, while
 * the game is on, how the bet stands right now.
 */
function getScoreLine(bet: SavedBet, info: LiveBetInfo | undefined, isTotal: boolean) {
  const A = bet.matchup.teamA.abbreviation || bet.matchup.teamA.name;
  const B = bet.matchup.teamB.abbreviation || bet.matchup.teamB.name;
  // Totals are shown "away @ home" (teamB first), spreads/moneylines as "pick vs opponent".
  const fmt = (a: number, b: number) => isTotal ? `${B} ${b} – ${a} ${A}` : `${A} ${a} – ${b} ${B}`;

  if (bet.outcome.result !== 'pending') {
    const s = bet.outcome.actualScore;
    if (!s || s.teamA == null || s.teamB == null) return null;
    return {
      state: 'final',
      score: fmt(s.teamA, s.teamB),
      status: bet.outcome.autoGraded ? 'Final, auto-graded' : 'Final',
      tracking: isTotal ? `Total ${s.teamA + s.teamB}` : '',
      trackingClass: '',
    };
  }

  if (!info?.matched) return null;
  if (info.status === 'scheduled' || info.status === 'postponed' || info.scoreA == null || info.scoreB == null) {
    const when = info.startTime
      ? new Date(info.startTime).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })
      : '';
    return {
      state: 'scheduled',
      score: info.status === 'postponed' ? 'Postponed' : 'Not started',
      status: info.status === 'postponed' ? (info.statusDetail || '') : when,
      tracking: '',
      trackingClass: '',
    };
  }

  const g = info.currentGrade;
  const isFinal = info.status === 'final';
  const tracking = g
    ? isFinal
      ? g === 'win' ? 'Won' : g === 'loss' ? 'Lost' : 'Push'
      : g === 'win' ? 'Winning' : g === 'loss' ? 'Losing' : 'Push'
    : '';
  return {
    state: isFinal ? 'final' : 'live',
    score: fmt(info.scoreA, info.scoreB),
    status: isFinal ? 'Final' : info.statusDetail || 'Live',
    tracking: isTotal
      ? `Total ${info.scoreA + info.scoreB}${tracking ? `, ${tracking.toLowerCase()}` : ''}`
      : tracking,
    trackingClass: g || '',
  };
}

// ==================== Bet History Component ====================
interface BetHistoryProps {
  isAuthenticated: boolean;
  onBankrollUpdate?: () => void;
  onLoginRequired?: () => void;
}

export function BetHistory({ isAuthenticated, onBankrollUpdate, onLoginRequired }: BetHistoryProps) {
  const [bets, setBets] = useState<SavedBet[]>([]);
  const [stats, setStats] = useState<BetStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'settled'>('all');
  const [sportFilter, setSportFilter] = useState<'all' | SportKey>('all');
  const [betTypeFilter, setBetTypeFilter] = useState<'all' | BetType>('all');
  const [expandedBet, setExpandedBet] = useState<string | null>(null);
  const [updatingBet, setUpdatingBet] = useState<string | null>(null);
  const [live, setLive] = useState<Record<string, LiveBetInfo>>({});
  const [justGraded, setJustGraded] = useState<SavedBet[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  // Refetch the track record whenever stats are refreshed (log, grade, delete).
  const [trackVersion, setTrackVersion] = useState(0);
  useEffect(() => { if (stats) setTrackVersion(v => v + 1); }, [stats]);

  // Pull live scores for pending bets; the backend auto-grades any whose game
  // has gone final and returns them already settled.
  const syncScores = useCallback(async () => {
    if (!isAuthenticated) return;
    try {
      const res = await fetch(`${BACKEND_URL}/api/bets/sync-scores`, {
        method: 'POST',
        credentials: 'include'
      });
      if (!res.ok) return;
      const data: { live: Record<string, LiveBetInfo>; graded: SavedBet[] } = await res.json();
      setLive(data.live || {});
      if (data.graded?.length) {
        const byId = new Map(data.graded.map(b => [b._id, b]));
        setBets(prev => prev.map(b => byId.get(b._id) || b));
        setJustGraded(data.graded);
        const statsRes = await fetch(`${BACKEND_URL}/api/bets/stats`, { credentials: 'include' });
        if (statsRes.ok) setStats(await statsRes.json());
        onBankrollUpdate?.();
      }
    } catch (err) {
      console.error('Failed to sync live scores:', err);
    }
  }, [isAuthenticated, onBankrollUpdate]);

  // Fetch bets and stats
  const fetchData = useCallback(async () => {
    if (!isAuthenticated) return;

    setIsLoading(true);
    setLoadError(false);
    try {
      // Load every bet (paged), so filters cover the whole history, not just the latest few.
      const loadAllBets = async (): Promise<SavedBet[] | null> => {
        const all: SavedBet[] = [];
        for (let page = 1; page <= 50; page++) {
          const res = await fetch(`${BACKEND_URL}/api/bets?limit=200&page=${page}`, { credentials: 'include' });
          if (!res.ok) return page === 1 ? null : all;
          const data = await res.json();
          all.push(...(data.bets || []));
          if (!data.pagination || page >= data.pagination.pages) break;
        }
        return all;
      };
      const [allBets, statsRes] = await Promise.all([
        loadAllBets(),
        fetch(`${BACKEND_URL}/api/bets/stats`, { credentials: 'include' })
      ]);

      if (allBets) setBets(allBets);
      else setLoadError(true);

      if (statsRes.ok) {
        const statsData = await statsRes.json();
        setStats(statsData);
      }
    } catch (err) {
      console.error('Failed to fetch bet data:', err);
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    fetchData().then(syncScores);
  }, [fetchData]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep polling while any pending bet's game is live (or about to start).
  const hasLiveGames = useMemo(() => {
    const soon = Date.now() + 30 * 60 * 1000;
    return bets.some(b => {
      if (b.outcome.result !== 'pending') return false;
      const info = live[b._id];
      if (!info?.matched) return false;
      return info.status === 'in_progress' ||
        (info.status === 'scheduled' && !!info.startTime && new Date(info.startTime).getTime() < soon);
    });
  }, [bets, live]);

  useEffect(() => {
    if (!hasLiveGames) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') syncScores();
    }, LIVE_POLL_MS);
    return () => window.clearInterval(id);
  }, [hasLiveGames, syncScores]);

  // Filter bets
  const filteredBets = useMemo(() => {
    return bets.filter(bet => {
      if (filter === 'pending' && bet.outcome.result !== 'pending') return false;
      if (filter === 'settled' && bet.outcome.result === 'pending') return false;
      if (sportFilter !== 'all' && !sportMatchesFilter(bet.matchup.sport, sportFilter)) return false;
      if (betTypeFilter !== 'all' && resolveBetType(bet.matchup.sport, bet.estimation.betType) !== betTypeFilter) return false;
      return true;
    });
  }, [bets, filter, sportFilter, betTypeFilter]);

  // Record Over/Under on a totals bet that was logged without a side
  const setTotalSide = async (betId: string, totalSide: TotalSide) => {
    setUpdatingBet(betId);
    setActionError(null);
    try {
      const response = await fetch(`${BACKEND_URL}/api/bets/${betId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ totalSide })
      });
      if (response.ok) {
        const data = await response.json();
        setBets(prev => prev.map(b => b._id === betId ? data.bet : b));
      } else {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || `Server returned ${response.status}`);
      }
    } catch (err) {
      console.error('Failed to set over/under side:', err);
      setActionError(`Couldn't save Over/Under: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setUpdatingBet(null);
    }
  };

  // Update bet outcome
  const updateOutcome = async (betId: string, result: 'win' | 'loss' | 'push', actualScore?: { teamA: number; teamB: number }) => {
    setUpdatingBet(betId);
    setActionError(null);
    try {
      const response = await fetch(`${BACKEND_URL}/api/bets/${betId}/outcome`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ result, actualScore })
      });

      if (response.ok) {
        const data = await response.json();
        setBets(prev => prev.map(b => b._id === betId ? data.bet : b));

        // Refresh stats
        const statsRes = await fetch(`${BACKEND_URL}/api/bets/stats`, { credentials: 'include' });
        if (statsRes.ok) {
          setStats(await statsRes.json());
        }

        // Notify parent to refresh bankroll
        if (onBankrollUpdate) {
          onBankrollUpdate();
        }
      } else {
        throw new Error(`Server returned ${response.status}`);
      }
    } catch (err) {
      console.error('Failed to update outcome:', err);
      setActionError("Couldn't save that result. Check your connection and try again.");
    } finally {
      setUpdatingBet(null);
    }
  };

  // Delete all bets
  const deleteAllBets = async () => {
    if (!confirm('Delete all bets? This can’t be undone.')) return;

    try {
      const response = await fetch(`${BACKEND_URL}/api/bets`, {
        method: 'DELETE',
        credentials: 'include'
      });

      if (response.ok) {
        setBets([]);
        setStats(null);
        setTrackVersion(v => v + 1);
      } else {
        throw new Error(`Server returned ${response.status}`);
      }
    } catch (err) {
      console.error('Failed to delete all bets:', err);
      setActionError("Couldn't delete your bets. Check your connection and try again.");
    }
  };

  // Delete bet
  const deleteBet = async (betId: string) => {
    if (!confirm('Delete this bet?')) return;

    try {
      const response = await fetch(`${BACKEND_URL}/api/bets/${betId}`, {
        method: 'DELETE',
        credentials: 'include'
      });

      if (response.ok) {
        setBets(prev => prev.filter(b => b._id !== betId));

        // Refresh stats
        const statsRes = await fetch(`${BACKEND_URL}/api/bets/stats`, { credentials: 'include' });
        if (statsRes.ok) {
          setStats(await statsRes.json());
        }
      } else {
        throw new Error(`Server returned ${response.status}`);
      }
    } catch (err) {
      console.error('Failed to delete bet:', err);
      setActionError("Couldn't delete that bet. Check your connection and try again.");
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="panel">
        <StateMessage title="Sign in to see your bets" action={<button type="button" className="btn" onClick={onLoginRequired}>Sign in with Google</button>}>
          <p>Log a bet and it follows the live score, grades itself at the final whistle and adds to your record.</p>
        </StateMessage>
      </div>
    );
  }

  if (isLoading && !bets.length) return <div className="panel"><Loading label="Loading your bets…" rows={5} /></div>;

  if (loadError && !bets.length) {
    return (
      <div className="panel">
        <StateMessage kind="error" title="Your bets didn't load" action={<button type="button" className="btn" onClick={() => fetchData().then(syncScores)}><Icon name="refresh" /> Try again</button>}>
          <p>Nothing is lost. The server couldn't be reached.</p>
        </StateMessage>
      </div>
    );
  }

  const openStake = bets.filter(b => b.outcome.result === 'pending').reduce((sum, b) => sum + b.actualWager, 0);

  return (
    <div className="stack">
      <TrackRecordPanel
        endpoint="/api/bets/track-record"
        title="Your record"
        explain="Every bet you've logged, graded automatically from final scores."
        emptyText="Graded bets show up here."
        withCredentials
        refreshKey={trackVersion}
      />

      {justGraded.length > 0 && (
        <div className="notice" role="status">
          <p><b>Just graded from final scores.</b> {justGraded.map(b => `${b.matchup.teamA.abbreviation || b.matchup.teamA.name} ${b.outcome.result}`).join(', ')}</p>
          <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => setJustGraded([])}><Icon name="close" /></button>
        </div>
      )}
      {actionError && <p className="alert" role="alert">{actionError}</p>}

      <section className="panel bets" aria-label="Logged bets">
        <div className="section-head">
          <h2>Logged bets</h2>
          <ManualLogBetButton
            isAuthenticated={isAuthenticated}
            onLoginRequired={onLoginRequired}
            onBetLogged={() => {
              fetchData();
              onBankrollUpdate?.();
            }}
          />
        </div>

        <div className="filters">
          <Segmented label="Status" value={filter} onChange={setFilter}
            options={[{ value: 'all', label: 'All' }, { value: 'pending', label: 'Pending' }, { value: 'settled', label: 'Settled' }]} />
          <label>Sport
            <select className="input" value={sportFilter} onChange={(e) => setSportFilter(e.target.value as any)}>
              <option value="all">All sports</option>
              {SPORT_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
            </select>
          </label>
          <label>Type
            <select className="input" value={betTypeFilter} onChange={(e) => setBetTypeFilter(e.target.value as any)}>
              <option value="all">All types</option>
              <option value="spread">Spread</option>
              <option value="total">Over/Under</option>
              <option value="moneyline">Moneyline</option>
            </select>
          </label>
          <p className="filters-sum">{filteredBets.length} {filteredBets.length === 1 ? 'bet' : 'bets'}{openStake > 0 ? `, ${formatCurrency(openStake)} in play` : ''}</p>
        </div>

        {filteredBets.length === 0 ? (
          bets.length === 0 ? (
            <StateMessage title="No bets yet"><p>Size a bet in the Kelly Calculator and log it, or add one by hand.</p></StateMessage>
          ) : (
            <StateMessage title="Nothing matches these filters" action={<button type="button" className="btn btn-quiet" onClick={() => { setFilter('all'); setSportFilter('all'); setBetTypeFilter('all'); }}>Clear filters</button>} />
          )
        ) : (
          <ul className="bet-list">
            {filteredBets.map(bet => {
              const betType = resolveBetType(bet.matchup.sport, bet.estimation.betType);
              const isTotal = betType === 'total';
              const side = bet.estimation.totalSide;
              const home = bet.matchup.teamA.abbreviation || bet.matchup.teamA.name;
              const away = bet.matchup.teamB.abbreviation || bet.matchup.teamB.name;
              const scoreLine = getScoreLine(bet, live[bet._id], isTotal);
              const result = bet.outcome.result;
              const open = expandedBet === bet._id;
              const profit = result === 'win' ? (bet.outcome.payout || 0) - bet.actualWager : result === 'loss' ? -bet.actualWager : null;
              const busy = updatingBet === bet._id;
              return (
                <li key={bet._id} className={`bet ${open ? 'is-open' : ''}`}>
                  <button type="button" className="bet-row" aria-expanded={open} onClick={() => setExpandedBet(open ? null : bet._id)}>
                    <span className="bet-sport" title={getSportMeta(bet.matchup.sport).label}><Icon name={leagueCode(bet.matchup.sport)} size={22} /></span>
                    <span className="bet-pick">
                      <strong>
                        {isTotal
                          ? `${side ? sideLabel(side) : 'Total'} ${bet.estimation.pointSpread}`
                          : `${home} ${betType === 'moneyline' ? 'moneyline' : formatSpread(bet.estimation.pointSpread)}`}
                      </strong>
                      <span className="bet-teams">
                        {isTotal ? <>
                          <AutoTeamLogo sport={bet.matchup.sport} name={bet.matchup.teamB.name} abbr={bet.matchup.teamB.abbreviation} size={20} /> {away} at <AutoTeamLogo sport={bet.matchup.sport} name={bet.matchup.teamA.name} abbr={bet.matchup.teamA.abbreviation} size={20} /> {home}
                        </> : <>
                          <AutoTeamLogo sport={bet.matchup.sport} name={bet.matchup.teamA.name} abbr={bet.matchup.teamA.abbreviation} size={20} /> {home} vs <AutoTeamLogo sport={bet.matchup.sport} name={bet.matchup.teamB.name} abbr={bet.matchup.teamB.abbreviation} size={20} /> {away}
                        </>}
                      </span>
                      {scoreLine && (
                        <span className={`bet-score is-${scoreLine.state}`}>
                          <b className="num">{scoreLine.score}</b> <span>{scoreLine.status}</span>
                          {scoreLine.tracking && <em className={scoreLine.trackingClass}>{scoreLine.tracking}</em>}
                        </span>
                      )}
                    </span>
                    <span className="bet-money">
                      <b className="num">{profit !== null ? <span className={profit >= 0 ? 'pos' : 'neg'}>{profit >= 0 ? '+' : '-'}{formatCurrency(Math.abs(profit))}</span> : formatCurrency(bet.actualWager)}</b>
                      <small>{profit !== null ? `on ${formatCurrency(bet.actualWager)}` : 'wagered'}</small>
                    </span>
                    <span className="bet-meta">
                      <ResultChip result={result} />
                      <small>{new Date(bet.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</small>
                    </span>
                    <Icon name="chevron" size={18} className="bet-chevron" />
                  </button>

                  {open && (
                    <div className="bet-detail">
                      <div className="bet-detail-lane">
                        {bet.estimation.impliedProbability
                          ? <EdgeLane model={bet.estimation.calculatedProbability} market={bet.estimation.impliedProbability} marketLabel="Odds implied" />
                          : <p className="muted">{isTotal && side ? `${sideLabel(side)} probability` : 'Win probability'} <b className="num">{bet.estimation.calculatedProbability.toFixed(1)}%</b></p>}
                      </div>
                      <dl className="figures">
                        <div><dt>Bet type</dt><dd>{isTotal ? `Over/Under${side ? '' : ' (side not recorded)'}` : betType === 'moneyline' ? 'Moneyline' : 'Point spread'}</dd></div>
                        <div><dt>Odds</dt><dd className="num">{bet.kelly.americanOdds > 0 ? '+' : ''}{bet.kelly.americanOdds}</dd></div>
                        <div><dt>Bankroll then</dt><dd className="num">{formatCurrency(bet.kelly.bankroll)}</dd></div>
                        <div><dt>Kelly said</dt><dd className="num">{formatCurrency(bet.kelly.recommendedStake)}<small>{bet.kelly.stakePercentage.toFixed(1)}%</small></dd></div>
                        {!!bet.estimation.edge && <div><dt>Edge</dt><dd className={`num ${bet.estimation.edge > 0 ? 'pos' : 'neg'}`}>{bet.estimation.edge > 0 ? '+' : ''}{bet.estimation.edge.toFixed(1)}%</dd></div>}
                      </dl>
                      {bet.notes && <p className="bet-notes">{bet.notes}</p>}

                      {/* Older totals bets didn't save which side was bet: let the user record it */}
                      {isTotal && !side && result === 'pending' && (
                        <div className="bet-actions">
                          <p>Which side did you bet?</p>
                          <button type="button" className="btn btn-quiet btn-sm" onClick={() => setTotalSide(bet._id, 'over')} disabled={busy}>Over {bet.estimation.pointSpread}</button>
                          <button type="button" className="btn btn-quiet btn-sm" onClick={() => setTotalSide(bet._id, 'under')} disabled={busy}>Under {bet.estimation.pointSpread}</button>
                        </div>
                      )}

                      {result === 'pending' && <>
                        {live[bet._id] && (
                          <p className="muted">
                            {live[bet._id].matched
                              ? isTotal && !side
                                ? 'Pick Over or Under so this bet grades automatically.'
                                : 'This bet grades itself when the game goes final.'
                              : "Couldn't find this game on the live scoreboard. Grade it by hand."}
                          </p>
                        )}
                        <div className="bet-actions">
                          <p>Mark the result</p>
                          <button type="button" className="btn btn-sm btn-win" onClick={() => updateOutcome(bet._id, 'win')} disabled={busy}>Win</button>
                          <button type="button" className="btn btn-sm btn-loss" onClick={() => updateOutcome(bet._id, 'loss')} disabled={busy}>Loss</button>
                          <button type="button" className="btn btn-quiet btn-sm" onClick={() => updateOutcome(bet._id, 'push')} disabled={busy}>Push</button>
                        </div>
                      </>}

                      <button type="button" className="link-btn link-danger" onClick={() => deleteBet(bet._id)}><Icon name="trash" size={16} /> Delete bet</button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <div className="bets-foot">
          <a href={`${BACKEND_URL}/api/bets/export/csv`} className="link-btn" target="_blank" rel="noopener noreferrer"><Icon name="download" size={16} /> Export CSV</a>
          {bets.length > 0 && <button type="button" className="link-btn link-danger" onClick={deleteAllBets}><Icon name="trash" size={16} /> Delete all bets</button>}
        </div>
      </section>
    </div>
  );
}
