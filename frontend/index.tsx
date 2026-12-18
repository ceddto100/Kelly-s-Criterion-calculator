/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * UPDATED: With Bet Logging Integration + Performance Optimizations + SEO
*/
import React, { useState, useMemo, useEffect, lazy, Suspense } from 'react';
import { estimateFootballProbability, estimateBasketballProbability, NFL_CONSTANTS, NBA_CONSTANTS } from '../mcp-server/src/utils/calculations';
const PredictionHub = lazy(() => import('./components/PredictionHub'));
import './prediction-design.css';
import ReactDOM from 'react-dom/client';
import { HelmetProvider } from 'react-helmet-async';

/* === Native Bridge for Android (Capacitor) === */
import {
  initializeNativeBridge,
  isNative,
  hapticLight,
  hapticSuccess,
  hapticError,
  getNetworkStatus,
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

/* === NEW: Import Bet Logger components (eager for now, used in Kelly calc) === */
import { LogBetButton, BetHistory, BetLoggerStyles } from './components/BetLogger';

/* === Audio Orb Component === */
import { AudioOrbStyles } from './components/AudioOrb';
import { SwipeableAudioOrbs } from './components/SwipeableAudioOrbs';

/* === Navigation (desktop sidebar + mobile bottom nav) and New Pages === */
import { SidebarNav, MobileNav, findDestination } from './components/AppNavigation';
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

const THEME_OPTIONS = [
  {
    key: 'midnight',
    label: 'Midnight Neon',
    description: 'Cyan + violet glow with the original look',
    accent: '#8b5cf6',
    preview: 'linear-gradient(135deg, #06b6d4, #3b82f6, #8b5cf6)',
  },
  {
    key: 'deep-sea',
    label: 'Deep Sea',
    description: 'Ocean gradients with aqua orbs',
    accent: '#0ea5e9',
    preview: 'linear-gradient(135deg, #0ea5e9, #14b8a6, #22d3ee)',
  },
  {
    key: 'crimson',
    label: 'Crimson Pulse',
    description: 'Rich magenta reds with neon glows',
    accent: '#f43f5e',
    preview: 'linear-gradient(135deg, #f43f5e, #fb7185, #e11d48)',
  },
  {
    key: 'gamma',
    label: 'Gamma Hulk',
    description: 'Radioactive green with gamma energy',
    accent: '#3ECF54',
    preview: 'linear-gradient(135deg, #22c55e, #3ECF54, #84cc16)',
  },
  {
    key: 'gold-mouth',
    label: 'Gold Mouth',
    description: 'Luxurious gold with amber shine',
    accent: '#FFD700',
    preview: 'linear-gradient(135deg, #DAA520, #FFD700, #FFA500)',
  },
  {
    key: 'matrix',
    label: 'Matrix Black',
    description: 'Pure black with neon green glow',
    accent: '#39ff14',
    preview: 'linear-gradient(135deg, #00ff66, #39ff14, #aaff00)',
  },
] as const;

type ThemeKey = typeof THEME_OPTIONS[number]['key'];

/* ================= Component-scoped styles (shell styles live in index.css) ================= */
const GlobalStyle = () => (
  <style>{`
    /* Active tab content region */
    .active-tab-content {
      scroll-margin-top: calc(var(--topbar-h) + 0.5rem);
      display: grid;
      gap: 1rem;
    }

    /* Documentation drop-down */
    .doc-toggle {
      background: transparent;
      border: none;
      color: var(--text-secondary);
      font-weight: 700;
      font-size: 0.95rem;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 0.5rem;
      justify-content: center;
      width: 100%;
      padding: 0.5rem 0.75rem;
      border-radius: 12px;
      transition: 0.2s ease;
    }

    .doc-toggle:hover {
      color: var(--text-primary);
      background: var(--surface-raised);
    }

    .doc-toggle:focus-visible {
      outline: 2px solid var(--control-focus);
      outline-offset: 2px;
    }

    .doc-chevron {
      transition: transform 0.2s ease;
    }

    .doc-chevron.open {
      transform: rotate(180deg);
    }

    .doc-hint {
      margin: 0.5rem 0 0;
      color: var(--text-muted);
      font-size: 0.85rem;
    }

    .doc-panel-wrapper {
      transition: all 0.25s ease;
      overflow: hidden;
    }

    .doc-panel-wrapper.closed {
      max-height: 0;
      opacity: 0;
      transform: translateY(8px);
      pointer-events: none;
    }

    .doc-panel-wrapper.open {
      max-height: 1600px;
      opacity: 1;
      transform: translateY(0);
    }

    .doc-panel {
      position: relative;
    }

    .doc-close {
      position: absolute;
      top: 1rem;
      right: 1rem;
      background: var(--surface-raised);
      border: 1px solid var(--border-subtle);
      color: var(--text-secondary);
      border-radius: 10px;
      padding: 0.4rem 0.75rem;
      cursor: pointer;
      font-weight: 700;
      transition: 0.2s ease;
    }

    .doc-close:hover {
      background: var(--surface-strong);
      color: var(--text-primary);
    }

    /* Demo popover button & popover */
    .demo-btn {
      padding: 10px 14px;
      border-radius: 12px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text-primary);
      cursor: pointer;
      font-weight: 600;
      font-size: 0.9rem;
      transition: 0.2s ease;
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
    }

    .demo-btn:hover {
      background: var(--surface-strong);
      transform: translateY(-1px);
    }

    .demo-popover {
      position: absolute;
      margin-top: 10px;
      width: min(420px, calc(100vw - 24px));
      border-radius: 16px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-card);
      box-shadow: var(--shadow-pop);
      padding: 10px;
      display: none;
      z-index: 9999;
    }

    .demo-popover.is-open {
      display: block;
    }

    .demo-popover__header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6px 6px 10px;
    }

    .demo-popover__title {
      font-size: 14px;
      color: var(--text-primary);
      font-weight: 600;
      opacity: 0.9;
    }

    .demo-popover__close {
      width: 32px;
      height: 32px;
      border-radius: 10px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text-primary);
      cursor: pointer;
      font-size: 18px;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: 0.2s ease;
    }

    .demo-popover__close:hover {
      background: var(--surface-strong);
    }

    .demo-popover__video {
      width: 100%;
      aspect-ratio: 9 / 16;
      border-radius: 14px;
      overflow: hidden;
      background: #000;
    }

    .demo-popover__video iframe {
      width: 100%;
      height: 100%;
      border: 0;
    }

    /* Bet Logger styles */
    ${BetLoggerStyles}

    /* Audio Orb styles */
    ${AudioOrbStyles()}
  `}</style>
);

/* =============================== App Constants ============================= */
// Responsible-gambling notice shown in the shared footer on every view.
const RESPONSIBLE_GAMBLING_TEXT = '21+ only. Betgistics is a research and tracking tool — not a sportsbook, and it does not take bets. If gambling stops being fun, call or text 1-800-GAMBLER.';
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
    let message = 'API request failed';
    try { const body = await response.json(); message = body.message || message; } catch {}
    throw new Error(message);
  }
  return response.json();
}

