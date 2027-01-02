/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * UPDATED: With Bet Logging Integration + Performance Optimizations + SEO
*/
import React, { useState, useMemo, useEffect, lazy, Suspense } from 'react';
import { estimateFootballProbability, estimateBasketballProbability, NFL_CONSTANTS, NBA_CONSTANTS } from '../mcp-server/src/utils/calculations';
const PredictionHub = lazy(() => import('./components/PredictionHub'));
import '@fontsource-variable/archivo/standard.css';
import './design/tokens.css';
import './design/base.css';
import './design/shell.css';
import './design/features.css';
import { AnimatedNumber } from './components/AnimatedNumber';
import ReactDOM from 'react-dom/client';
import { HelmetProvider } from 'react-helmet-async';

/* === Native Bridge for Android (Capacitor) === */
import {
  initializeNativeBridge,
  onNetworkChange,
  onBackButton,
  showToast,
} from './native-bridge';

/* === Lazy load tab components for better performance === */
const FootballEstimator = lazy(() => import("./forms/FootballEstimator"));
const BasketballEstimator = lazy(() => import("./forms/BasketballEstimator"));
const HockeyEstimator = lazy(() => import("./forms/HockeyEstimator"));
const MLBEstimator = lazy(() => import("./forms/MLBEstimator"));
const DecisionPanel = lazy(() => import("./components/DecisionPanel"));
const WaltersEstimator = lazy(() => import("./forms/WaltersEstimator"));
const DailyGamesView = lazy(() => import("./components/DailyGamesView"));
const MediaPage = lazy(() => import("./components/MediaPage"));

/* === Bet logging (eager: used in the Kelly calculator) === */
import { LogBetButton, BetHistory } from './components/BetLogger';
import { SwipeableAudioOrbs } from './components/SwipeableAudioOrbs';
import { Bib, EdgeLane, Field, GoogleMark, Icon, LaneArt, Loading, Segmented, StateMessage } from './components/ui';

/* === Navigation (desktop top bar + phone tab bar) and pages === */
import { TopNav, MobileNav, findDestination, DESTINATIONS } from './components/AppNavigation';
import { AccountSettings } from './components/AccountSettings';
import { PromoPage } from './components/PromoPage';
import { StatsPage } from './components/StatsPage';

/* === SEO Component === */
import { SEO, SEO_CONFIG } from './components/SEO';
import { evaluateDecision } from './utils/decision';
import { openUpgradeCheckout } from './utils/stripeCheckout';
import { calculateNHLProjection } from './utils/nhlProjection';
import type { DailyGameSelection, MLBFieldState } from './utils/dailyGameTransfer';
import type { WaltersPrefill } from './utils/cfbStatsLoader';
import { useHiddenSports, type ManagedSport } from './utils/sportVisibility';

/* === Backend URL configuration === */
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "";

/* Kits: each theme recolours the field and the bib. Keys are unchanged from the
 * previous design so a saved choice still resolves. */
const THEME_OPTIONS = [
  { key: 'midnight', label: 'Home', description: 'Open sky, yellow bib', field: '#7cc8f0', bib: '#ffd60a', paper: '#e9f1f5' },
  { key: 'deep-sea', label: 'Away', description: 'Pool tile, tangerine bib', field: '#4fd0bd', bib: '#ffa23e', paper: '#e8f3f0' },
  { key: 'crimson', label: 'Third', description: 'Clay court, lemon bib', field: '#ff8469', bib: '#ffe45c', paper: '#f6eeec' },
  { key: 'gamma', label: 'Turf', description: 'Cut grass, yellow bib', field: '#74cf6b', bib: '#ffd60a', paper: '#ecf3ea' },
  { key: 'gold-mouth', label: 'Keeper', description: 'Hi-vis yellow, sky bib', field: '#ffcc1f', bib: '#8fd6f7', paper: '#f4f3ec' },
  { key: 'matrix', label: 'Floodlight', description: 'Night game: dark stands, green pitch', field: '#14553a', bib: '#ffd60a', paper: '#0e1512' },
] as const;

type ThemeKey = typeof THEME_OPTIONS[number]['key'];

/* =============================== App Constants ============================= */
// Responsible-gambling notice shown in the shared footer on every view.
const RESPONSIBLE_GAMBLING_TEXT = '21+ · Gambling problem? Call 1-800-GAMBLER';
const CONSTANTS = {
  TABS: {
    PREDICTIONS: 'predictions',
    KELLY: 'kelly',
    ESTIMATOR: 'estimator',
    WALTERS: 'walters',
    DAILY_GAMES: 'daily_games',  // Live "Today's Games" slate + projections
    BET_HISTORY: 'bet_history',  // Bet tracking
    STATS: 'stats',  // NBA/NFL/NHL statistics
    MEDIA: 'media',  // Audio/video library + user uploads
    ACCOUNT: 'account',  // Account settings
    PROMO: 'promo'  // Promotional links
  },
  SPORTS: { FOOTBALL: 'football', BASKETBALL: 'basketball', HOCKEY: 'hockey', MLB: 'mlb' },
};

