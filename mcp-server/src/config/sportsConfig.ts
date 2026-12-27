/**
 * Spread-model constants (December 2026 refit). See docs/PREDICTION_MODEL.md.
 *
 * Structure (NFL/NBA):
 *   projected margin = home edge + k(n) × weighted season gap
 *   k(n) = n / (n + priorGames)   — Bayesian shrinkage for the games behind
 *   the season-to-date stats (NFL 6, NBA 10).
 *
 * Weights are least-squares fits of the final margin on the season-to-date
 * stats each team had BEFORE the game (walk-forward, no look-ahead):
 *   NBA, 9,445 games 2018-19 → 2026-27: net efficiency at pace 0.93 ± 0.04,
 *     rebound margin 0.23 ± 0.06 pts per rebound, turnover margin 0.31 ± 0.10
 *     pts per turnover, home 2.0 ± 0.14, residual SD 13.9.
 *   NFL, 4,111 games 2010 → 2026: net points 0.92 ± 0.07, net yards 0.29 ±
 *     0.12 per 15 yards, turnovers 0.23 ± 0.56 (noise; kept at 0), home 1.7
 *     since 2018, residual SD 13.2-13.5. Without yardage, points carry 1.05.
 *
 * `pricing: 'model'` (NFL, CFB, CBB) — the bet probability is the model's own
 * Φ((margin + spread) / σ) against the posted line, so the projection creates
 * the edge Kelly sizes.
 *
 * `pricing: 'anchored'` (NBA) — the probability starts from the posted line and
 * moves toward the model by `marketTrust`, learned weekly by
 * scripts/backtest/calibrate.ts (NHL totals work the same way). NBA returned to
 * it in December 2026: on 4,380 replayed bets at closing lines the
 * model's own probability claimed 60.8% and won 50.3%.
 *
 * For 'model' sports `marketTrust`/`marketGapScale` are informational only.
 */
import { CALIBRATION } from './calibration.generated.js';

export type SpreadPricing = 'model' | 'anchored';
const footballScaling = {yardsPerPoint:15,pointsPerTurnover:4,turnoverRegression:0.5,turnoverClamp:10};
export const FOOTBALL_CONFIG = {
  NFL:{sigma:13.5,homeFieldAdvantage:1.8,decayRate:0.9,qbValue:7,priorGames:6,pricing:'model' as SpreadPricing,marketTrust:CALIBRATION.NFL.marketTrust,marketGapScale:1.15,
    weights:{points:0.92,yards:0.29,pointsOnly:1.05,turnovers:0},scaling:footballScaling},
  CFB:{sigma:16,homeFieldAdvantage:3,decayRate:0.85,qbValue:9,priorGames:0,pricing:'model' as SpreadPricing,marketTrust:1,marketGapScale:1,
    weights:{points:0.5,yards:0.25,pointsOnly:0.5,turnovers:0},scaling:footballScaling},
} as const;
// These legacy scaling keys stay exported for API compatibility.
const basketballScaling={fgPctPointsMultiplier:2,threePctMultiplier:1,threeRateMultiplier:15,reboundPointValue:0.5,turnoverPointValue:1};
export const BASKETBALL_CONFIG = {
  // NBA: net-efficiency gap at the shared pace plus rebound and turnover
  // margins (points per extra rebound / turnover forced, per game), shrunk by
  // games played. FG% and three-point stats are already inside efficiency.
  NBA:{sigma:14,homeCourtAdvantage:2,decayRate:0.85,leagueAvgPace:100,priorGames:10,pricing:'anchored' as SpreadPricing,marketTrust:CALIBRATION.NBA.marketTrust,marketGapScale:0.91,
    weights:{ppgFor:0.93,pointsAllowed:0.93,fgPct:0,rebounds:0.23,turnovers:0.31,threePct:0,threeRate:0},scaling:basketballScaling},
  CBB:{sigma:10.5,homeCourtAdvantage:3.5,decayRate:0.85,leagueAvgPace:68,priorGames:0,pricing:'model' as SpreadPricing,marketTrust:1,marketGapScale:1,
    weights:{ppgFor:0.5,pointsAllowed:0.5,fgPct:0,rebounds:0,turnovers:0,threePct:0,threeRate:0},scaling:basketballScaling},
} as const;
export type FootballLeague=keyof typeof FOOTBALL_CONFIG;
export type BasketballLeague=keyof typeof BASKETBALL_CONFIG;

/**
 * Season calendars used to estimate how many games stand behind a season-
 * to-date stat when the CSVs carry no games-played column. Estimates are
 * within about one game, which moves k(n) by a few hundredths at most.
 */
export const SEASON_CALENDAR = {
  /** Regular season opens on the third Tuesday of October; 82 games in ~174 days. */
  NBA: { games: 82, seasonDays: 174 },
  /** Kickoff is the Thursday after Labor Day; one game a week, one bye in weeks 5-14. */
  NFL: { games: 17 },
} as const;