/* ======================== Probability engine (Normal) ====================== */
function normCdf(x: number): number {
  const a1=0.254829592,a2=-0.284496736,a3=1.421413741,a4=-1.453152027,a5=1.061405429,p=0.3275911;
  const sign = x < 0 ? -1 : 1, z = Math.abs(x) / Math.SQRT2, t = 1 / (1 + p * z);
  const y = 1 - (((((a5*t + a4)*t) + a3)*t + a2)*t + a1)*t*Math.exp(-z*z);
  return 0.5 * (1 + sign * y);
}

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
        if (accessData.url) {
          window.location.assign(accessData.url);
          return;
        }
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

        // The entered spread is the sportsbook line: the cover probability is
        // the model's own projection against it, which is what Kelly sizes.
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
      resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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

  return (
    <div className="panel panel-strong">
      <div className="tabs nested-tabs" role="tablist" aria-label="Sport selector">
        {ESTIMATOR_SPORT_TABS.filter((t) => !hiddenSports.includes(t.league)).map((t) => (
          <button key={t.key} className={`tab ${activeSport === t.key ? 'active' : ''}`}
                  onClick={()=>setActiveSport(t.key)}>{t.label}</button>
        ))}
      </div>

      {activeSport === CONSTANTS.SPORTS.MLB && (
        <Suspense fallback={<div style={{padding:'2rem', textAlign:'center', color:'var(--text-muted)'}}>Loading...</div>}>
          <MLBEstimator
            onUseInKelly={(p)=>{ setProbability(p.toFixed(2)); setActiveTab(CONSTANTS.TABS.KELLY); }}
            initialFields={mlbInitialFields}
          />
        </Suspense>
      )}

      {activeSport !== CONSTANTS.SPORTS.MLB && (<>
      <div className="progress-container">
        <div className={`progress-step ${progress.spread ? 'completed' : progress.stats === 0 ? 'active' : ''}`}>
          {progress.spread ? '✓' : '1'} {activeSport === CONSTANTS.SPORTS.HOCKEY ? 'Total Goals Line' : 'Point Spread'}
        </div>
        <div className={`progress-step ${progress.allComplete ? 'completed' : progress.spread ? 'active' : ''}`}>
          {progress.allComplete ? '✓' : progress.stats}/{progress.totalStats} Team Stats
        </div>
      </div>

      {progress.stats === 0 && (activeSport === CONSTANTS.SPORTS.HOCKEY ? !totalGoalsLine : !pointSpread) && (
        <div className="empty-state">
          <h3>Get Started</h3>
          <p>Enter team statistics and {activeSport === CONSTANTS.SPORTS.HOCKEY ? 'total goals line to calculate over/under probability' : 'point spread to calculate win probability'}</p>
          <button className="try-example-btn" onClick={loadExample}>
            Try Example Data
          </button>
        </div>
      )}

      {activeSport === CONSTANTS.SPORTS.HOCKEY ? (
        <div className="input-group">
          <label htmlFor="totalGoalsLine">
            Total Goals (Over/Under)
            <span className="tooltip">
              <span className="help-icon">?</span>
              <span className="tooltiptext">The sportsbook's total goals line for the game (e.g., 5.5, 6.0)</span>
            </span>
          </label>
          <input id="totalGoalsLine" type="number" name="totalGoalsLine" value={totalGoalsLine}
                 onChange={(e)=>setTotalGoalsLine(e.target.value)} className="input-field" placeholder="e.g., 5.5 or 6" step="0.5" />
          <p style={{fontSize:'.8rem', color:'var(--text-muted)'}}>
            Positive = Over, Negative = Under
          </p>
        </div>
      ) : (
        <>
          <div className="input-group">
            <label htmlFor="pointSpread">
              Point Spread (Your Team)
              <span className="tooltip">
                <span className="help-icon">?</span>
                <span className="tooltiptext">Negative = your team favored (e.g., -6.5 means your team must win by more than 6.5). Positive = underdog</span>
              </span>
            </label>
            <input id="pointSpread" type="number" name="pointSpread" value={pointSpread}
                   onChange={(e)=>setPointSpread(e.target.value)} className="input-field" placeholder="e.g., -6.5 or 3" step="0.5" />
            <p style={{fontSize:'.8rem', color:'var(--text-muted)'}}>
              Negative = your team favored, Positive = your team underdog
            </p>
          </div>

          <div className="input-group">
            <label htmlFor="venue">
              Venue
              <span className="tooltip">
                <span className="help-icon">?</span>
                <span className="tooltiptext">{`Home advantage is worth ~${NFL_CONSTANTS.homeFieldAdvantage} pts in the NFL and ~${NBA_CONSTANTS.homeCourtAdvantage} in the NBA`}</span>
              </span>
            </label>
            <select
              id="venue"
              className="input-field"
              value={isTeamAHome === null ? 'neutral' : isTeamAHome ? 'home' : 'away'}
          onChange={(e) => {
            const val = e.target.value;
            setIsTeamAHome(val === 'neutral' ? null : val === 'home');
          }}
        >
          <option value="neutral">Neutral Site</option>
          <option value="home">Your Team is Home</option>
          <option value="away">Your Team is Away</option>
            </select>
          </div>
        </>
      )}

      <Suspense fallback={<div style={{padding:'2rem', textAlign:'center', color:'var(--text-muted)'}}>Loading...</div>}>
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

      {/* Over/Under Toggle for NHL */}
      {activeSport === CONSTANTS.SPORTS.HOCKEY && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '1rem',
          marginBottom: '1rem'
        }}>
          <button
            type="button"
            onClick={() => setIsOverBet(true)}
            style={{
              flex: '1',
              maxWidth: '140px',
              padding: '0.85rem 1.5rem',
              fontSize: '1rem',
              fontWeight: 700,
              borderRadius: '12px',
              cursor: 'pointer',
              transition: 'all 0.25s ease',
              border: 'none',
              background: isOverBet
                ? 'var(--accent-gradient)'
                : 'var(--glass-surface)',
              color: 'var(--text-primary)',
              boxShadow: isOverBet
                ? '0 8px 24px rgba(59, 130, 246, 0.35)'
                : 'none'
            }}
          >
            OVER
          </button>
          <span style={{
            color: 'var(--text-secondary)',
            fontWeight: 600,
            fontSize: '0.95rem'
          }}>
            OR
          </span>
          <button
            type="button"
            onClick={() => setIsOverBet(false)}
            style={{
              flex: '1',
              maxWidth: '140px',
              padding: '0.85rem 1.5rem',
              fontSize: '1rem',
              fontWeight: 700,
              borderRadius: '12px',
              cursor: 'pointer',
              transition: 'all 0.25s ease',
              border: 'none',
              background: !isOverBet
                ? 'var(--accent-gradient)'
                : 'var(--glass-surface)',
              color: 'var(--text-primary)',
              boxShadow: !isOverBet
                ? '0 8px 24px rgba(59, 130, 246, 0.35)'
                : 'none'
            }}
          >
            UNDER
          </button>
        </div>
      )}

      {!isFormValid && (
        <p role="status" style={{color:'var(--text-secondary)', fontSize:'.85rem', margin:'0 0 .75rem'}}>
          {activeSport === CONSTANTS.SPORTS.HOCKEY
            ? (totalGoalsLine === '' ? 'Enter the Total Goals Line above to enable Calculate.' : 'Fill in all stat fields to enable Calculate.')
            : (pointSpread === '' ? 'Enter the Point Spread above (no market line was loaded for this game) to enable Calculate.' : 'Fill in all stat fields to enable Calculate.')}
        </p>
      )}

      <div style={{display:'flex', gap:'.75rem', flexWrap:'wrap'}}>
        <button className="btn-primary" onClick={handleCalculate} disabled={!isFormValid || isCalculating} style={{flex:'1'}}>
          {isCalculating
            ? 'Calculating…'
            : (!authLoading && !isAuthenticated ? 'Sign in to Get Prediction' : 'Calculate Probability')}
        </button>
        {activeSport !== CONSTANTS.SPORTS.HOCKEY && (
          <button
            className="btn-secondary"
            onClick={handleSwap}
            style={{flex:'0 0 auto', minWidth:'150px'}}
            title="Swap team and opponent values to see probability from the other perspective"
          >
            ⇄ Swap Teams
          </button>
        )}
      </div>

      {calcError && (
        <div className="error-message" role="alert">⚠ {calcError}</div>
      )}

      {calculatedProb !== null && (
        <div ref={resultsRef} className="results" role="status" aria-live="polite">
          <p>{activeSport === CONSTANTS.SPORTS.HOCKEY ? `Estimated ${isOverBet ? 'Over' : 'Under'} Probability` : `Cover probability${pointSpread !== '' ? ` at ${Number(pointSpread) > 0 ? '+' : ''}${pointSpread}` : ''} (not a projection that this team covers)`}</p>
          <h2 className="results-team" style={{margin:'0.25rem 0 0.35rem'}}>{selectedTeamName}</h2>
          {activeSport === CONSTANTS.SPORTS.HOCKEY && totalGoalsLine !== '' && (
            <div style={{fontWeight:800, letterSpacing:'.05em', color: isOverBet ? '#38bdf8' : '#a78bfa', marginBottom:'.35rem'}}>
              Over/Under bet · {isOverBet ? 'OVER' : 'UNDER'} {totalGoalsLine} total goals
            </div>
          )}
          <div className="matchup-result-stats">
            <div className="matchup-result-value">
              {calculatedProb.toFixed(2)}%
            </div>
            {formattedPredictedSpread !== null && (
              <div className="matchup-result-margin">
                {activeSport === CONSTANTS.SPORTS.HOCKEY
                  ? `Projected Total: ${expectedDiff?.toFixed(2)} goals`
                  : `Predicted Spread: ${formattedPredictedSpread} pts`}
              </div>
            )}
          </div>
          {decision && (
            <Suspense fallback={null}>
              <DecisionPanel decision={decision} riskFactors={decisionRiskFactors} />
            </Suspense>
          )}
          <div style={{marginTop:'.6rem'}}>
            <button className="btn-primary" onClick={()=>handleApplyAndSwitch(calculatedProb!)}>
              Use in Kelly Calculator →
            </button>
          </div>
          <p style={{marginTop:'0.75rem', fontSize:'0.7rem', color:'rgba(255,255,255,0.4)', lineHeight:1.5}}>
            Model projection only — a possible edge based on formula output, not a guaranteed result. No bet is risk-free. Use bankroll discipline.
          </p>
        </div>
      )}
      </>)}

      {showFreeCalcModal && (
        <div style={styles.freeCalcOverlay} role="dialog" aria-live="polite">
          <div style={styles.freeCalcModal} tabIndex={-1} ref={modalRef}>
            <div style={styles.freeCalcBadge}>✨ Free Core Preview</div>
            <h3 style={styles.freeCalcTitle}>You have {freeCalculationsLeft ?? 0} free probability checks left</h3>
            <p style={styles.freeCalcDescription}>
              Upgrade to Core Access for unlimited calculations, premium insights, and uninterrupted flow.
            </p>
            <div style={styles.freeCalcActions}>
              <button
                type="button"
                onClick={() => setShowFreeCalcModal(false)}
                style={styles.freeCalcGhostButton}
              >
                Continue free
              </button>
              <button
                type="button"
                onClick={handleUpgrade}
                style={styles.freeCalcPrimaryButton}
                disabled={isUpgradeLoading}
              >
                {isUpgradeLoading ? 'Redirecting...' : 'Upgrade to Core Access'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const styles: { [key: string]: React.CSSProperties } = {
  freeCalcOverlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(5, 5, 16, 0.82)',
    backdropFilter: 'blur(6px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '24px',
    zIndex: 9999,
  },
  freeCalcModal: {
    maxWidth: '420px',
    width: '100%',
    background: 'linear-gradient(160deg, rgba(15, 23, 42, 0.95), rgba(30, 41, 59, 0.95))',
    borderRadius: '24px',
    padding: '28px',
    border: '1px solid rgba(148, 163, 184, 0.2)',
    boxShadow: '0 25px 60px rgba(0, 0, 0, 0.55)',
    textAlign: 'center',
  },
  freeCalcBadge: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '6px 12px',
    borderRadius: '999px',
    background: 'rgba(59, 130, 246, 0.2)',
    color: '#bfdbfe',
    fontWeight: 600,
    fontSize: '0.8rem',
    letterSpacing: '0.02em',
    marginBottom: '16px',
  },
  freeCalcTitle: {
    color: '#f8fafc',
    fontSize: '1.4rem',
    margin: '0 0 12px',
  },
  freeCalcDescription: {
    color: 'rgba(226, 232, 240, 0.8)',
    fontSize: '0.95rem',
    marginBottom: '22px',
    lineHeight: 1.5,
  },
  freeCalcActions: {
    display: 'flex',
    gap: '12px',
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
  freeCalcGhostButton: {
    padding: '10px 18px',
    borderRadius: '12px',
    border: '1px solid rgba(148, 163, 184, 0.4)',
    background: 'transparent',
    color: '#e2e8f0',
    fontWeight: 600,
    cursor: 'pointer',
  },
  freeCalcPrimaryButton: {
    padding: '10px 18px',
    borderRadius: '12px',
    border: 'none',
    background: 'linear-gradient(135deg, #38bdf8, #6366f1)',
    color: '#fff',
    fontWeight: 700,
    cursor: 'pointer',
    boxShadow: '0 12px 30px rgba(59, 130, 246, 0.45)',
  },
};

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
  bankrollRefreshTrigger
}: {
  probability: string;
  setProbability: (v: string) => void;
  isAuthenticated: boolean;
  matchupData: MatchupData | null;
  estimationData: EstimationData | null;
  onLoginRequired: () => void;
  bankrollRefreshTrigger?: number;
}) {
  const [bankroll, setBankroll] = useState(DEFAULT_BANKROLL);
  const [savedBankroll, setSavedBankroll] = useState(DEFAULT_BANKROLL); // Track saved value
  const [isSavingBankroll, setIsSavingBankroll] = useState(false);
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

  const { impliedProb, edge, edgeColor } = useMemo(() => {
    const implied = calculateImpliedProbability(odds);
    const userProb = parseFloat(probability);

    if (!implied || isNaN(userProb)) return { impliedProb: null, edge: null, edgeColor: 'grey' };

    const currentEdge = userProb - implied;
    const color = currentEdge > 0 ? '#10b981' : '#ef4444';

    return {
      impliedProb: implied,
      edge: currentEdge,
      edgeColor: color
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
        setExplanation(extractInsightText(response.text) || 'Could not generate an analysis at this time.');
      } catch (e:any) {
        setExplanation(e?.message || "Could not generate an analysis at this time.");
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

  const getValidationClass = (isValid: boolean|null) => {
    if (isValid === null) return '';
    return isValid ? 'valid' : 'invalid';
  };

  // Save bankroll to backend when user clicks Save button
  const handleSaveBankroll = async () => {
    if (!isAuthenticated) {
      alert('Please login to save your bankroll.');
      return;
    }

    const numBankroll = parseFloat(bankroll);
    if (isNaN(numBankroll) || numBankroll < 0) {
      alert('Please enter a valid positive bankroll amount.');
      return;
    }

    // Confirm save
    if (!confirm(`Save bankroll as $${numBankroll.toFixed(2)}?`)) {
      return;
    }

    setIsSavingBankroll(true);
    try {
      const response = await fetch(`${BACKEND_URL}/auth/bankroll`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ bankroll: numBankroll })
      });

      if (response.ok) {
        setSavedBankroll(bankroll); // Update saved value
        alert('Bankroll saved successfully!');
      } else {
        alert('Failed to save bankroll. Please try again.');
      }
    } catch (error) {
      console.error('Failed to save bankroll:', error);
      alert('Failed to save bankroll. Please try again.');
    } finally {
      setIsSavingBankroll(false);
    }
  };

  // Check if we have complete data for bet logging
  const canLogBet = hasValue && matchupData && estimationData;

  return (
    <div className="tool-layout">
      <div className="panel">
      <h2 className="panel-title">Bet inputs</h2>
      <div className="input-group">
        <label htmlFor="bankroll">
          Bankroll
          <span className="tooltip">
            <span className="help-icon">?</span>
            <span className="tooltiptext">Total amount of money available for betting</span>
          </span>
        </label>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
          <input
            id="bankroll"
            type="text"
            className={`input-field ${getValidationClass(validation.bankroll)}`}
            value={bankroll}
            onChange={(e)=>handleBankrollChange(e.target.value)}
            placeholder="e.g., 1000"
            style={{ flex: 1 }}
            inputMode="decimal"
          />
          {isAuthenticated && hasBankrollChanged && (
            <button
              onClick={handleSaveBankroll}
              disabled={isSavingBankroll || validation.bankroll === false}
              className="save-bankroll-btn"
              style={{
                padding: '0.5rem 1rem',
                background: 'var(--accent)',
                color: 'white',
                border: 'none',
                borderRadius: '6px',
                cursor: isSavingBankroll ? 'not-allowed' : 'pointer',
                fontWeight: 600,
                fontSize: '0.875rem',
                whiteSpace: 'nowrap',
                opacity: validation.bankroll === false ? 0.5 : 1
              }}
            >
              {isSavingBankroll ? 'Saving...' : 'Save'}
            </button>
          )}
        </div>
        {validation.bankroll === false && <div className="error-message">⚠ Bankroll must be positive</div>}
        {isAuthenticated && hasBankrollChanged && validation.bankroll !== false && (
          <div style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
            💡 Click "Save" to update your bankroll
          </div>
        )}
        {!isAuthenticated && (
          <div style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
            Default bankroll is set to $1,000. Sign in with Google to save your preferred bankroll size.
          </div>
        )}
      </div>

      <div className="input-group">
        <label htmlFor="odds">
          American Odds
          <span className="tooltip">
            <span className="help-icon">?</span>
            <span className="tooltiptext">Negative = favorite (e.g., -110), Positive = underdog (e.g., +150)</span>
          </span>
        </label>
        <input
          id="odds"
          type="number"
          className={`input-field ${getValidationClass(validation.odds)}`}
          value={odds}
          onChange={(e)=>setOdds(e.target.value)}
          placeholder="e.g., -110 or 150"
        />
        {validation.odds === false && <div className="error-message">⚠ Odds must be ≤-100 or ≥100</div>}
      </div>

      <div className="input-group">
        <label htmlFor="probability">
          Win Probability (%)
          <span className="tooltip">
            <span className="help-icon">?</span>
            <span className="tooltiptext">Your estimated probability of winning (0-100%)</span>
          </span>
        </label>
        <div className="slider-group">
          <input
            id="probability"
            type="number"
            className={`input-field ${getValidationClass(validation.probability)}`}
            value={probability}
            onChange={(e)=>setProbability(e.target.value)}
            min="0"
            max="100"
            step="0.1"
          />
          <input type="range" min="0" max="100" value={probability} step="0.1" className="slider" onChange={(e)=>setProbability(e.target.value)} />
        </div>
        {validation.probability === false && <div className="error-message">⚠ Probability must be between 0 and 100</div>}
      </div>

      <div className="input-group">
        <label htmlFor="fraction">
          Kelly Fraction
          <span className="tooltip">
            <span className="help-icon">?</span>
            <span className="tooltiptext">Half Kelly (0.5x) reduces volatility</span>
          </span>
        </label>
        <select id="fraction" className="input-field" value={fraction} onChange={(e)=>setFraction(e.target.value)}>
          <option value="1">Full Kelly (1x)</option>
          <option value="0.5">Half Kelly (0.5x)</option>
          <option value="0.25">Quarter Kelly (0.25x)</option>
        </select>
      </div>

      </div>

      <div className="tool-aside">
      <div className="panel">
      {matchupData && estimationData ? (
        <div className="kelly-bet-card" aria-label="Bet being sized">
          <span className="kelly-bet-label">Your bet · {betSportLabel(matchupData.sport)}</span>
          <strong className="kelly-bet-pick">{describePick(matchupData, estimationData)}</strong>
          <span className="kelly-bet-matchup">{describeMatchup(matchupData)}</span>
          <span className="kelly-bet-meta">{Number(odds) > 0 ? `+${odds}` : odds} · {probability}% model win chance</span>
        </div>
      ) : (
        <div className="kelly-bet-card kelly-bet-card--empty" aria-label="No game selected">
          <span className="kelly-bet-label">Your bet</span>
          <strong className="kelly-bet-pick">No game selected</strong>
          <span className="kelly-bet-matchup">Pick a game in Games or the Probability Estimator and press “Use in Kelly Calculator” to size a specific bet.</span>
        </div>
      )}
      {hasValue ? (
        <div className="results">
          <p>Recommended Stake{matchupData && estimationData ? ` on ${describePick(matchupData, estimationData)}` : ''}</p>
          <h2>{formatCurrency(stake)}</h2>
          <div className="results-details">
            <span>{stakePercentage.toFixed(2)}% of Bankroll</span>
          </div>

          {/* NEW: Log Bet Button */}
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

          {/* Show sign-in prompt if no matchup data or not authenticated */}
          {!canLogBet && hasValue && (
            <div style={{ marginTop: '1rem', padding: '.75rem', background: 'rgba(99,102,241,.1)', borderRadius: '.5rem', textAlign: 'center' }}>
              {!isAuthenticated ? (
                <button className="log-bet-btn" style={{ opacity: 0.8 }} onClick={onLoginRequired}>
                  🔒 Sign in to Log Bets
                </button>
              ) : (
                <p style={{ color: 'var(--text-muted)', fontSize: '.9rem', margin: 0, textTransform: 'none', letterSpacing: 0, fontWeight: 500 }}>
                  Pick a game first to log this bet
                </p>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="results no-value"><h2>No Value - Do Not Bet</h2></div>
      )}

      {impliedProb !== null && edge !== null && (
        <div style={{
          marginTop: '1rem',
          padding: '.75rem',
          borderRadius: '.6rem',
          background: 'rgba(15, 23, 42, 0.6)',
          border: '1px solid rgba(148, 163, 184, 0.2)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '0.9rem'
        }}>
          <div>
            <span style={{color: 'var(--text-muted)', display:'block', fontSize:'.75rem'}}>Implied Win %</span>
            <strong>{impliedProb.toFixed(1)}%</strong>
          </div>
          <div style={{textAlign: 'right'}}>
            <span style={{color: 'var(--text-muted)', display:'block', fontSize:'.75rem'}}>Your Edge</span>
            <strong style={{color: edgeColor}}>
              {edge > 0 ? '+' : ''}{edge.toFixed(1)}%
            </strong>
          </div>
        </div>
      )}

      <div className="analyst-insight">
        <h3 style={{marginTop:0}}>Analyst's Insight</h3>
        {isGenerating && (
          <p style={{display:'flex', alignItems:'center'}}>
            <span className="loading-spinner"></span>
            Analyst is analyzing your bet...
          </p>
        )}
        {!isGenerating && explanation && <p>{explanation}</p>}
      </div>

      {history.length > 0 && (
        <div className="history-panel">
          <h3 style={{marginTop:0, marginBottom:'.75rem', display:'flex', justifyContent:'space-between', alignItems:'center'}}>
            <span>Recent Calculations</span>
            <button
              className="btn-secondary"
              style={{width:'auto', padding:'.3rem .6rem', fontSize:'.8rem'}}
              onClick={() => setShowHistory(!showHistory)}
            >
              {showHistory ? 'Hide' : 'Show'}
            </button>
          </h3>
          {showHistory && history.map((item, i) => (
            <div key={item.timestamp} className="history-item" onClick={() => loadHistoryItem(item)}>
              <div>
                <strong>{formatCurrency(item.stake)}</strong>
                <div style={{fontSize:'.75rem', color:'var(--text-muted)'}}>
                  Bankroll: {formatCurrency(item.bankroll)} | Odds: {item.odds} | Prob: {item.probability}%
                </div>
              </div>
              <span style={{fontSize:'.75rem', color:'var(--text-muted)'}}>Load</span>
            </div>
          ))}
        </div>
      )}
      </div>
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

  // Scroll to the updated content area when switching tabs
  const handleTabChange = (tab: string) => {
    setActiveTab(tab);
    requestAnimationFrame(() => {
      activeTabContentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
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

  // Page title/subtitle for the shell (topbar on desktop, page header on mobile)
  const activeDestination = findDestination(activeTab);
  const pageTitle = activeDestination?.label ?? 'Betgistics';
  const pageDescription = activeDestination?.description ?? '';

  return (
    <>
      {/* Dynamic SEO meta tags based on active tab */}
      <SEO {...currentSEO} />

      <div className="app-shell">
        {/* Desktop: fixed sidebar navigation */}
        <SidebarNav
          activeTab={activeTab}
          onTabChange={handleTabChange}
          footer={
            <div style={{ display: 'flex', gap: '1rem', fontSize: '0.75rem' }}>
              <a href="/privacy.html" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>
                Privacy
              </a>
              <a href="/terms.html" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--text-muted)', textDecoration: 'none' }}>
                Terms
              </a>
            </div>
          }
        />

        <div className="app-main">
          <header className="topbar">
            {/* Mobile: brand; desktop: current page title (brand lives in sidebar) */}
            <div className="topbar-brand">
              <img
                src="/betgistics.png"
                alt="Betgistics logo"
                className="topbar-logo"
                loading="eager"
                fetchPriority="high"
                width="34"
                height="34"
              />
              <span className="topbar-name">Betgistics</span>
            </div>
            <div className="topbar-page-title">
              <h1>{pageTitle}</h1>
              {pageDescription && <p>{pageDescription}</p>}
            </div>
            <div className="topbar-spacer" />
            <div className="topbar-auth">
              {authLoading ? null : authUser ? (
                <div className="auth-chip">
                  {authUser.avatar && <img src={authUser.avatar} alt={authUser.name} className="user-avatar" />}
                  <span className="user-name">{authUser.name}</span>
                  <a href={`${BACKEND_URL}/auth/logout`} className="logout-btn">Log out</a>
                </div>
              ) : (
                <a href={`${BACKEND_URL}/auth/google`} className="auth-btn">
                  <svg width="16" height="16" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                    <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z" fill="#fff"/>
                    <path d="M9.003 18c2.43 0 4.467-.806 5.956-2.18L12.05 13.56c-.806.54-1.836.86-3.047.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9.003 18z" fill="#fff" opacity="0.85"/>
                    <path d="M3.964 10.71c-.18-.54-.282-1.117-.282-1.71s.102-1.17.282-1.71V4.958H.957C.347 6.173 0 7.548 0 9s.348 2.827.957 4.042l3.007-2.332z" fill="#fff" opacity="0.7"/>
                    <path d="M9.003 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.464.891 11.426 0 9.003 0 5.482 0 2.438 2.017.957 4.958L3.964 7.29c.708-2.127 2.692-3.71 5.036-3.71z" fill="#fff" opacity="0.55"/>
                  </svg>
                  Sign in
                </a>
              )}
            </div>
          </header>

          <main className="content">
            {/* Mobile page header (desktop shows the title in the topbar) */}
            <div className="page-header">
              <h1>{pageTitle}</h1>
              {pageDescription && <p>{pageDescription}</p>}
            </div>

            <section ref={activeTabContentRef} className="active-tab-content">
              {activeTab === CONSTANTS.TABS.PREDICTIONS && <Suspense fallback={<p role="status">Loading predictions…</p>}><PredictionHub isAuthenticated={!!authUser} authLoading={authLoading} onSignIn={handleLoginRequired} /></Suspense>}
              {activeTab === CONSTANTS.TABS.KELLY && (
                <KellyCalculator
                  probability={probability}
                  setProbability={setProbability}
                  isAuthenticated={!!authUser}
                  matchupData={currentMatchup}
                  estimationData={currentEstimation}
                  onLoginRequired={handleLoginRequired}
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
                <div className="panel">
                  <Suspense fallback={<div style={{padding:'2rem', textAlign:'center', color:'var(--text-muted)'}}>Loading Walters Protocol...</div>}>
                    <WaltersEstimator onApplyToKelly={handleWaltersApplyToKelly} prefill={waltersPrefill} />
                  </Suspense>
                </div>
              )}
              {activeTab === CONSTANTS.TABS.DAILY_GAMES && (
                <Suspense fallback={<div style={{padding:'2rem', textAlign:'center', color:'var(--text-muted)'}}>Loading today's games...</div>}>
                  <DailyGamesView onSelectGame={handleDailyGameSelect} />
                </Suspense>
              )}
              {activeTab === CONSTANTS.TABS.BET_HISTORY && (
                <div className="panel">
                  <BetHistory
                    isAuthenticated={!!authUser}
                    onBankrollUpdate={() => setBankrollRefreshTrigger(prev => prev + 1)}
                    onLoginRequired={handleLoginRequired}
                  />
                </div>
              )}
              {activeTab === CONSTANTS.TABS.STATS && (
                <StatsPage />
              )}
              {activeTab === CONSTANTS.TABS.MEDIA && (
                <Suspense fallback={<div style={{padding:'2rem', textAlign:'center', color:'var(--text-muted)'}}>Loading media…</div>}>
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
            <div
              className={`doc-panel-wrapper ${isDocOpen ? 'open' : 'closed'}`}
              id="app-documentation"
              aria-hidden={!isDocOpen}
            >
              <div className="panel doc-panel">
                <button className="doc-close" type="button" onClick={() => setIsDocOpen(false)} aria-label="Close documentation">
                  Close
                </button>
                <h2 style={{marginTop:0, marginBottom:'0.5rem'}}>How this app works</h2>
                <p style={{color:'var(--text-muted)', marginTop:0}}>
                  Follow these steps to move from matchup stats to a fully logged bet:
                </p>

                <ol style={{paddingLeft:'1.25rem', lineHeight:1.6, color:'var(--text-muted)'}}>
                  <li>
                    Start in <strong>Sports Matchups</strong> (or tap a game in <strong>Today's Games</strong>) to load team stats for both sides.
                  </li>
                  <li>
                    Move to the <strong>Probability Estimator</strong>, enter the line, choose home/away, and hit <strong>Calculate Probability</strong>.
                  </li>
                  <li>
                    Switch to the <strong>Kelly Calculator</strong>, enter your bankroll and odds, and get your optimal bet size.
                  </li>
                  <li>
                    Use <strong>Log Bet</strong> to save the wager and track results in <strong>Bet History</strong>.
                  </li>
                </ol>

                <h3 style={{margin:'1rem 0 0.35rem'}}>Audio walkthroughs</h3>
                <SwipeableAudioOrbs
                  orbs={[
                    { audioSrc: '/intro.mp3', label: 'Introduction', icon: '🎙️' },
                    { audioSrc: '/mission_statement.mp3', label: 'Mission Statement', icon: '🎯' },
                    { audioSrc: '/quick_guide.mp3', label: 'Quick Start Guide', icon: '🎧' },
                    { audioSrc: '/math_stats.mp3', label: 'Magnify Stats', icon: '🔍' },
                  ]}
                />
              </div>
            </div>

            <footer className="footer">
              <div className="footer-card">
                <button
                  type="button"
                  className="doc-toggle"
                  onClick={() => setIsDocOpen((open) => !open)}
                  aria-expanded={isDocOpen}
                  aria-controls="app-documentation"
                >
                  <span>{isDocOpen ? 'Hide guide & audio walkthroughs' : 'Show guide & audio walkthroughs'}</span>
                  <span className={`doc-chevron ${isDocOpen ? 'open' : ''}`} aria-hidden>▾</span>
                </button>

                <div style={{ marginTop: '0.75rem', textAlign: 'center' }}>
                  <button id="demoPopoverBtn" className="demo-btn" type="button">
                    🎬 Watch Demo
                  </button>
                </div>

                <p className="rg-footer" style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '0.9rem 0 0', lineHeight: 1.5, textAlign: 'center' }}>
                  {RESPONSIBLE_GAMBLING_TEXT}
                </p>

                <div style={{ marginTop: '0.9rem', paddingTop: '0.9rem', borderTop: '1px solid var(--border-subtle)' }}>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: 0 }}>
                    <a href="/privacy.html" target="_blank" rel="noopener noreferrer" style={{ marginRight: '1.5rem' }}>
                      Privacy Policy
                    </a>
                    <a href="/terms.html" target="_blank" rel="noopener noreferrer">
                      Terms of Service
                    </a>
                  </p>
                </div>
              </div>
            </footer>
          </main>
        </div>

        {/* Demo Popover */}
        <div id="demoPopover" className="demo-popover" role="dialog" aria-hidden="true" aria-label="Demo video popover">
          <div className="demo-popover__header">
            <span className="demo-popover__title">Demo</span>
            <button id="demoPopoverClose" className="demo-popover__close" type="button" aria-label="Close">✕</button>
          </div>
          <div className="demo-popover__video">
            <iframe
              id="demoPopoverIframe"
              src={undefined}
              title="Demo video"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen>
            </iframe>
          </div>
        </div>

        {/* Mobile: fixed bottom navigation with More sheet */}
        <MobileNav activeTab={activeTab} onTabChange={handleTabChange} />
      </div>
    </>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root')!);
root.render(
  <HelmetProvider>
    <GlobalStyle />
    <App />
  </HelmetProvider>
);