/* ========================= API helper (Kelly insight) ====================== */
async function fetchFromApi(prompt: string, systemInstruction: string) {
  const response = await fetch(`${BACKEND_URL}/api/calculate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, systemInstruction }),
  });
  if (!response.ok) {
    let message = "Couldn't load the analysis.";
    try { const body = await response.json(); message = body.message || message; } catch {}
    throw new Error(message);
  }
  return response.json();
}

/* ============================ Model input mapping ========================== */
function statsForModel(stats: any) {
  const out: any = {};
  const aliases: Record<string,string> = {teamPointsFor:'teamPPG',opponentPointsFor:'opponentPPG',teamPointsAgainst:'teamAllowed',opponentPointsAgainst:'opponentAllowed',teamFgPct:'teamFGPct',opponentFgPct:'opponentFGPct'};
  for (const [key,value] of Object.entries(stats)) {
    if (key.endsWith('Name') || value === '' || value === undefined) continue;
    out[aliases[key] || key] = Number(value);
  }
  return out;
}
// Shared server model (home edge, sample-size shrink, sigma and the line
// anchoring all come from mcp-server config — no constants duplicated here).
function spreadEstimate(sport: 'football' | 'basketball', stats: any, spread: number, isHome: boolean | null) {
  const venue = isHome === null ? 'neutral' : isHome ? 'home' : 'away';
  return sport === 'football'
    ? estimateFootballProbability(statsForModel(stats), spread, venue)
    : estimateBasketballProbability(statsForModel(stats), spread, venue);
}

/* ================================= Utilities ============================== */
// Guard against float artefacts (e.g. "116.69999999999999") in prefilled
// estimator fields: any numeric string with more than 3 decimals is rounded
// to 2 decimals. Text fields (team names, yes/no flags) pass through.
const cleanNumericString = (value: string): string => {
  if (typeof value !== 'string' || !/^-?\d+\.\d{4,}$/.test(value.trim())) return value;
  return String(Math.round(Number(value) * 100) / 100);
};
function cleanPrefill<T extends Record<string, any>>(fields: T): T {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(fields)) out[k] = typeof v === 'string' ? cleanNumericString(v) : v;
  return out as T;
}
const formatCurrency = (v: any) => isNaN(Number(v)) ? '$0.00' :
  new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(v));

const formatBankrollValue = (value: string | number) => {
  if (value === '') return '';
  const numValue = typeof value === 'number' ? value : parseFloat(value);
  if (isNaN(numValue)) return '';
  return numValue.toFixed(2);
};

export const initialFootballState = {
  teamPointsFor: '', opponentPointsFor: '',
  teamPointsAgainst: '', opponentPointsAgainst: '',
  teamOffYards: '', opponentOffYards: '',
  teamDefYards: '', opponentDefYards: '',
  teamTurnoverDiff: '', opponentTurnoverDiff: '',
  teamAName: '', teamBName: '',
};
// Team labels plus the NBA off/def ratings: none of these have a form input and the
// basketball estimate doesn't read them, so they must not gate Calculate.
const NON_REQUIRED_STAT_KEYS = new Set([
  'teamAName', 'teamBName',
  'teamOffRtg', 'teamDefRtg', 'opponentOffRtg', 'opponentDefRtg',
]);

export const initialBasketballState = {
  teamPointsFor: '', opponentPointsFor: '',
  teamPointsAgainst: '', opponentPointsAgainst: '',
  teamFgPct: '', opponentFgPct: '',
  teamReboundMargin: '', opponentReboundMargin: '',
  teamTurnoverMargin: '', opponentTurnoverMargin: '',
  teamOffRtg: '', teamDefRtg: '', opponentOffRtg: '', opponentDefRtg: '',
  teamPace: '', opponentPace: '',
  team3PRate: '', opponent3PRate: '',
  team3PPct: '', opponent3PPct: '',
  teamAName: '', teamBName: '',
};

export const initialHockeyState = {
  // Home team stats
  homeXgf60: '',      // Expected Goals For per 60
  homeXga60: '',      // Expected Goals Against per 60
  homeGsax60: '',     // Goalie Goals Saved Above Expected per 60
  homeHdcf60: '',     // High Danger Chances For per 60
  homePP: '',         // Power Play Percentage
  homePK: '',         // Penalty Kill Percentage
  homeTimesShorthanded: '',  // Times Shorthanded Per Game
  // Away team stats
  awayXgf60: '',
  awayXga60: '',
  awayGsax60: '',
  awayHdcf60: '',
  awayPP: '',         // Power Play Percentage
  awayPK: '',         // Penalty Kill Percentage
  awayTimesShorthanded: '',  // Times Shorthanded Per Game
  // Team names
  teamAName: '', teamBName: '',
};

/* ======================== NEW: Types for Bet Logging ======================= */
interface MatchupData {
  sport: 'football' | 'basketball' | 'hockey';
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
}

interface EstimationData {
  /** 'total' = over/under bet (NHL); pointSpread then holds the total line. */
  betType?: 'spread' | 'total' | 'moneyline';
  totalSide?: 'over' | 'under';
  pointSpread: number;
  calculatedProbability: number;
  expectedMargin?: number;
}

/* ===================== Bet description helpers (Kelly) ===================== */
const BET_SPORT_LABELS: Record<string, string> = { football: 'NFL', basketball: 'NBA', hockey: 'NHL', mlb: 'MLB', cfb: 'CFB', cbb: 'CBB', wnba: 'WNBA' };
const betSportLabel = (sport?: string) => BET_SPORT_LABELS[(sport || '').toLowerCase()] || (sport || '').toUpperCase();

/** "Packers -3.5", "Under 6.5", "Packers ML" — the side the stake goes on. */
function describePick(m: MatchupData, e: EstimationData): string {
  const isTotal = e.betType === 'total' || (!e.betType && m.sport === 'hockey');
  if (isTotal) {
    const side = e.totalSide === 'over' ? 'Over' : e.totalSide === 'under' ? 'Under' : 'Total';
    return Number.isFinite(e.pointSpread) ? `${side} ${e.pointSpread}` : side;
  }
  if (e.betType === 'moneyline') return `${m.teamA.name} ML`;
  const sp = e.pointSpread;
  if (!Number.isFinite(sp)) return m.teamA.name;
  return `${m.teamA.name} ${sp === 0 ? 'PK' : (sp > 0 ? '+' : '') + sp}`;
}

function describeMatchup(m: MatchupData): string {
  if (m.venue === 'home') return `${m.teamB.name} at ${m.teamA.name}`;
  if (m.venue === 'away') return `${m.teamA.name} at ${m.teamB.name}`;
  return `${m.teamA.name} vs ${m.teamB.name}`;
}

/** The insight endpoint replies in JSON mode; pull the plain sentence out. */
function extractInsightText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let text = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed === 'string') text = parsed;
    else if (parsed && typeof parsed === 'object') {
      const values = Object.values(parsed as Record<string, unknown>);
      const first = values.find((v) => typeof v === 'string') as string | undefined;
      text = first ?? text;
    }
  } catch { /* already plain text */ }
  return text.replace(/^["'{\s]+|["'}\s]+$/g, '').trim();
}

/* ========================= Probability Estimator panel ===================== */
/* Estimator sport tabs, mapped to the league keys the admin can hide. */
const ESTIMATOR_SPORT_TABS: { key: string; label: string; league: ManagedSport }[] = [
  { key: CONSTANTS.SPORTS.FOOTBALL, label: 'Football', league: 'NFL' },
  { key: CONSTANTS.SPORTS.BASKETBALL, label: 'Basketball', league: 'NBA' },
  { key: CONSTANTS.SPORTS.HOCKEY, label: 'NHL', league: 'NHL' },
  { key: CONSTANTS.SPORTS.MLB, label: 'MLB', league: 'MLB' },
];

function ProbabilityEstimator({
  setProbability,
  setActiveTab,
  activeSport,
  setActiveSport,
  footballStats,
  setFootballStats,
  basketballStats,
  setBasketballStats,
  hockeyStats,
  setHockeyStats,
  pointSpread,
  setPointSpread,
  totalGoalsLine,
  setTotalGoalsLine,
  calculatedProb,
  setCalculatedProb,
  expectedDiff,
  setExpectedDiff,
  isTeamAHome,
  setIsTeamAHome,
  isAuthenticated,
  authLoading = false,
  onLoginRequired,
  // NEW: Callbacks to store data for bet logging
  setCurrentMatchup,
  setCurrentEstimation,
  mlbInitialFields,
  initialIsOverBet,
  resumeAfterLogin = false,
  onResumeHandled
}: {
  setProbability:(v:string)=>void;
  setActiveTab:(t:string)=>void;
  activeSport: string;
  setActiveSport: (v:string)=>void;
  footballStats: any;
  setFootballStats: (v:any)=>void;
  basketballStats: any;
  setBasketballStats: (v:any)=>void;
  hockeyStats: any;
  setHockeyStats: (v:any)=>void;
  pointSpread: string;
  setPointSpread: (v:string)=>void;
  totalGoalsLine: string;
  setTotalGoalsLine: (v:string)=>void;
  calculatedProb: number|null;
  setCalculatedProb: (v:number|null)=>void;
  expectedDiff: number|null;
  setExpectedDiff: (v:number|null)=>void;
  isTeamAHome: boolean|null;
  setIsTeamAHome: (v:boolean|null)=>void;
  isAuthenticated: boolean;
  authLoading?: boolean;
  onLoginRequired: (ctx?: { isOverBet: boolean }) => void;
  // NEW props
  setCurrentMatchup: (v: MatchupData | null) => void;
  setCurrentEstimation: (v: EstimationData | null) => void;
  mlbInitialFields: MLBFieldState | null;
  initialIsOverBet?: boolean;
  /** True when the user just came back from the sign-in redirect started by this form. */
  resumeAfterLogin?: boolean;
  onResumeHandled?: () => void;
}) {
  const [showFreeCalcModal, setShowFreeCalcModal] = useState(false);
  const [freeCalculationsLeft, setFreeCalculationsLeft] = useState<number | null>(null);
  const [isUpgradeLoading, setIsUpgradeLoading] = useState(false);
  const [isOverBet, setIsOverBet] = useState(initialIsOverBet ?? true); // true = Over, false = Under
  const [calcError, setCalcError] = useState<string | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const resultsRef = React.useRef<HTMLDivElement | null>(null);
  const modalRef = React.useRef<HTMLDivElement | null>(null);

  const isFormValid = useMemo(() => {
    const isHockey = activeSport === CONSTANTS.SPORTS.HOCKEY;
    const current = activeSport === CONSTANTS.SPORTS.FOOTBALL
      ? footballStats
      : activeSport === CONSTANTS.SPORTS.BASKETBALL
        ? basketballStats
        : hockeyStats;
    const requiredFields = Object.entries(current)
      .filter(([key]) => !NON_REQUIRED_STAT_KEYS.has(key))
      .map(([, value]) => value);
    const ok = requiredFields.every(v => v !== '');
    // Hockey uses totalGoalsLine, others use pointSpread
    const hasLine = isHockey ? totalGoalsLine !== '' : pointSpread !== '';
    return ok && hasLine;
  }, [activeSport, footballStats, basketballStats, hockeyStats, pointSpread, totalGoalsLine]);

  const progress = useMemo(() => {
    const isHockey = activeSport === CONSTANTS.SPORTS.HOCKEY;
    const current = activeSport === CONSTANTS.SPORTS.FOOTBALL
      ? footballStats
      : activeSport === CONSTANTS.SPORTS.BASKETBALL
        ? basketballStats
        : hockeyStats;
    const statEntries = Object.entries(current).filter(([key]) => !NON_REQUIRED_STAT_KEYS.has(key));
    const filledFields = statEntries.filter(([, v]) => v !== '').length;
    const totalFields = statEntries.length;
    const hasLine = isHockey ? totalGoalsLine !== '' : pointSpread !== '';
    return {
      stats: filledFields,
      totalStats: totalFields,
      spread: hasLine,
      allComplete: filledFields === totalFields && hasLine
    };
  }, [activeSport, footballStats, basketballStats, hockeyStats, pointSpread, totalGoalsLine]);

  const loadExample = () => {
    if (activeSport === CONSTANTS.SPORTS.FOOTBALL) {
      setFootballStats({
        teamPointsFor: '28.5', opponentPointsFor: '24.2',
        teamPointsAgainst: '21.3', opponentPointsAgainst: '26.8',
        teamOffYards: '395', opponentOffYards: '362',
        teamDefYards: '315', opponentDefYards: '385',
        teamTurnoverDiff: '8', opponentTurnoverDiff: '-3',
        teamAName: 'KC', teamBName: 'BUF'
      });
      setPointSpread('-6.5');
    } else if (activeSport === CONSTANTS.SPORTS.BASKETBALL) {
      setBasketballStats({
        teamPointsFor: '112.5', opponentPointsFor: '108.3',
        teamPointsAgainst: '106.2', opponentPointsAgainst: '110.8',
        teamFgPct: '47.8', opponentFgPct: '45.2',
        teamReboundMargin: '4.2', opponentReboundMargin: '-1.5',
        teamTurnoverMargin: '2.8', opponentTurnoverMargin: '-1.2',
        teamAName: 'Lakers', teamBName: 'Warriors'
      });
      setPointSpread('-4.5');
    } else {
      // Hockey
      setHockeyStats({
        homeXgf60: '2.95', homeXga60: '2.55', homeGsax60: '0.12', homeHdcf60: '12.8',
        homePP: '26.8', homePK: '81.3', homeTimesShorthanded: '2.9',
        awayXgf60: '2.78', awayXga60: '2.72', awayGsax60: '-0.05', awayHdcf60: '11.5',
        awayPP: '28.5', awayPK: '79.8', awayTimesShorthanded: '3.2',
        teamAName: 'COL', teamBName: 'EDM'
      });
      setTotalGoalsLine('5.5');
    }
  };

  const handleCalculate = async () => {
    if (!isAuthenticated) {
      onLoginRequired({ isOverBet });
      return;
    }

    setCalcError(null);
    setIsCalculating(true);

    try {
      let accessResponse: Response;
      try {
        accessResponse = await fetch(`${BACKEND_URL}/api/stripe/calculation-access`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json'
          }
        });
      } catch {
        throw new Error('Unable to reach the server. Check your connection and try again.');
      }

      if (accessResponse.status === 401) {
        onLoginRequired({ isOverBet });
        return;
      }

      if (!accessResponse.ok) {
        throw new Error('Unable to verify calculation access');
      }

      const accessData = await accessResponse.json();

      if (!accessData.allowed) {
        // Out of free calculations: send them to the Core Access payment link.
        await openUpgradeCheckout();
        return;
        throw new Error(accessData.reason || 'Subscription required');
      }

      if (accessData.showPopup) {
        setFreeCalculationsLeft(accessData.remainingCalculations);
        setShowFreeCalcModal(true);
      }

      if (activeSport === CONSTANTS.SPORTS.HOCKEY) {
        // NHL Over/Under via the shared projection engine (utils/nhlProjection,
        // same code as the server): Poisson regulation goals for each side,
        // plus the overtime/shootout goal every tied game gets, so the final
        // total distribution matches how totals are graded.
        const line = parseFloat(totalGoalsLine);
        if (Number.isNaN(line)) throw new Error('Invalid total goals line');

        const projection = calculateNHLProjection({
          home: {
            xGF60: parseFloat(hockeyStats.homeXgf60) || 0,
            xGA60: parseFloat(hockeyStats.homeXga60) || 0,
            GSAx60: parseFloat(hockeyStats.homeGsax60) || 0,
            HDCF60: parseFloat(hockeyStats.homeHdcf60) || 0,
            PP: parseFloat(hockeyStats.homePP) || 0,
            PK: parseFloat(hockeyStats.homePK) || 0,
            timesShorthandedPerGame: parseFloat(hockeyStats.homeTimesShorthanded) || 0,
          },
          away: {
            xGF60: parseFloat(hockeyStats.awayXgf60) || 0,
            xGA60: parseFloat(hockeyStats.awayXga60) || 0,
            GSAx60: parseFloat(hockeyStats.awayGsax60) || 0,
            HDCF60: parseFloat(hockeyStats.awayHdcf60) || 0,
            PP: parseFloat(hockeyStats.awayPP) || 0,
            PK: parseFloat(hockeyStats.awayPK) || 0,
            timesShorthandedPerGame: parseFloat(hockeyStats.awayTimesShorthanded) || 0,
          },
        }, line);

        // Kelly needs the probability among graded outcomes: a push refunds
        // the stake, so it must not count for (or against) either side.
        const graded = projection.overProbability + projection.underProbability;
        const sideProb = isOverBet ? projection.overProbability : projection.underProbability;
        const finalProb = graded > 0 ? (sideProb / graded) * 100 : 50;

        setCalculatedProb(finalProb);
        setExpectedDiff(projection.projectedTotal);
      } else {
        // Football/Basketball spread calculation
        const spread = parseFloat(pointSpread);
        if (Number.isNaN(spread)) throw new Error('Invalid spread');

        // The entered spread is the sportsbook line. NFL uses the model's own
        // projection against it; NBA starts from the line and moves toward the
        // model by the learned marketTrust. Kelly sizes the result.
        const estimate = activeSport === CONSTANTS.SPORTS.FOOTBALL
          ? spreadEstimate('football', footballStats, spread, isTeamAHome)
          : spreadEstimate('basketball', basketballStats, spread, isTeamAHome);

        setCalculatedProb(estimate.probability);
        setExpectedDiff(estimate.predictedMargin);
      }
    } catch (e) {
      console.error(e);
      setCalculatedProb(null);
      setExpectedDiff(null);
      setCalcError(e instanceof Error ? e.message : 'Something went wrong calculating the probability.');
    } finally {
      setIsCalculating(false);
    }
  };

  // Back from the sign-in redirect: finish the calculation the user asked for,
  // so they land on their prediction instead of having to press the button again.
  const resumeHandledRef = React.useRef(false);
  useEffect(() => {
    if (!resumeAfterLogin || authLoading || resumeHandledRef.current) return;
    resumeHandledRef.current = true;
    onResumeHandled?.();
    if (isAuthenticated && isFormValid) {
      handleCalculate();
    }
  }, [resumeAfterLogin, authLoading, isAuthenticated]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (calculatedProb === null || !resultsRef.current) return;
    requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }, [calculatedProb]);

  useEffect(() => {
    if (!showFreeCalcModal || !modalRef.current) return;
    requestAnimationFrame(() => {
      modalRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      modalRef.current?.focus();
    });
  }, [showFreeCalcModal]);

  const handleUpgrade = async () => {
    setIsUpgradeLoading(true);
    try {
      await openUpgradeCheckout();
    } catch (error) {
      console.error(error);
      setIsUpgradeLoading(false);
    }
  };

  const selectedTeamName = useMemo(() => {
    if (activeSport === CONSTANTS.SPORTS.HOCKEY) {
      const home = hockeyStats.teamAName?.trim() || 'Home';
      const away = hockeyStats.teamBName?.trim() || 'Away';
      return `${away} @ ${home}`;
    }
    const current = activeSport === CONSTANTS.SPORTS.FOOTBALL ? footballStats : basketballStats;
    return current.teamAName?.trim() || 'Your Team';
  }, [activeSport, basketballStats, footballStats, hockeyStats]);

  const formattedPredictedSpread = useMemo(() => {
    if (expectedDiff === null) return null;
    // Predicted spread = negated predicted margin
    // If algorithm says Team A loses by 4.5 (margin = -4.5), predicted spread = +4.5
    // If algorithm says Team A wins by 7 (margin = +7), predicted spread = -7.0
    const predictedSpread = -expectedDiff;
    return `${predictedSpread > 0 ? '+' : ''}${predictedSpread.toFixed(1)}`;
  }, [expectedDiff]);

  // Shared decision layer: turn the model probability into a disciplined
  // recommendation (edge vs the standard -110 fair line, bet/pass/no-bet,
  // confidence). Mirrors the backend so every sport reads consistently.
  const decision = useMemo(() => {
    if (calculatedProb === null) return null;
    // Data completeness from optional stat coverage for the active sport.
    const current = activeSport === CONSTANTS.SPORTS.HOCKEY
      ? hockeyStats
      : activeSport === CONSTANTS.SPORTS.FOOTBALL
        ? footballStats
        : basketballStats;
    const statEntries = Object.entries(current).filter(([k]) => k !== 'teamAName' && k !== 'teamBName');
    const filled = statEntries.filter(([, v]) => v !== '' && v !== undefined).length;
    const dataCompleteness = statEntries.length > 0 ? filled / statEntries.length : 1;
    return evaluateDecision({ modelProbabilityPct: calculatedProb, dataCompleteness });
  }, [calculatedProb, activeSport, footballStats, basketballStats, hockeyStats]);

  const decisionRiskFactors = useMemo(() => {
    const risks: string[] = [];
    if (activeSport === CONSTANTS.SPORTS.HOCKEY) {
      risks.push('Goalie confirmation matters: a backup start or hot/cold goalie can swing the total.');
    }
    if (calculatedProb !== null && Math.abs(calculatedProb - 50) < 5) {
      risks.push('Projection is near a coin flip — small input changes can flip the lean.');
    }
    risks.push('Model uses season-long team rates; it does not account for injuries, rest, weather, or late line moves.');
    return risks;
  }, [activeSport, calculatedProb]);

  // UPDATED: Store matchup data when applying to Kelly
  const handleApplyAndSwitch = (prob: number) => {
    setProbability(prob.toFixed(2));

    // Build matchup data for bet logging
    let matchupData: MatchupData;

    if (activeSport === CONSTANTS.SPORTS.HOCKEY) {
      matchupData = {
        sport: 'hockey',
        teamA: {
          name: hockeyStats.teamAName || 'Home Team',
          abbreviation: hockeyStats.teamAName || undefined,
          stats: {
            xgf60: parseFloat(hockeyStats.homeXgf60) || 0,
            xga60: parseFloat(hockeyStats.homeXga60) || 0,
            gsax60: parseFloat(hockeyStats.homeGsax60) || 0,
            hdcf60: parseFloat(hockeyStats.homeHdcf60) || 0
          }
        },
        teamB: {
          name: hockeyStats.teamBName || 'Away Team',
          abbreviation: hockeyStats.teamBName || undefined,
          stats: {
            xgf60: parseFloat(hockeyStats.awayXgf60) || 0,
            xga60: parseFloat(hockeyStats.awayXga60) || 0,
            gsax60: parseFloat(hockeyStats.awayGsax60) || 0,
            hdcf60: parseFloat(hockeyStats.awayHdcf60) || 0
          }
        },
        venue: 'home' // Hockey always shows home/away
      };
    } else {
      const stats = activeSport === CONSTANTS.SPORTS.FOOTBALL ? footballStats : basketballStats;
      matchupData = {
        sport: activeSport as 'football' | 'basketball',
        teamA: {
          name: stats.teamAName || 'Team A',
          abbreviation: stats.teamAName || undefined,
          stats: activeSport === CONSTANTS.SPORTS.FOOTBALL
            ? {
                pointsFor: parseFloat(stats.teamPointsFor) || 0,
                pointsAgainst: parseFloat(stats.teamPointsAgainst) || 0,
                offYards: parseFloat(stats.teamOffYards) || 0,
                defYards: parseFloat(stats.teamDefYards) || 0,
                turnoverDiff: parseFloat(stats.teamTurnoverDiff) || 0
              }
            : {
                pointsFor: parseFloat(stats.teamPointsFor) || 0,
                pointsAgainst: parseFloat(stats.teamPointsAgainst) || 0,
                fgPct: parseFloat(stats.teamFgPct) || 0,
                reboundMargin: parseFloat(stats.teamReboundMargin) || 0,
                turnoverMargin: parseFloat(stats.teamTurnoverMargin) || 0
              }
        },
        teamB: {
          name: stats.teamBName || 'Team B',
          abbreviation: stats.teamBName || undefined,
          stats: activeSport === CONSTANTS.SPORTS.FOOTBALL
            ? {
                pointsFor: parseFloat(stats.opponentPointsFor) || 0,
                pointsAgainst: parseFloat(stats.opponentPointsAgainst) || 0,
                offYards: parseFloat(stats.opponentOffYards) || 0,
                defYards: parseFloat(stats.opponentDefYards) || 0,
                turnoverDiff: parseFloat(stats.opponentTurnoverDiff) || 0
              }
            : {
                pointsFor: parseFloat(stats.opponentPointsFor) || 0,
                pointsAgainst: parseFloat(stats.opponentPointsAgainst) || 0,
                fgPct: parseFloat(stats.opponentFgPct) || 0,
                reboundMargin: parseFloat(stats.opponentReboundMargin) || 0,
                turnoverMargin: parseFloat(stats.opponentTurnoverMargin) || 0
              }
        },
        venue: isTeamAHome === null ? 'neutral' : isTeamAHome ? 'home' : 'away'
      };
    }

    const isTotalBet = activeSport === CONSTANTS.SPORTS.HOCKEY;
    const estimationData: EstimationData = {
      betType: isTotalBet ? 'total' : 'spread',
      totalSide: isTotalBet ? (isOverBet ? 'over' : 'under') : undefined,
      pointSpread: isTotalBet ? parseFloat(totalGoalsLine) : parseFloat(pointSpread),
      calculatedProbability: prob,
      expectedMargin: expectedDiff || undefined
    };

    setCurrentMatchup(matchupData);
    setCurrentEstimation(estimationData);
    setActiveTab(CONSTANTS.TABS.KELLY);
  };

  const handleSwap = () => {
    if (activeSport === CONSTANTS.SPORTS.HOCKEY) {
      // For hockey, swap home and away teams
      setHockeyStats({
        homeXgf60: hockeyStats.awayXgf60,
        homeXga60: hockeyStats.awayXga60,
        homeGsax60: hockeyStats.awayGsax60,
        homeHdcf60: hockeyStats.awayHdcf60,
        homePP: hockeyStats.awayPP,
        homePK: hockeyStats.awayPK,
        homeTimesShorthanded: hockeyStats.awayTimesShorthanded,
        awayXgf60: hockeyStats.homeXgf60,
        awayXga60: hockeyStats.homeXga60,
        awayGsax60: hockeyStats.homeGsax60,
        awayHdcf60: hockeyStats.homeHdcf60,
        awayPP: hockeyStats.homePP,
        awayPK: hockeyStats.homePK,
        awayTimesShorthanded: hockeyStats.homeTimesShorthanded,
        teamAName: hockeyStats.teamBName,
        teamBName: hockeyStats.teamAName,
      });
    } else if (activeSport === CONSTANTS.SPORTS.FOOTBALL) {
      setFootballStats({
        teamPointsFor: footballStats.opponentPointsFor,
        opponentPointsFor: footballStats.teamPointsFor,
        teamPointsAgainst: footballStats.opponentPointsAgainst,
        opponentPointsAgainst: footballStats.teamPointsAgainst,
        teamOffYards: footballStats.opponentOffYards,
        opponentOffYards: footballStats.teamOffYards,
        teamDefYards: footballStats.opponentDefYards,
        opponentDefYards: footballStats.teamDefYards,
        teamTurnoverDiff: footballStats.opponentTurnoverDiff,
        opponentTurnoverDiff: footballStats.teamTurnoverDiff,
        teamAName: footballStats.teamBName,
        teamBName: footballStats.teamAName,
      });
    } else {
      setBasketballStats({
        teamPointsFor: basketballStats.opponentPointsFor,
        opponentPointsFor: basketballStats.teamPointsFor,
        teamPointsAgainst: basketballStats.opponentPointsAgainst,
        opponentPointsAgainst: basketballStats.teamPointsAgainst,
        teamFgPct: basketballStats.opponentFgPct,
        opponentFgPct: basketballStats.teamFgPct,
        teamReboundMargin: basketballStats.opponentReboundMargin,
        opponentReboundMargin: basketballStats.teamReboundMargin,
        teamTurnoverMargin: basketballStats.opponentTurnoverMargin,
        opponentTurnoverMargin: basketballStats.teamTurnoverMargin,
        teamOffRtg: basketballStats.opponentOffRtg,
        teamDefRtg: basketballStats.opponentDefRtg,
        opponentOffRtg: basketballStats.teamOffRtg,
        opponentDefRtg: basketballStats.teamDefRtg,
        teamPace: basketballStats.opponentPace,
        opponentPace: basketballStats.teamPace,
        team3PRate: basketballStats.opponent3PRate,
        opponent3PRate: basketballStats.team3PRate,
        team3PPct: basketballStats.opponent3PPct,
        opponent3PPct: basketballStats.team3PPct,
        teamAName: basketballStats.teamBName,
        teamBName: basketballStats.teamAName,
      });
    }

    if (pointSpread !== '') {
      const currentSpread = parseFloat(pointSpread);
      if (!isNaN(currentSpread)) {
        setPointSpread((-currentSpread).toString());
      }
    }

    if (isTeamAHome !== null) {
      setIsTeamAHome(!isTeamAHome);
    }

    // Auto-flip the result: complement probability and negate margin
    if (calculatedProb !== null) {
      setCalculatedProb(Math.max(1, Math.min(99, 100 - calculatedProb)));
    }
    if (expectedDiff !== null) {
      setExpectedDiff(-expectedDiff);
    }
  };

  const hiddenSports = useHiddenSports();

  const isHockey = activeSport === CONSTANTS.SPORTS.HOCKEY;
  const isMlb = activeSport === CONSTANTS.SPORTS.MLB;
  const nothingEntered = progress.stats === 0 && !progress.spread;

  return (
    <>
      <div className="panel toolbar-panel">
        <Segmented
          label="Sport"
          className="seg-fill"
          value={activeSport}
          onChange={setActiveSport}
          options={ESTIMATOR_SPORT_TABS.filter((t) => !hiddenSports.includes(t.league)).map((t) => ({ value: t.key, label: <><Icon name={t.league} size={18} />{t.league}</>, title: t.label }))}
        />
      </div>

      {isMlb && (
        <Suspense fallback={<div className="panel"><Loading label="Loading the MLB estimator…" rows={5} /></div>}>
          <MLBEstimator
            onUseInKelly={(p)=>{ setProbability(p.toFixed(2)); setActiveTab(CONSTANTS.TABS.KELLY); }}
            initialFields={mlbInitialFields}
          />
        </Suspense>
      )}

      {!isMlb && (
        <div className="tool">
          <div className="panel tool-main">
            <div className="field-row">
              {isHockey ? (
                <Field label="Total goals line" htmlFor="totalGoalsLine" hint="The sportsbook's over/under, e.g. 5.5 or 6.">
                  <input id="totalGoalsLine" type="number" name="totalGoalsLine" value={totalGoalsLine}
                         onChange={(e)=>setTotalGoalsLine(e.target.value)} className="input num input-lg" placeholder="5.5" step="0.5" />
                </Field>
              ) : (
                <Field label="Point spread for your team" htmlFor="pointSpread" hint="Negative means your team is favored: -6.5 needs a win by 7 or more.">
                  <input id="pointSpread" type="number" name="pointSpread" value={pointSpread}
                         onChange={(e)=>setPointSpread(e.target.value)} className="input num input-lg" placeholder="-6.5" step="0.5" />
                </Field>
              )}
              {isHockey ? (
                <Field label="Side">
                  <Segmented label="Over or under" className="seg-fill" value={isOverBet ? 'over' : 'under'} onChange={(v) => setIsOverBet(v === 'over')}
                    options={[{ value: 'over', label: 'Over' }, { value: 'under', label: 'Under' }]} />
                </Field>
              ) : (
                <Field label="Your team plays" hint={`Home advantage is worth about ${NFL_CONSTANTS.homeFieldAdvantage} points in the NFL and ${NBA_CONSTANTS.homeCourtAdvantage} in the NBA.`}>
                  <Segmented
                    label="Venue"
                    className="seg-fill"
                    value={isTeamAHome === null ? 'neutral' : isTeamAHome ? 'home' : 'away'}
                    onChange={(val) => setIsTeamAHome(val === 'neutral' ? null : val === 'home')}
                    options={[{ value: 'home', label: 'Home' }, { value: 'neutral', label: 'Neutral' }, { value: 'away', label: 'Away' }]}
                  />
                </Field>
              )}
            </div>

            <div className="section-head">
              <h2>Season stats</h2>
              <span className="count" role="status">{progress.stats} of {progress.totalStats} filled</span>
            </div>

            <Suspense fallback={<Loading label="Loading the form…" rows={5} />}>
              {activeSport === CONSTANTS.SPORTS.FOOTBALL ? (
                <FootballEstimator
                  stats={footballStats}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setFootballStats({ ...footballStats, [e.target.name]: e.target.value })}
                />
              ) : activeSport === CONSTANTS.SPORTS.BASKETBALL ? (
                <BasketballEstimator
                  stats={basketballStats}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setBasketballStats({ ...basketballStats, teamOffRtg:'',teamDefRtg:'',opponentOffRtg:'',opponentDefRtg:'', [e.target.name]: e.target.value })}
                />
              ) : (
                <HockeyEstimator
                  stats={hockeyStats}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setHockeyStats({ ...hockeyStats, [e.target.name]: e.target.value })}
                />
              )}
            </Suspense>

            <div className="actions">
              <button type="button" className="btn btn-grow" onClick={handleCalculate} disabled={!isFormValid || isCalculating}>
                {isCalculating
                  ? 'Calculating…'
                  : (!authLoading && !isAuthenticated ? 'Sign in to calculate' : 'Calculate probability')}
              </button>
              {!isHockey && (
                <button type="button" className="btn btn-quiet" onClick={handleSwap} title="See the other side"><Icon name="swap" /> Swap teams</button>
              )}
            </div>
            {!isFormValid && (
              <p role="status" className="field-hint">
                {isHockey
                  ? (totalGoalsLine === '' ? 'Enter the total to calculate.' : 'Fill in every stat to calculate.')
                  : (pointSpread === '' ? 'Enter the point spread to calculate.' : 'Fill in every stat to calculate.')}
              </p>
            )}
            {calcError && <p className="alert" role="alert">{calcError}</p>}
          </div>

          <div className="panel tool-side">
            {calculatedProb === null ? (
              isCalculating ? <Loading label="Running the model…" rows={4} /> : (
                <StateMessage
                  title={nothingEntered ? 'No game loaded' : isFormValid ? 'Ready to price' : 'Almost there'}
                  action={nothingEntered && <>
                    <button type="button" className="btn" onClick={() => setActiveTab(CONSTANTS.TABS.DAILY_GAMES)}>Pick from today's games</button>
                    <button type="button" className="btn btn-quiet" onClick={loadExample}>Load example</button>
                  </>}
                >
                  <p>{nothingEntered
                    ? `Tap a game on today's slate to fill everything in, or enter the ${isHockey ? 'total' : 'spread'} and both teams' stats by hand.`
                    : 'The probability, the edge against a standard -110 price and the model\'s confidence show up here.'}</p>
                </StateMessage>
              )
            ) : (
              <div ref={resultsRef} className="result" role="status" aria-live="polite">
                <h2>{selectedTeamName}</h2>
                <Bib
                  muted={decision?.recommendation !== 'bet'}
                  label={isHockey ? `Chance the total goes ${isOverBet ? 'over' : 'under'} ${totalGoalsLine}` : `Chance to cover${pointSpread !== '' ? ` ${Number(pointSpread) > 0 ? '+' : ''}${pointSpread}` : ''}`}
                  value={<AnimatedNumber value={calculatedProb} format={(n) => `${n.toFixed(2)}%`} />}
                  note={formattedPredictedSpread !== null && (isHockey
                    ? `Projected total ${expectedDiff?.toFixed(2)} goals`
                    : `Projected spread ${formattedPredictedSpread} pts`)}
                />
                {decision && (
                  <Suspense fallback={null}>
                    <DecisionPanel decision={decision} riskFactors={decisionRiskFactors} />
                  </Suspense>
                )}
                <button type="button" className="btn btn-block" onClick={()=>handleApplyAndSwitch(calculatedProb!)}>
                  Use in Kelly Calculator <Icon name="arrow" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {showFreeCalcModal && (
        <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="free-calc-title">
          <div className="modal modal-small" tabIndex={-1} ref={modalRef}>
            <Bib label="Free plan" value={freeCalculationsLeft ?? 0} note="free calculations left this month" />
            <h2 id="free-calc-title">Want unlimited?</h2>
            <p>Core Access gives you unlimited calculations.</p>
            <div className="actions">
              <button type="button" className="btn btn-grow" onClick={handleUpgrade} disabled={isUpgradeLoading}>
                {isUpgradeLoading ? 'Redirecting…' : 'Upgrade to Core Access'}
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setShowFreeCalcModal(false)}>Continue free</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ============================== Kelly Calculator =========================== */
const calculateImpliedProbability = (americanOdds: string): number | null => {
  const odds = parseFloat(americanOdds);
  if (isNaN(odds)) return null;
  if (odds < 0) {
    return (-odds) / (-odds + 100) * 100;
  }
  return 100 / (odds + 100) * 100;
};

type HistoryEntry = { bankroll:string; odds:string; probability:string; stake:number; timestamp:number };

const DEFAULT_BANKROLL = '1000.00';

function KellyCalculator({
  probability,
  setProbability,
  // NEW: Props for bet logging
  isAuthenticated,
  matchupData,
  estimationData,
  onLoginRequired,
  onPickGame,
  bankrollRefreshTrigger
}: {
  probability: string;
  setProbability: (v: string) => void;
  isAuthenticated: boolean;
  matchupData: MatchupData | null;
  estimationData: EstimationData | null;
  onLoginRequired: () => void;
  onPickGame: () => void;
  bankrollRefreshTrigger?: number;
}) {
  const [bankroll, setBankroll] = useState(DEFAULT_BANKROLL);
  const [savedBankroll, setSavedBankroll] = useState(DEFAULT_BANKROLL); // Track saved value
  const [isSavingBankroll, setIsSavingBankroll] = useState(false);
  const [bankrollNotice, setBankrollNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [odds, setOdds] = useState(() => {
    try { return localStorage.getItem('kelly-odds') ?? '-110'; } catch { return '-110'; }
  });
  const [fraction, setFraction] = useState(() => {
    try { return localStorage.getItem('kelly-fraction') ?? '1'; } catch { return '1'; }
  });
  const [explanation, setExplanation] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  // Check if bankroll has been manually changed
  const hasBankrollChanged = bankroll !== savedBankroll;

  // Load persisted bankroll on mount
  useEffect(() => {
    const storedBankroll = localStorage.getItem('kelly-bankroll');
    if (storedBankroll !== null) {
      setBankroll(storedBankroll);
      setSavedBankroll(storedBankroll);
    }
  }, []);

  // Persist bankroll changes without interfering with typing (debounced)
  useEffect(() => {
    const handle = setTimeout(() => {
      localStorage.setItem('kelly-bankroll', bankroll);
    }, 500);

    return () => clearTimeout(handle);
  }, [bankroll]);

  // Persist odds and Kelly fraction so they survive an app resume / reload
  useEffect(() => {
    const handle = setTimeout(() => {
      try {
        localStorage.setItem('kelly-odds', odds);
        localStorage.setItem('kelly-fraction', fraction);
      } catch {}
    }, 500);

    return () => clearTimeout(handle);
  }, [odds, fraction]);

  const validation = useMemo(() => {
    const numBankroll = parseFloat(bankroll);
    const americanOdds = parseFloat(odds);
    const numProbability = parseFloat(probability);

    return {
      bankroll: bankroll === '' ? null : (numBankroll > 0),
      odds: odds === '' ? null : (americanOdds <= -100 || americanOdds >= 100),
      probability: probability === '' ? null : (numProbability > 0 && numProbability < 100)
    };
  }, [bankroll, odds, probability]);

  const { stake, stakePercentage, hasValue } = useMemo(() => {
    const numBankroll = parseFloat(bankroll);
    const americanOdds = parseFloat(odds);
    const numProbability = parseFloat(probability) / 100;
    const numFraction = parseFloat(fraction);

    if (isNaN(numBankroll) || numBankroll <= 0 ||
        isNaN(americanOdds) || (americanOdds > -100 && americanOdds < 100) ||
        isNaN(numProbability) || numProbability <= 0 || numProbability >= 1) {
      return { stake:0, stakePercentage:0, hasValue:false };
    }
    const decimalOdds = americanOdds > 0 ? (americanOdds/100)+1 : (100/Math.abs(americanOdds))+1;
    const b = decimalOdds - 1;
    const k = ((b * numProbability) - (1 - numProbability)) / b;
    if (k <= 0) return { stake:0, stakePercentage:0, hasValue:false };
    const calculatedStake = numBankroll * k * numFraction;
    const calculatedPercentage = k*100*numFraction;
    return {
      stake: calculatedStake,
      stakePercentage: calculatedPercentage,
      hasValue:true
    };
  }, [bankroll, odds, probability, fraction]);

  const { impliedProb, edge } = useMemo(() => {
    const implied = calculateImpliedProbability(odds);
    const userProb = parseFloat(probability);

    if (!implied || isNaN(userProb)) return { impliedProb: null, edge: null };

    const currentEdge = userProb - implied;

    return {
      impliedProb: implied,
      edge: currentEdge
    };
  }, [odds, probability]);

  useEffect(() => {
    if (hasValue && stake > 0) {
      const newEntry: HistoryEntry = {
        bankroll, odds, probability, stake, timestamp: Date.now()
      };
      setHistory(prev => [newEntry, ...prev.slice(0, 4)]);
    }
  }, [stake, hasValue, bankroll, odds, probability]);

  const handleBankrollChange = (value: string) => {
    setBankrollNotice(null);
    setBankroll(value);
  };

  // Function to fetch bankroll from backend
  const fetchBankroll = async () => {
    if (!isAuthenticated) return;

    try {
      const response = await fetch(`${BACKEND_URL}/auth/bankroll`, {
        credentials: 'include'
      });

      if (response.ok) {
        const data = await response.json();
        if (data.bankroll !== undefined) {
          const bankrollValue = formatBankrollValue(data.bankroll);
          setBankroll(bankrollValue);
          setSavedBankroll(bankrollValue); // Also update saved value
        } else {
          setBankroll(DEFAULT_BANKROLL);
          setSavedBankroll(DEFAULT_BANKROLL);
        }
      }
    } catch (error) {
      console.error('Failed to fetch bankroll:', error);
    }
  };

  // Fetch bankroll when authenticated or when refresh is triggered
  useEffect(() => {
    fetchBankroll();
  }, [isAuthenticated, bankrollRefreshTrigger]);

  useEffect(() => {
    if (!probability) return;
    const getExplanation = async () => {
      setIsGenerating(true); setExplanation('');
      try {
        const systemInstruction =
          'You are a sharp sports-betting analyst writing a 2-sentence note on one specific bet. ' +
          'Name the actual pick and matchup when given. Use the concrete numbers provided (model win probability vs. the ' +
          'sportsbook\'s implied probability, the edge in points, the projected margin or total, the stake and Kelly fraction) ' +
          'and say what would make the bet go wrong. No hype, no clichés like "money on the table" or "soft market", ' +
          'no guarantees. Reply as JSON: {"insight": "<your two sentences>"}.';
        const betLine = matchupData && estimationData
          ? `Bet: ${describePick(matchupData, estimationData)} (${betSportLabel(matchupData.sport)}, ${describeMatchup(matchupData)}).` +
            (estimationData.expectedMargin !== undefined
              ? ` Model projection: ${estimationData.betType === 'total' ? 'total' : `${matchupData.teamA.name} margin`} ${estimationData.expectedMargin.toFixed(1)}.`
              : '')
          : 'No specific game attached; this is a manual calculation.';
        const numbers = `American odds ${odds} (implied ${impliedProb !== null ? impliedProb.toFixed(1) : '?'}%), model win probability ${probability}%, ` +
          `edge ${edge !== null ? edge.toFixed(1) : '?'} points, bankroll ${formatCurrency(bankroll)}, Kelly fraction ${fraction}x.`;
        const userPrompt = hasValue
          ? `${betLine} ${numbers} Recommended stake: ${formatCurrency(stake)} (${stakePercentage.toFixed(2)}% of bankroll). Explain why this size fits this bet and the main risk.`
          : `${betLine} ${numbers} Kelly says there is no value. Explain briefly why passing is right here.`;
        const response = await fetchFromApi(userPrompt, systemInstruction);
        setExplanation(extractInsightText(response.text) || "Couldn't load the analysis.");
      } catch (e:any) {
        setExplanation(e?.message || "Couldn't load the analysis.");
      } finally { setIsGenerating(false); }
    };
    const t = setTimeout(getExplanation, 500);
    return () => clearTimeout(t);
  }, [stake, stakePercentage, hasValue, bankroll, odds, probability, fraction, matchupData, estimationData]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadHistoryItem = (item: HistoryEntry) => {
    setBankroll(formatBankrollValue(item.bankroll));
    setOdds(item.odds);
    setProbability(item.probability);
  };

  // Save bankroll to backend when user clicks Save button
  const handleSaveBankroll = async () => {
    const numBankroll = parseFloat(bankroll);
    if (isNaN(numBankroll) || numBankroll < 0) {
      setBankrollNotice({ ok: false, text: 'Enter a bankroll above $0.' });
      return;
    }

    setIsSavingBankroll(true);
    setBankrollNotice(null);
    try {
      const response = await fetch(`${BACKEND_URL}/auth/bankroll`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ bankroll: numBankroll })
      });

      if (response.ok) {
        setSavedBankroll(bankroll); // Update saved value
        setBankrollNotice({ ok: true, text: `Bankroll saved as ${formatCurrency(numBankroll)}.` });
      } else {
        setBankrollNotice({ ok: false, text: "Couldn't save your bankroll. Try again." });
      }
    } catch (error) {
      console.error('Failed to save bankroll:', error);
      setBankrollNotice({ ok: false, text: "Couldn't save your bankroll. Try again." });
    } finally {
      setIsSavingBankroll(false);
    }
  };

  // Check if we have complete data for bet logging
  const canLogBet = hasValue && matchupData && estimationData;

  const pick = matchupData && estimationData ? describePick(matchupData, estimationData) : null;

  return (
    <div className="tool kelly">
      <div className="panel tool-side kelly-result" aria-live="polite">
        {pick ? (
          <div className="ticket" aria-label="Bet being sized">
            <span className="ticket-sport"><Icon name={betSportLabel(matchupData!.sport)} size={18} />{betSportLabel(matchupData!.sport)}</span>
            <strong>{pick}</strong>
            <span>{describeMatchup(matchupData!)}</span>
          </div>
        ) : (
          <div className="ticket ticket-empty" aria-label="No game selected">
            <strong>No game attached</strong>
            <span>You can size any bet by hand. To log it, start from a game.</span>
            <button type="button" className="link-btn" onClick={onPickGame}>Pick a game <Icon name="arrow" size={16} /></button>
          </div>
        )}

        {hasValue ? (
          <Bib
            className="bib-big"
            label="Stake"
            value={<AnimatedNumber value={stake} format={formatCurrency} />}
            note={`${stakePercentage.toFixed(2)}% of bankroll`}
          />
        ) : (
          <Bib
            muted
            className="bib-big"
            label="Stake"
            value="$0"
            note={validation.bankroll && validation.odds && validation.probability ? 'No edge at these odds. Pass.' : 'Fill in bankroll, odds and probability.'}
          />
        )}

        {impliedProb !== null && edge !== null && (
          <div className="edge-read">
            <div className="edge-read-head"><span>Your edge</span><b className={`num ${edge > 0 ? 'pos' : 'neg'}`}>{edge > 0 ? '+' : ''}{edge.toFixed(1)}%</b></div>
            <EdgeLane model={parseFloat(probability)} market={impliedProb} modelLabel="You" marketLabel="Odds imply" />
          </div>
        )}

        {canLogBet && (
          <LogBetButton
            sport={matchupData!.sport}
            teamA={matchupData!.teamA}
            teamB={matchupData!.teamB}
            venue={matchupData!.venue}
            pointSpread={estimationData!.pointSpread}
            betType={estimationData!.betType}
            totalSide={estimationData!.totalSide}
            calculatedProbability={estimationData!.calculatedProbability}
            expectedMargin={estimationData!.expectedMargin}
            impliedProbability={impliedProb || undefined}
            edge={edge || undefined}
            bankroll={parseFloat(bankroll)}
            americanOdds={parseFloat(odds)}
            kellyFraction={parseFloat(fraction)}
            recommendedStake={stake}
            stakePercentage={stakePercentage}
            isAuthenticated={isAuthenticated}
            onLoginRequired={onLoginRequired}
            onBankrollUpdate={fetchBankroll}
          />
        )}
        {!canLogBet && hasValue && !isAuthenticated && (
          <button type="button" className="btn btn-block" onClick={onLoginRequired}><Icon name="lock" /> Sign in to log bets</button>
        )}
      </div>

      <div className="tool-main stack">
        <div className="panel">
          <div className="field-row">
            <Field
              label="Bankroll"
              htmlFor="bankroll"
              error={validation.bankroll === false ? 'Bankroll must be positive.' : bankrollNotice && !bankrollNotice.ok ? bankrollNotice.text : undefined}
              hint={bankrollNotice?.ok ? <span role="status">{bankrollNotice.text}</span> : !isAuthenticated ? 'Sign in to save your bankroll.' : 'Money set aside for betting.'}
            >
              <div className="input-with-action">
                <input id="bankroll" type="text" inputMode="decimal" className="input num input-lg" aria-invalid={validation.bankroll === false}
                  value={bankroll} onChange={(e)=>handleBankrollChange(e.target.value)} placeholder="1000" />
                {isAuthenticated && hasBankrollChanged && (
                  <button type="button" className="btn" onClick={handleSaveBankroll} disabled={isSavingBankroll || validation.bankroll === false}>
                    {isSavingBankroll ? 'Saving…' : 'Save'}
                  </button>
                )}
              </div>
            </Field>

            <Field label="American odds" htmlFor="odds" error={validation.odds === false ? 'Use -100 or lower, or +100 or higher.' : undefined} hint="Favorites are negative (-110), underdogs positive (+150).">
              <input id="odds" type="number" className="input num input-lg" aria-invalid={validation.odds === false}
                value={odds} onChange={(e)=>setOdds(e.target.value)} placeholder="-110" />
            </Field>
          </div>

          <Field label="Win probability" htmlFor="probability" error={validation.probability === false ? 'Probability must be between 0 and 100.' : undefined} hint="Your estimated chance this bet wins.">
            <div className="prob-input">
              <span className="input-suffix"><input id="probability" type="number" className="input num input-lg" aria-invalid={validation.probability === false}
                value={probability} onChange={(e)=>setProbability(e.target.value)} min="0" max="100" step="0.1" /><i aria-hidden="true">%</i></span>
              <input type="range" aria-label="Win probability slider" min="0" max="100" value={probability} step="0.1" className="range" style={{ ['--at' as any]: `${Math.max(0, Math.min(100, parseFloat(probability) || 0))}%` }} onChange={(e)=>setProbability(e.target.value)} />
            </div>
          </Field>

          <Field label="Kelly fraction" hint="Half Kelly cuts the swings a lot for a small cost in growth.">
            <Segmented label="Kelly fraction" className="seg-fill" value={fraction} onChange={setFraction}
              options={[{ value: '1', label: 'Full' }, { value: '0.5', label: 'Half' }, { value: '0.25', label: 'Quarter' }]} />
          </Field>
        </div>

        <div className="panel insight">
          <h2>Analyst's insight</h2>
          {isGenerating ? <Loading label="Reading the numbers…" rows={2} /> : explanation ? <p>{explanation}</p> : <p className="muted">Enter a probability to get a short read on this bet.</p>}
        </div>

        {history.length > 0 && (
          <div className="panel">
            <div className="section-head">
              <h2>Recent calculations</h2>
              <button type="button" className="btn btn-quiet btn-sm" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)}>
                {showHistory ? 'Hide' : 'Show'}
              </button>
            </div>
            {showHistory && (
              <ul className="rows">
                {history.map((item) => (
                  <li key={item.timestamp}>
                    <button type="button" className="row-btn" onClick={() => loadHistoryItem(item)}>
                      <b className="num">{formatCurrency(item.stake)}</b>
                      <span>{formatCurrency(item.bankroll)} bankroll, odds {item.odds}, {item.probability}%</span>
                      <span className="row-action">Load</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
/* ================================== App =================================== */
// Snapshot of the Probability Estimator taken right before a sign-in redirect,
// so the user returns to the same game, inputs and scroll position.
const PENDING_ESTIMATOR_KEY = 'betgistics-pending-estimator';
const PENDING_ESTIMATOR_MAX_AGE_MS = 30 * 60 * 1000;

type PendingEstimatorState = {
  ts: number;
  activeTab: string;
  activeSport: string;
  footballStats: typeof initialFootballState;
  basketballStats: typeof initialBasketballState;
  hockeyStats: typeof initialHockeyState;
  pointSpread: string;
  totalGoalsLine: string;
  isTeamAHome: boolean | null;
  isOverBet: boolean;
  mlbPrefill: MLBFieldState | null;
  scrollY: number;
};

function readPendingEstimatorState(): PendingEstimatorState | null {
  try {
    const raw = localStorage.getItem(PENDING_ESTIMATOR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingEstimatorState;
    if (!parsed || typeof parsed.ts !== 'number' || Date.now() - parsed.ts > PENDING_ESTIMATOR_MAX_AGE_MS) {
      localStorage.removeItem(PENDING_ESTIMATOR_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function clearPendingEstimatorState() {
  try { localStorage.removeItem(PENDING_ESTIMATOR_KEY); } catch {}
}

function App() {
  // If the user was sent to sign in from the estimator, pick up exactly where they left off.
  const [pendingRestore, setPendingRestore] = useState<PendingEstimatorState | null>(() => readPendingEstimatorState());

  // Restore the last-viewed tab so resuming the app (mobile WebViews and
  // browser tabs reload on resume) lands the user back where they were.
  const [activeTab, setActiveTab] = useState<string>(() => {
    if (pendingRestore) return pendingRestore.activeTab;
    try {
      const saved = localStorage.getItem('betgistics-active-tab');
      if (saved && Object.values(CONSTANTS.TABS).includes(saved as any)) return saved;
    } catch {}
    return CONSTANTS.TABS.PREDICTIONS;
  });
  const [probability, setProbability] = useState(() => {
    try { return localStorage.getItem('kelly-probability') ?? '60'; } catch { return '60'; }
  });

  const [theme, setTheme] = useState<ThemeKey>('midnight');

  // Probability estimator state
  const [activeSport, setActiveSport] = useState<string>(pendingRestore?.activeSport ?? CONSTANTS.SPORTS.FOOTBALL);
  const hiddenSports = useHiddenSports();

  // Respect admin-hidden sports: move the estimator off a hidden sport, and
  // leave the Walters (college football) tab if CFB is hidden.
  useEffect(() => {
    const visible = ESTIMATOR_SPORT_TABS.filter((t) => !hiddenSports.includes(t.league));
    if (visible.length && !visible.some((t) => t.key === activeSport)) {
      setActiveSport(visible[0].key);
    }
    if (hiddenSports.includes('CFB') && activeTab === CONSTANTS.TABS.WALTERS) {
      setActiveTab(CONSTANTS.TABS.PREDICTIONS);
    }
  }, [hiddenSports]); // eslint-disable-line react-hooks/exhaustive-deps
  const [footballStats, setFootballStats] = useState(() => ({ ...initialFootballState, ...(pendingRestore?.footballStats ?? {}) }));
  const [basketballStats, setBasketballStats] = useState(() => ({ ...initialBasketballState, ...(pendingRestore?.basketballStats ?? {}) }));
  const [hockeyStats, setHockeyStats] = useState(() => ({ ...initialHockeyState, ...(pendingRestore?.hockeyStats ?? {}) }));
  const [pointSpread, setPointSpread] = useState<string>(pendingRestore?.pointSpread ?? '');
  const [totalGoalsLine, setTotalGoalsLine] = useState<string>(pendingRestore?.totalGoalsLine ?? '');
  const [calculatedProb, setCalculatedProb] = useState<number|null>(null);
  const [expectedDiff, setExpectedDiff] = useState<number|null>(null);
  const [isTeamAHome, setIsTeamAHome] = useState<boolean | null>(pendingRestore?.isTeamAHome ?? null);
  // Pre-fill payload for the MLB estimator when a "Today's Games" card is tapped.
  const [mlbPrefill, setMlbPrefill] = useState<MLBFieldState | null>(pendingRestore?.mlbPrefill ?? null);
  // Pre-fill payload for the Walters Protocol when a college football card is tapped.
  const [waltersPrefill, setWaltersPrefill] = useState<WaltersPrefill | null>(null);

  // Authentication state
  const [authUser, setAuthUser] = useState<{name: string; email: string; avatar: string} | null>(null);
  // Admin gate (media uploads etc.). Authoritative value comes from the
  // backend /auth/status; the email fallback keeps it correct if the frontend
  // is ever deployed ahead of the backend.
  const [isAdmin, setIsAdmin] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);

  // Documentation visibility
  const [isDocOpen, setIsDocOpen] = useState(false);

  useEffect(() => {
    const savedTheme = (localStorage.getItem('betgistics-theme') as ThemeKey | null);
    if (savedTheme && THEME_OPTIONS.some((option) => option.key === savedTheme)) {
      setTheme(savedTheme);
    }
  }, []);

  const activeTabContentRef = React.useRef<HTMLElement | null>(null);

  const handleTabChange = (tab: string) => {
    if (tab === activeTab) window.scrollTo(0, 0);
    setActiveTab(tab);
  };

  // Every page opens at its title, however it was reached. The first render is
  // skipped so returning from sign-in keeps its restored position.
  const lastTabRef = React.useRef(activeTab);
  React.useLayoutEffect(() => {
    if (lastTabRef.current === activeTab) return;
    lastTabRef.current = activeTab;
    window.scrollTo(0, 0);
  }, [activeTab]);

  const toggleGuide = () => {
    setIsDocOpen((open) => !open);
    if (!isDocOpen) {
      requestAnimationFrame(() => document.getElementById('app-documentation')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  };

  // Initialize native bridge for Android app
  useEffect(() => {
    initializeNativeBridge();

    // Handle Android back button
    const backHandler = onBackButton(() => {
      if (activeTab !== CONSTANTS.TABS.KELLY) {
        setActiveTab(CONSTANTS.TABS.KELLY);
      }
    });

    // Monitor network connectivity
    const networkHandler = onNetworkChange((status) => {
      if (!status.connected) {
        showToast('No internet connection. Some features may be unavailable.', 'long');
      }
    });

    return () => {
      backHandler.remove();
      networkHandler.remove();
    };
  }, [activeTab]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    localStorage.setItem('betgistics-theme', theme);
    // Browser chrome follows the kit.
    const kit = THEME_OPTIONS.find((option) => option.key === theme);
    if (kit) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', kit.field);
  }, [theme]);

  // Persist the active tab and win-probability so they survive an app
  // resume / reload without forcing the user to start over.
  useEffect(() => {
    try { localStorage.setItem('betgistics-active-tab', activeTab); } catch {}
  }, [activeTab]);

  useEffect(() => {
    const handle = setTimeout(() => {
      try { localStorage.setItem('kelly-probability', probability); } catch {}
    }, 500);
    return () => clearTimeout(handle);
  }, [probability]);

  // NEW: State for bet logging data flow
  const [currentMatchup, setCurrentMatchup] = useState<MatchupData | null>(null);
  const [currentEstimation, setCurrentEstimation] = useState<EstimationData | null>(null);

  // Bankroll refresh trigger - increment to force refresh
  const [bankrollRefreshTrigger, setBankrollRefreshTrigger] = useState(0);

  // Check authentication status on mount
  useEffect(() => {
    async function checkAuth() {
      try {
        const response = await fetch(`${BACKEND_URL}/auth/status`, {
          credentials: 'include'
        });
        if (response.ok) {
          const data = await response.json();
          if (data.authenticated && data.user) {
            setAuthUser(data.user);
            const adminByEmail = (data.user.email || '').trim().toLowerCase() === 'cartercedrick35@gmail.com';
            setIsAdmin(Boolean(data.isAdmin) || adminByEmail);
          }
        }
      } catch (error) {
        console.error('Auth check failed:', error);
      } finally {
        setAuthLoading(false);
      }
    }
    checkAuth();
  }, []);

  // Demo Popover functionality
  useEffect(() => {
    const VIDEO_ID = "A6RZpBjjIns";

    const btn = document.getElementById("demoPopoverBtn");
    const popover = document.getElementById("demoPopover");
    const closeBtn = document.getElementById("demoPopoverClose");
    const iframe = document.getElementById("demoPopoverIframe") as HTMLIFrameElement | null;

    if (!btn || !popover || !closeBtn || !iframe) return;

    function setPopoverPosition() {
      if (!btn || !popover) return;
      const r = btn.getBoundingClientRect();
      const scrollX = window.scrollX || window.pageXOffset;
      const scrollY = window.scrollY || window.pageYOffset;

      // Left aligned to button, but keep on-screen
      const desiredLeft = r.left + scrollX;
      const maxLeft = scrollX + document.documentElement.clientWidth - popover.offsetWidth - 12;
      const left = Math.max(scrollX + 12, Math.min(desiredLeft, maxLeft));

      // Position above the button
      const top = r.top + scrollY - popover.offsetHeight - 10;

      popover.style.left = `${left}px`;
      popover.style.top = `${top}px`;
    }

    function openPopover(pushUrl = true) {
      if (!popover || !iframe) return;
      popover.classList.add("is-open");
      popover.setAttribute("aria-hidden", "false");

      setPopoverPosition();

      // load video only when open
      iframe.src = `https://www.youtube.com/embed/${VIDEO_ID}`;

      // set shareable URL: ?demo=1
      if (pushUrl) {
        const url = new URL(window.location.href);
        url.searchParams.set("demo", "1");
        history.pushState({ demo: true }, "", url.toString());
      }
    }

    function closePopover(pushUrl = true) {
      if (!popover || !iframe) return;
      popover.classList.remove("is-open");
      popover.setAttribute("aria-hidden", "true");

      // stop playback
      iframe.src = "";

      // remove param
      if (pushUrl) {
        const url = new URL(window.location.href);
        url.searchParams.delete("demo");
        history.pushState({ demo: false }, "", url.toString());
      }
    }

    const handleBtnClick = () => {
      if (!popover) return;
      const isOpen = popover.classList.contains("is-open");
      if (isOpen) closePopover(true);
      else openPopover(true);
    };

    const handleCloseClick = () => closePopover(true);

    const handleDocumentClick = (e: MouseEvent) => {
      if (!popover || !btn) return;
      if (!popover.classList.contains("is-open")) return;
      if (popover.contains(e.target as Node) || btn.contains(e.target as Node)) return;
      closePopover(true);
    };

    const handleKeydown = (e: KeyboardEvent) => {
      if (!popover) return;
      if (e.key === "Escape" && popover.classList.contains("is-open")) closePopover(true);
    };

    const handleResize = () => {
      if (!popover) return;
      if (popover.classList.contains("is-open")) setPopoverPosition();
    };

    const handleScroll = () => {
      if (!popover) return;
      if (popover.classList.contains("is-open")) setPopoverPosition();
    };

    const handlePopstate = () => {
      if (!popover) return;
      const url = new URL(window.location.href);
      const shouldOpen = url.searchParams.get("demo") === "1";
      const isOpen = popover.classList.contains("is-open");

      if (shouldOpen && !isOpen) openPopover(false);
      if (!shouldOpen && isOpen) closePopover(false);
    };

    // auto-open if page loads with ?demo=1
    const url = new URL(window.location.href);
    if (url.searchParams.get("demo") === "1") openPopover(false);

    // Add event listeners
    btn.addEventListener("click", handleBtnClick);
    closeBtn.addEventListener("click", handleCloseClick);
    document.addEventListener("click", handleDocumentClick);
    window.addEventListener("keydown", handleKeydown);
    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", handleScroll, { passive: true } as any);
    window.addEventListener("popstate", handlePopstate);

    // Cleanup
    return () => {
      btn.removeEventListener("click", handleBtnClick);
      closeBtn.removeEventListener("click", handleCloseClick);
      document.removeEventListener("click", handleDocumentClick);
      window.removeEventListener("keydown", handleKeydown);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("popstate", handlePopstate);
    };
  }, []);

  // Authentication handlers
  const handleGoogleLogin = () => {
    window.location.href = `${BACKEND_URL}/auth/google`;
  };

  const handleLogout = () => {
    window.location.href = `${BACKEND_URL}/auth/logout`;
  };

  // Handler for a tapped "Today's Games" card: drop the matchup straight into the
  // Probability Estimator with the line pre-filled (spread for NBA/NFL, total for
  // NHL, over/under for MLB) and the team stats that drive the projection.
  // College football opens the Walters Protocol instead.
  const handleDailyGameSelect = (selection: DailyGameSelection) => {
    if (selection.sport === 'CFB') {
      setWaltersPrefill(selection.walters);
      setActiveTab(CONSTANTS.TABS.WALTERS);
      return;
    }
    switch (selection.sport) {
      case 'NBA':
        setBasketballStats({ ...initialBasketballState, ...cleanPrefill(selection.basketball) });
        setPointSpread(cleanNumericString(selection.spread));
        setIsTeamAHome(selection.isTeamAHome);
        setCalculatedProb(null);
        setExpectedDiff(null);
        setActiveSport(CONSTANTS.SPORTS.BASKETBALL);
        break;
      case 'NFL':
        setFootballStats({ ...initialFootballState, ...cleanPrefill(selection.football) });
        setPointSpread(cleanNumericString(selection.spread));
        setIsTeamAHome(selection.isTeamAHome);
        setCalculatedProb(null);
        setExpectedDiff(null);
        setActiveSport(CONSTANTS.SPORTS.FOOTBALL);
        break;
      case 'NHL':
        setHockeyStats({ ...initialHockeyState, ...cleanPrefill(selection.hockey) });
        setTotalGoalsLine(cleanNumericString(selection.totalGoalsLine));
        setCalculatedProb(null);
        setExpectedDiff(null);
        setActiveSport(CONSTANTS.SPORTS.HOCKEY);
        break;
      case 'MLB':
        setMlbPrefill(cleanPrefill(selection.mlb));
        setActiveSport(CONSTANTS.SPORTS.MLB);
        break;
    }
    setActiveTab(CONSTANTS.TABS.ESTIMATOR);
  };

  // Handler for Walters Protocol to apply to Kelly Calculator
  const handleWaltersApplyToKelly = (probability: number, matchupData: any, estimationData: any) => {
    setProbability(probability.toFixed(2));
    setCurrentMatchup(matchupData);
    setCurrentEstimation(estimationData);
    setActiveTab(CONSTANTS.TABS.KELLY);
  };

  // Login redirect handler
  const handleLoginRequired = () => {
    window.location.href = `${BACKEND_URL}/auth/google`;
  };

  // Login from the Probability Estimator: remember the game, inputs and scroll
  // position so the user comes back to exactly where they pressed the button.
  const handleEstimatorLoginRequired = (ctx?: { isOverBet: boolean }) => {
    const snapshot: PendingEstimatorState = {
      ts: Date.now(),
      activeTab,
      activeSport,
      footballStats,
      basketballStats,
      hockeyStats,
      pointSpread,
      totalGoalsLine,
      isTeamAHome,
      isOverBet: ctx?.isOverBet ?? true,
      mlbPrefill,
      scrollY: window.scrollY || window.pageYOffset || 0,
    };
    try { localStorage.setItem(PENDING_ESTIMATOR_KEY, JSON.stringify(snapshot)); } catch {}
    handleLoginRequired();
  };

  // After coming back, put the user back at the same scroll position.
  useEffect(() => {
    if (!pendingRestore) return;
    const y = pendingRestore.scrollY;
    let tries = 0;
    const restore = () => {
      window.scrollTo(0, y);
      // Lazy content can still be growing; retry briefly until the position sticks.
      if (Math.abs(window.scrollY - y) > 4 && tries++ < 20) setTimeout(restore, 100);
    };
    requestAnimationFrame(restore);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Get SEO config based on active tab
  const getSEOForTab = () => {
    switch (activeTab) {
      case CONSTANTS.TABS.PREDICTIONS:
        return {title:"Matchup Lab",description:"Build any NBA, NFL, MLB or NHL matchup, see the stats-driven projection, and bet with a disciplined, edge-first method.",canonical:"https://betgistics.com/#predictions"};
      case CONSTANTS.TABS.KELLY:
        return SEO_CONFIG.kelly;
      case CONSTANTS.TABS.ESTIMATOR:
        return SEO_CONFIG.estimator;
      case CONSTANTS.TABS.WALTERS:
        return SEO_CONFIG.walters;
      case CONSTANTS.TABS.DAILY_GAMES:
        return SEO_CONFIG.sports_matchup;
      case CONSTANTS.TABS.BET_HISTORY:
        return SEO_CONFIG.bet_history;
      case CONSTANTS.TABS.STATS:
        return SEO_CONFIG.stats;
      case CONSTANTS.TABS.MEDIA:
        return SEO_CONFIG.media;
      case CONSTANTS.TABS.ACCOUNT:
        return SEO_CONFIG.account;
      case CONSTANTS.TABS.PROMO:
        return SEO_CONFIG.promo;
      default:
        return SEO_CONFIG.kelly;
    }
  };

  const currentSEO = getSEOForTab();

  const destination = findDestination(activeTab) ?? DESTINATIONS[0];
  const pageIndex = DESTINATIONS.findIndex((d) => d.key === destination.key);

  return (
    <>
      {/* Dynamic SEO meta tags based on active tab */}
      <SEO {...currentSEO} />
      <a className="skip-link" href="#page">Skip to content</a>

      <div className="bar">
        <div className="bar-inner">
          <button type="button" className="wordmark" onClick={() => handleTabChange(CONSTANTS.TABS.PREDICTIONS)} aria-label="Betgistics, go to Matchup Lab">Betgistics</button>
          <TopNav activeTab={activeTab} onTabChange={handleTabChange} />
          <div className="bar-auth">
            {authLoading ? <span className="auth-pending" role="status" aria-label="Checking sign-in" /> : authUser ? (
              <>
                <button type="button" className="auth-user" onClick={() => handleTabChange(CONSTANTS.TABS.ACCOUNT)} aria-current={activeTab === CONSTANTS.TABS.ACCOUNT ? 'page' : undefined} title="Settings">
                  {authUser.avatar ? <img src={authUser.avatar} alt="" width="30" height="30" referrerPolicy="no-referrer" /> : <Icon name="account" />}
                  <span>{authUser.name}</span>
                </button>
                <a href={`${BACKEND_URL}/auth/logout`} className="auth-out">Log out</a>
              </>
            ) : (
              <>
                <button type="button" className="auth-settings" onClick={() => handleTabChange(CONSTANTS.TABS.ACCOUNT)} aria-current={activeTab === CONSTANTS.TABS.ACCOUNT ? 'page' : undefined}>Settings</button>
                <a href={`${BACKEND_URL}/auth/google`} className="btn btn-sm auth-in"><GoogleMark /> Sign in</a>
              </>
            )}
          </div>
        </div>
      </div>

      <header className={`band ${activeTab === CONSTANTS.TABS.PREDICTIONS ? 'band-home' : ''}`} key={activeTab}>
        <LaneArt lit={pageIndex % 6} />
        <div className="band-inner">
          <h1>{destination.title}</h1>
          <p>{destination.description}</p>
        </div>
      </header>

      <main className="page" id="page">
        <section ref={activeTabContentRef} className="page-body">
          {activeTab === CONSTANTS.TABS.PREDICTIONS && <Suspense fallback={<div className="panel"><Loading label="Loading the Matchup Lab…" rows={4} /></div>}><PredictionHub isAuthenticated={!!authUser} authLoading={authLoading} onSignIn={handleLoginRequired} /></Suspense>}
          {activeTab === CONSTANTS.TABS.KELLY && (
            <KellyCalculator
              probability={probability}
              setProbability={setProbability}
              isAuthenticated={!!authUser}
              matchupData={currentMatchup}
              estimationData={currentEstimation}
              onLoginRequired={handleLoginRequired}
              onPickGame={() => handleTabChange(CONSTANTS.TABS.DAILY_GAMES)}
              bankrollRefreshTrigger={bankrollRefreshTrigger}
            />
          )}
          {activeTab === CONSTANTS.TABS.ESTIMATOR && (
            <ProbabilityEstimator
              setProbability={setProbability}
              setActiveTab={setActiveTab}
              activeSport={activeSport}
              setActiveSport={setActiveSport}
              footballStats={footballStats}
              setFootballStats={setFootballStats}
              basketballStats={basketballStats}
              setBasketballStats={setBasketballStats}
              hockeyStats={hockeyStats}
              setHockeyStats={setHockeyStats}
              pointSpread={pointSpread}
              setPointSpread={setPointSpread}
              totalGoalsLine={totalGoalsLine}
              setTotalGoalsLine={setTotalGoalsLine}
              calculatedProb={calculatedProb}
              setCalculatedProb={setCalculatedProb}
              expectedDiff={expectedDiff}
              setExpectedDiff={setExpectedDiff}
              isTeamAHome={isTeamAHome}
              setIsTeamAHome={setIsTeamAHome}
              isAuthenticated={!!authUser}
              authLoading={authLoading}
              onLoginRequired={handleEstimatorLoginRequired}
              setCurrentMatchup={setCurrentMatchup}
              setCurrentEstimation={setCurrentEstimation}
              mlbInitialFields={mlbPrefill}
              initialIsOverBet={pendingRestore?.isOverBet}
              resumeAfterLogin={!!pendingRestore}
              onResumeHandled={() => { clearPendingEstimatorState(); setPendingRestore(null); }}
            />
          )}
          {activeTab === CONSTANTS.TABS.WALTERS && (
            <Suspense fallback={<div className="panel"><Loading label="Loading the Walters Protocol…" rows={4} /></div>}>
              <WaltersEstimator onApplyToKelly={handleWaltersApplyToKelly} prefill={waltersPrefill} />
            </Suspense>
          )}
          {activeTab === CONSTANTS.TABS.DAILY_GAMES && (
            <Suspense fallback={<div className="panel"><Loading label="Loading today's games…" rows={4} /></div>}>
              <DailyGamesView onSelectGame={handleDailyGameSelect} />
            </Suspense>
          )}
          {activeTab === CONSTANTS.TABS.BET_HISTORY && (
            <BetHistory
              isAuthenticated={!!authUser}
              onBankrollUpdate={() => setBankrollRefreshTrigger(prev => prev + 1)}
              onLoginRequired={handleLoginRequired}
            />
          )}
          {activeTab === CONSTANTS.TABS.STATS && (
            <StatsPage />
          )}
          {activeTab === CONSTANTS.TABS.MEDIA && (
            <Suspense fallback={<div className="panel"><Loading label="Loading media…" rows={4} /></div>}>
              <MediaPage isAdmin={isAdmin} />
            </Suspense>
          )}
          {activeTab === CONSTANTS.TABS.ACCOUNT && (
            <AccountSettings
              user={authUser}
              onLogout={handleLogout}
              onLogin={handleGoogleLogin}
              theme={theme}
              themeOptions={THEME_OPTIONS}
              onThemeChange={(value) => setTheme(value as ThemeKey)}
            />
          )}
          {activeTab === CONSTANTS.TABS.PROMO && (
            <PromoPage user={authUser} />
          )}
        </section>

        {/* Collapsible guide: workflow docs + audio walkthroughs */}
        <section id="app-documentation" className="panel guide" hidden={!isDocOpen}>
          <div className="section-head">
            <h2>How it works</h2>
            <button className="btn btn-quiet btn-sm" type="button" onClick={() => setIsDocOpen(false)} aria-label="Close documentation">Close</button>
          </div>
          <div className="guide-cols">
            <ol className="steps">
              <li><b>Pick.</b> Tap a game in Today's Games to load both teams' stats and the line.</li>
              <li><b>Price.</b> In the Probability Estimator, hit Calculate probability.</li>
              <li><b>Size.</b> In the Kelly Calculator, set your bankroll and odds to get the stake.</li>
              <li><b>Log.</b> Hit Log bet to track it in Bet History.</li>
            </ol>
            <div>
              <h3>Audio walkthroughs</h3>
              <SwipeableAudioOrbs
                orbs={[
                  { audioSrc: '/intro.mp3', label: 'Introduction' },
                  { audioSrc: '/mission_statement.mp3', label: 'Mission Statement' },
                  { audioSrc: '/quick_guide.mp3', label: 'Quick Start Guide' },
                  { audioSrc: '/math_stats.mp3', label: 'Magnify Stats' },
                ]}
              />
            </div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <div className="footer-actions">
            <button type="button" className="btn btn-quiet" onClick={toggleGuide} aria-expanded={isDocOpen} aria-controls="app-documentation">
              {isDocOpen ? 'Hide guide' : 'How it works'}
            </button>
            <button id="demoPopoverBtn" className="btn btn-quiet" type="button"><Icon name="play" size={16} /> Watch demo</button>
          </div>
          <p className="footer-rg">{RESPONSIBLE_GAMBLING_TEXT}</p>
          <p className="footer-links">
            <a href="/privacy.html" target="_blank" rel="noopener noreferrer">Privacy Policy</a>
            <a href="/terms.html" target="_blank" rel="noopener noreferrer">Terms of Service</a>
          </p>
        </div>
      </footer>

      {/* Demo popover (positioned and toggled by the effect above) */}
      <div id="demoPopover" className="demo" role="dialog" aria-hidden="true" aria-label="Demo video popover">
        <div className="demo-head">
          <strong>Demo</strong>
          <button id="demoPopoverClose" className="icon-btn" type="button" aria-label="Close"><Icon name="close" /></button>
        </div>
        <div className="demo-video">
          <iframe
            id="demoPopoverIframe"
            src={undefined}
            title="Demo video"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen>
          </iframe>
        </div>
      </div>

      <MobileNav activeTab={activeTab} onTabChange={handleTabChange} />
    </>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root')!);
root.render(
  <HelmetProvider>
    <App />
  </HelmetProvider>
);
