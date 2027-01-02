# Prediction model

## January 2027: bets are priced on the model's own probability

By owner's choice, NBA spreads and NHL totals are priced on the model's own probability again, like NFL and CFB. The projection formulas are unchanged. Every positive edge over the price is logged and sized with half Kelly. The backtests below still apply: NBA has not shown a proven edge over the closing line, so treat large edges and stakes with caution. This replaces the December 27 section.

## December 27, 2026: NBA is anchored to the market again

NBA spreads are priced with the market-anchored formula ([below](#pricing-a-bet-anchored-to-the-market)): the probability starts from the posted line and moves toward the model by `marketTrust` (0.067 in the December 21 fit, re-learned weekly). The projection itself, meaning its weights, home edge, σ and games-played shrinkage, is unchanged. NFL, CFB, NHL and MLB are unchanged.

Why, from replaying the production formula on 5,301 NBA games with closing lines (five seasons):

| | Model pricing (v3) | Anchored at 0.067 (v4) |
|---|---|---|
| Bets in five seasons | 4,380 | 12 |
| Record and ROI at closing prices | 2,193-2,171, −4.4% | 7-4 (too few to judge) |
| Stated / actual win rate on those bets | 60.8% / 50.3% | 51.9% / – |
| Cover Brier, all 5,301 games (coin flip 0.2500) | 0.2629 | 0.2501 |

- The model's disagreement with the closing line carried a weight of 0.009 ± 0.044: no measurable information beyond the line.
- Refitting the weights, or adding recent form, last season and rest, improved the margin error (RMSE 14.63 → 14.47, against 13.93 for the line) but not results against the spread.
- **Expect few or no NBA bets.** That is the intended result, not a fault. Leans are still recorded and graded on every lined game, so trust can grow if the model earns it. At a trust of 0.2 the same games gave 1,034 bets at 50.3%, −4.0% ROI, so a rise in NBA `marketTrust` deserves a look before it is relied on.
- NBA leans recorded from `daily-v4` on use the shrunk disagreement that the calibration fits; `daily-v3` leans used the raw margin against the line.

## December 2026: the model creates the edge (NFL, CFB; NBA until December 27)

NBA, NFL and college football bets were priced on **the model's own probability** again: `P(cover) = Φ((projected margin + spread) / σ)` against the posted line. The gap between that and the price's break-even is the edge, and fractional Kelly sizes it. NHL totals are unchanged: they keep the market-anchored `marketTrust` the weekly calibration learns. MLB already used its own probabilities and is unchanged.

### Stat weights, refitted

Each weight is a least-squares fit of the final margin on the season-to-date stats both teams had **before** the game (walk-forward, no look-ahead), shrunk by games played as before (`k(n) = n / (n + priorGames)`).

**NBA:** 9,445 games, 2018-19 to 2026-27, from sportsdataverse team box scores. Residual SD 13.9.

| Input | Before | Fitted | Now |
|---|---|---|---|
| Net efficiency gap at shared pace | 1.0 | 0.93 ± 0.04 | 0.93 |
| Rebound margin (per game) | 0 | 0.23 ± 0.06 pts per rebound | 0.23 |
| Turnover margin (per game) | 0 | 0.31 ± 0.10 pts per turnover | 0.31 |
| FG%, 3P%, 3P rate | 0 | already inside efficiency (FG% fits negative on top of it) | 0 |
| Home court | 2.0 | 2.0 ± 0.14 | 2.0 |
| σ | 14 | 13.9-14.1 | 14 |

Rebounds and turnovers are extra possessions that season efficiency under-credits, so they carry signal beyond net rating. A last-10-games efficiency term also helped (test RMSE 14.39 → 14.32), but the CSVs have no recent-form column.

**NFL:** 4,111 games, 2010-2026, from nflverse scores and team stats.

| Input | Before | Fitted | Now |
|---|---|---|---|
| Net points per game | 0.8 | 0.92 ± 0.07 | 0.92 |
| Net yards per game / 15 | 0.2 | 0.29 ± 0.12 | 0.29 |
| Net points without yardage | 1.0 | 1.04-1.07 | 1.05 |
| Turnover margin per game | 0 | 0.23 ± 0.56 (−0.16 since 2018) | 0 |
| Home field | 1.8 | 1.7 since 2018 | 1.8 |
| σ | 13 | 13.2-13.5 | 13.5 |

The old weights under-scaled the matchup gap by about 15%. Turnover margin carries no stable signal, so it keeps zero weight.

**CFB (Walters):** `marketTrust` 0.2 → 1, so `pickProbability` is the ratings' own cover probability. The SP+/FPI blend, factors and σ are unchanged; CFBD keeps no weekly SP+/FPI snapshots to refit them.

### What the backtest says about the edge

Against closing lines, no weighting of these season stats beat the market out of sample:

- NBA, 1,238 games (2025-26 and 2026-27) with DraftKings closing lines: 47.9-51.2% against the spread for every variant tried, at any edge threshold (0, 1.5, 3, 5 points). The November 2026 formula and the old `0.5 × net` formula landed in the same range.
- NFL, 1,673 games (2020-2026), with weights fitted on 2010-2019: 48.8-50.7% for every feature set.
- `validate.ts` on the production code at −110: NBA 563-579 (49.3%), NFL 1,627-1,609 (50.3%).

Break-even at −110 is 52.4%. The edges the model shows are therefore its own opinion, not a proven market inefficiency. The live record, graded daily, is the test. Model-only probabilities are overconfident against the line (NBA Brier 0.264, NFL 0.261, where a coin flip scores 0.250), so stakes are reduced from full Kelly:

- **Fractional Kelly:** the daily run uses half Kelly (`DAILY_KELLY_FRACTION`).
- **Stake cap (optional):** set `DAILY_MAX_STAKE_PCT` to limit any one auto-logged bet to that share of the bankroll. It is off by default, so each stake is the actual half-Kelly amount. The earlier 5% default put most bets at the same size.
- **Model leans:** recorded and graded as projections, not logged as bets. Logging them as **gap picks** is opt-in (`gapPick: true`): Kelly-sized on the model's probability at the real price, capped at `DAILY_GAP_PICK_STAKE_PCT` (default 5%). A lean that does not beat its price's break-even is not logged, and a game already staked as a regular Kelly pick is not staked again as a gap pick.

The weekly calibration still fits NBA and NFL trust from closing-line history and live tracking. For the NFL it is informational; for the NBA it sets the price again (see the top of this page).

---

# November 2026 recalibration (superseded for NFL and CFB pricing)

The prediction board, HTTP API, MCP tools and the daily auto picks share one implementation per sport. No statistical columns were added: every input below is one the updaters already write. What changed is how those stats are weighted and how a projection is turned into a probability against a posted line. Every constant below was checked against past games instead of assumed.

## What the backtest found (November 2026)

Data used, all pre-game:

- **Inputs:** every stats snapshot the updater committed to git (NBA 68, NFL 58, NHL 116 snapshots), plus walk-forward season-to-date stats rebuilt from box scores.
- **Results and closing lines:** NFL from nflverse `games.csv` (2010–2026). NBA and NHL final scores from the sportsdataverse `hoopR-nba-raw` and `fastRhockey-nhl-raw` repositories, and NBA closing lines from the DraftKings line ESPN stored with each game.
- **The live record:** all 41 daily auto-pick runs from Nov 3–22, 2026 (266 unique picks), graded against final scores.

| | Old math | Finding |
|---|---|---|
| NBA spreads | 0.5 × net-rating gap, sigma 12 | Live picks were 77% underdogs, and stated probabilities averaged 66% against a 56% hit rate. Over 1,203 games with closing lines, the old rule bet 89% of games, 88% of them underdogs, at 50.6% ATS while claiming 65%. |
| NFL spreads | 0.5 × points + 0.25 × yards/15, home 2.5 | Live record 4-16, plus 17 duplicate bets on games already logged (fixed Nov 5). From 2010 to 2026, 3,301 bets went 48.2% ATS (−264 units) and 74% were underdogs. |
| NHL totals | Negative binomial (var = 1.32 × mean) on 60-minute xG, priced at −110 | Live picks were Under on 81 of 82 games at 6.5 and Over on 20 of 21 at 5.5 (52-51 overall). The projected total averaged 6.16 against an actual 6.42. |
| CFB (Walters) | Rating margin vs line, sigma 16 | Picks went 91-100 while claiming 56.8%; STRONG picks went 23-35. |

The common cause is that the probabilities were computed as if the model knew more than the market. Against closing lines, these season stats showed **no measurable edge** in any sport. The fitted weight of the model's disagreement with the line was:

| Sport | Fitted weight | Games or picks |
|---|---|---|
| NFL | −0.02 ± 0.06 | 4,063 games |
| NBA | −0.06 ± 0.09 | 1,203 games |
| CFB | −0.58 ± 0.42 | 191 graded picks |

The live NBA picks beat the closing line by only +0.09 points on average. Through the shipped code, the new math moves every sport's line probabilities to calibration:

| Metric | Old | New |
|---|---|---|
| NBA cover Brier | 0.276 | 0.250 |
| NFL cover Brier | 0.268 | 0.250 |
| NHL over 6.5 Brier | 0.258 | 0.247 |
| CFB pick Brier | 0.265 | 0.252 |

A coin flip scores 0.250. The old spread probabilities did worse than a coin flip, which is what oversized Kelly stakes: a claimed 85% on an NBA +4.5 meant betting over a third of the bankroll at half Kelly.

## Spread sports (NBA, NFL): projection

`projected margin = home edge + k(n) × raw season gap`, with `k(n) = n / (n + priorGames)`

The raw gap is the full difference between the two teams' season-to-date ratings. Offense against an average defense **adds** to defense against an average offense; the old 0.5 averaged them, halving every real gap. `k(n)` is standard Bayesian shrinkage: after `n` games a team's average is regressed toward the league average by `priorGames` games of average play. It rises from near 0 in the first week to about 0.75 (NFL) or 0.9 (NBA) at season end. The CSVs have no games-played column, so `n` is estimated from the league calendar at the snapshot date (`estimateGamesPlayed`).

**NBA**
- The raw gap is the net-efficiency difference (offensive minus defensive rating, or points per 100 possessions) at the two teams' average pace.
- `priorGames` = 10. The binned fits rise from 0.17 in the first week to about 1.0 by mid-season, and the market's own implied weight follows the same curve.
- Home edge 2.0 (market 1.5–2.0). Sigma 14: the residual SD of NBA margins around closing lines was 14.1, not 12.
- FG%, three-point stats, rebounds and turnovers are already inside scoring efficiency and are not added again.

**NFL**
- The raw gap is 0.8 × net points per game plus 0.2 × net yards per game / 15. If yardage is missing, points carry the full weight.
- `priorGames` = 6, the same in every era tested: 2010–2026, since 2020, since 2023, and each season alone.
- Home edge 1.8: the fit since 2020 gave 1.80, and the market uses about 1.65. Sigma 13 (residual 12.6–13.0).
- Season turnover totals keep zero weight: there is no per-game denominator in the CSV and no reliable evidence of value.
- The model shows the same structure the market uses: points 0.84 and yards 0.40 per k-weighted unit in 2026.

## Pricing a bet: anchored to the market

A stats-only projection is calibrated to results, but it shrinks every team toward average, while the posted line also carries priors (rosters, last season, injuries). Comparing the raw projection with the line therefore makes nearly every favorite look overpriced. That is the structural source of the underdog skew, and the same compression produced the NHL under skew. The comparison is made on equal footing, and the line is treated as the market's estimate:

```
disagreement = (margin − home edge) − k(n) × c × (market margin − home edge)
P(cover)     = Φ(marketTrust × disagreement / sigma)
```

- `c` (`marketGapScale`) is the measured slope of season gaps on market gaps: NBA 0.91; NFL 1.15, the midpoint of its fits. With it, the disagreement is uncorrelated with how big a favorite the market makes a team: underdog share in the NBA backtest fell from 88% to 54% at a trust of 0.2.
- `marketTrust` is learned from history for the NFL, NBA and NHL (next section). CFB uses a fixed 0.2, the upper bound of its own pick-log fit.
- Picks therefore fire only where a sport's history supports an edge, and Kelly stakes stay proportional to that evidence.
- With `marketTrust` = 1 and k = c = 1 the formula is exactly the old `Φ((margin + spread) / sigma)`.

The daily picks also use **real prices**. ESPN's odds entry carries over/under and spread prices; both sides are parsed (`parseTotalOdds`, `parseSpreadOdds`), de-vigged for the fair probability, and each side is bet only above the break-even of its own price, with Kelly sized at that price. When ESPN has no price, a spread is assumed at −110/−110. For an NHL total, the fair probability is a league-average game at that line, marked up by standard vig.

## Learning from history (weekly)

`scripts/backtest/calibrate.ts` grades the production model against every completed game at the closing market. For each sport it fits how much of the model's disagreement with the market actually turned into results:

- **Spreads:** P(cover) = Φ(w × disagreement / σ).
- **NHL totals:** P(over) = fair + w × (model − fair), using the de-vigged ESPN closing price.

It then sets `marketTrust` with three guardrails:

- **Shrinkage:** the posterior mean under a skeptical N(0, 0.3²) prior, so thin evidence moves little.
- **Bounds:** clamped to [0, 0.6].
- **Step limit:** at most ±0.1 per run.

The `Recalibrate models from history` workflow runs every Monday, re-tests and commits `mcp-server/src/config/calibration.generated.ts`. A sport earns picks, and larger stakes, only while its history keeps showing an edge.

First fit (November 24, 2026):

| Sport | History | Fitted weight | marketTrust |
|---|---|---|---|
| NFL | 2,089 games since 2018 | −0.13 ± 0.12 | 0 |
| NBA | 1,204 games since 2025-26 | −0.10 ± 0.15 | 0 |
| NHL | 462 games at ESPN closing prices | +0.41 ± 0.46 | 0.124 |

The negative NFL/NBA fits mean that when these stats disagreed with the closing line, the line was right more often, so no honest setting creates an edge there yet. The NHL model matched the closing market's accuracy (Brier 0.2485 vs 0.2481), and a 50/50 blend beat both (0.2476). But its weight was +0.63 this season and −0.78 in January–April 2026, so it starts with a small trust that will grow only if the edge persists.

### Graded bet log (Edge Finder `betlogs`, read-only)

The cluster held 282 bet logs from the previous module: 278 graded and 4 pending. For each sport `betlog_evidence.py` fits w in logit(P(win)) = w × logit(stated probability). Here w = 1 means the stated probabilities were right and 0 means they carried no information. Only the per-sport summary is committed (`scripts/backtest/betlog_evidence.json`).

| Sport | Bets | Record | Stated | Actual | Fitted w |
|---|---|---|---|---|---|
| NBA | 145 | 82-63 | 66.4% | 56.6% | +0.33 ± 0.20 |
| NHL | 104 | 56-48 | 56.8% | 53.8% | +0.56 ± 0.66 |
| NFL | 29 | 12-17 | 58.7% | 41.4% | −1.95 ± 1.06 |
| All | 278 | 150-128 | 62.0% | 54.0% | +0.25 ± 0.19 |

`calibrate.ts` combines each sport's w by precision with the backtest fit and the skeptical prior. That gave NBA +0.045 (from 0), NHL +0.18 (from 0.124) and NFL 0.

### Live tracking: every lined game, bet or not

Low trust means few bets, and few bets would mean almost no new evidence. So the daily run records the model's own lean on **every** NBA, NFL and NHL game with a real sportsbook line, before it starts, whether or not the lean clears the bet threshold. Nothing is staked. This is stored on the game's projection record (`track`), separately from the bet log, so it never touches the bankroll or the track record of real bets.

- **What is recorded:** the line, the side the model alone prefers, the model's probability for it (games-played shrinkage included), the market's de-vigged probability, and the disagreement and σ (spreads) or model and fair P(over) (totals).
- **Grading:** each daily run first settles every pending projection from the last 21 days whose game ESPN reports as final, filling `trackResult` (win/loss/push). `POST /api/projections/settle` does the same on demand.
- **Learning:** `GET /api/projections/tracking-evidence` returns, per sport, the record and the trust weight fitted with the same likelihood as the backtest (`mcp-server/src/utils/trustFit.ts`). The weekly workflow saves it to `scripts/backtest/tracking_evidence.json` and `calibrate.ts` adds it as a third source, by precision.

Every evidence source is weighted by its precision, so a few dozen tracked games barely move trust. The uncertainty shrinks with the square root of the number of games: in the backtest, 1,204 NBA games pinned the weight to ±0.15 and 462 NHL games to ±0.46. A full regular season of tracked games (about 1,230 NBA, 1,312 NHL and 272 NFL) is what it takes to settle a sport either way. Because these games were predicted before they were played, by the model now in production, this is the cleanest evidence the system has. If a sport's lean keeps beating the closing line, its trust rises 0.1 a week at most, and it starts producing picks.

### Edge search: what was tested and rejected

Each candidate was fitted on earlier seasons and judged only on later, unseen games:

| Sport and candidate | Result |
|---|---|
| NFL, 2008-19 fit / 2020-26 test | No signal in model disagreement, recent form or rest days: 53.6% on 645 test bets, not distinguishable from the 52.4% break-even. The divisional-game under went 53.5% in 2010-19 but 49.9% since 2020 (48.8% since 2023): priced out. |
| NBA, 2022-25 fit / 2025-27 test, 4,594 games | No signal in model disagreement, late-season effects, back-to-backs, rest or last-5 form (49.0% on unseen games). A pace × efficiency totals model also failed (48.7%). |
| NBA underdogs | Covered 49.4–50.6% in every season, so the November 2026 run of underdog wins was variance, not a pattern. |
| Daily auto picks | Graded at the real posted closing prices, the logged NHL picks were −4.1 units (−3.7 at the assumed −110). |

Two data traps were caught and excluded:

- ESPN's "Live Odds" books are captured in-game. They leak the result: correlation with the final margin is 0.92, against about 0.5 for real closing lines.
- The live track record (147-126 through November 23) is too small to tune on. ±6 points of win rate is ordinary luck over 273 bets.

## NHL

All-situation MoneyPuck xG already includes chance quality and special teams; HDCF and PP/PK are context only. Each side's regulation goals are the equal blend of its xGF/60 and the opponent's xGA/60, with a 0.15 home edge split across the two sides.

Totals settle on the final score, and **a game tied after regulation always gets exactly one more goal** (the OT winner or the shootout decider). In the 2025–27 finals no game ended tied, 70% of totals were odd, and the variance of the total was only 0.80 × its mean. The old negative binomial had none of that shape. It missed the extra goal, so it projected 0.26 goals low, and it inflated the variance, so it found Unders at 6.5 that were not there.

The final total is now built as follows:

- The regulation total is Poisson.
- The home/away split is binomial.
- The chance of an even regulation total ending tied is scaled by 1.25, for score effects. Independent Poisson ties only about 16% of games; with the scaling the model reached overtime in 21%.
- A tie adds one goal.

Against 462 games with a fresh pre-game snapshot, the new model matched the finals closely:

| | Model | Actual |
|---|---|---|
| Mean total | 6.41 | 6.42 |
| Odd totals | 70% | 69% |
| Over 6.5 | 48.8% | 49.1% |
| Over 5.5 | 58.6% | 60.0% |

The Brier score improved at both lines.

Season goalie GSAx is no longer subtracted. Every backtested weight above 0 made totals worse (Brier 0.4835 at 0, 0.4880 at 0.25, 0.4977 at 0.5): team GSAx mixes starters and backups and regresses heavily. It stays configurable for a future confirmed-starter feed.

Over, under and push are summed exactly. Bets use push-free probabilities, win / (win + loss), because a push refunds the stake. The old code folded the whole push mass into the Under on whole-number lines.

### Market scoring level (November 28, 2026)

The model's scoring level comes from season xG (about 6.46 goals a game on the Nov 27 snapshot). When the books price a lower level, every game looks high to the model and nearly every lean is an Over; a higher level does the same for Unders. On simulated slates, books pricing 3% fewer goals turned 63% of leans into Overs, and 6% fewer turned 83% into Overs. The live NHL leans went 8-16 while leaning mostly Over.

`marketTrust` cannot fix this: it scales how far the bet probability moves off the market, not which side the lean takes.

The daily run now reads the books' level from the slate itself. For each scheduled game with a total and both prices, `nhlMarketScale` finds the factor on the model's scoring rates that reproduces the book's fair over probability. The slate's median factor (`nhlSlateLevelScale`, shrunk toward 1 below four priced games) is applied to every game. What remains is the matchup-relative signal: a game leans Over only when the model expects more scoring than the market does relative to the rest of the slate. In simulation the Over share stays near 48% at any market level. Games where the model and the market agree (under 0.1 points apart) record no lean. The factor is stored on each projection snapshot (`levelScale`) and in the run summary (`nhlLevel`).

## MLB

Not recalibrated in November 2026: the season had ended, the slate CSVs store no final scores, and MLB is not in the daily auto picks. Before next season it should get the same results-based check, including anchoring its probabilities to the posted price.


The frontend previously maintained a separate copy of the entire MLB engine. It now imports the server's pure module, and both runtimes share the CSV slate/starter/bullpen/park joiner.

The offense anchor is wRC+ when present. wOBA, OPS and runs/game are ordered fallbacks, rather than diluting park-adjusted wRC+ with overlapping, unadjusted descriptions of the same offense. No new metrics are collected. Starting-pitcher ERA estimators retain their existing normalized blend (SIERA .35, xFIP .25, FIP .25, ERA .15 over available values). These are priors; research does not establish a universally best fixed blend. Starter/bullpen exposure follows expected innings (5.5/9 and 3.5/9). Existing fatigue, park, weather, lineup and limited recent-form adjustments remain. Their magnitudes require backtesting, and raw fallback offense or unadjusted pitching can still carry park/context bias.

Sources: [FanGraphs wRC+](https://library.fangraphs.com/offense/wrc/) explains its park/league adjustment and relation to wOBA. [FanGraphs FIP](https://library.fangraphs.com/pitching/fip/) explains its pitching components and limitations. These support feature selection, not invented claims that the retained blend is optimal.

The board only attaches slate starters/weather when the selected pair has a unique game on the requested date (today if omitted). An unscheduled pair is explicitly hypothetical. Doubleheaders require selecting the intended game's starters in the MLB estimator. Missing optional components retain neutral fallbacks and appear as limitations; missing offense never produces a fabricated team projection. MLB normal total probabilities and logistic moneyline probabilities are approximations, not a fitted joint scoring distribution. Integer MLB totals do not yet separately model push probability; use half-run comparisons when evaluating binary calibration.

## College football (Walters Protocol)

The Walters tab is college-football-only. Per-game averages mislead in college football because schedules are so uneven: 50 points a game against overmatched opponents is not the same offense as 50 against a conference schedule. The model therefore starts from opponent-adjusted power ratings. Each FBS team's rating is the mean of SP+ and FPI, which both express points versus an average FBS team on a neutral field. One pure module, `mcp-server/src/utils/waltersCfb.ts`, serves the Walters tab, the Today's Games CFB cards, the stat updater and the calibration script.

`margin(A) = ratingA − ratingB + home field + (situational A − situational B) + (QB A − QB B)`, then pulled up to 1 point toward zero for a rivalry game.

- Home field +3.0 (0 at neutral sites).
- Detected automatically from the weekly slate:
  - off a bye when the opponent is not: +1.0
  - short week (5 days or fewer): −1.0
  - 2+ time zones or a kickoff before 10:00 on the team's home clock: −1.5
  - visiting a 4,500+ ft stadium from under 3,000 ft: −1.0
  - bounceback after a 21+ point loss: +1.5
- A top-10 next opponent (lookahead, −1.0) is only suggested. Letdown spots and rivalries are manual.
- Starting QB out: −4 with an experienced backup, −9 with an inexperienced one. QB status is never automated because there is no NCAA-wide injury report; [conferences decide](https://sportshandle.com/college-football-injury-reporting-conference-decision/), and the [SEC](https://www.cbssports.com/college-football/news/sec-institutes-player-availability-injury-reports-for-all-teams-during-2024-college-football-season/) and [Big Ten](https://www.cbssports.com/college-football/news/big-ten-institutes-player-availability-injury-reports-for-all-teams-during-2023-college-football-season) publish their own.

Every value above is a structural starting point, not a fitted coefficient.

The final margin is treated as normal around the projection. Its spread is 16 points, widening 0.15 per point of line beyond 14, because lopsided games (starters rest, garbage time) are the least predictable. Any 28+ point line caps at LEAN. Cover probability is reported for the side the edge favors; pushes and key numbers are not modeled.

Since November 2026, that cover probability is anchored to the market line like the other sports (`marketTrust` 0.2, `pickProbability`; the ratings-only figure is kept as `modelPickProbability`).

- The graded 2026 log went 91-100 while claiming 56.8%, and fit a trust weight of −0.58 ± 0.42.
- Anchoring lowers the Brier score from 0.265 to 0.252 and the mean stated probability to 51.4%.
- The point-based tiers are unchanged. In that log, STRONG went 23-35, BET 13-17, LEAN 26-24 and NO_BET 29-24, so higher tiers have not outperformed yet. An edge of 7+ points is flagged, because it usually means the market has news the ratings lack. The optional rating updater moves a hand-kept rating by 15% of the *surprise* (actual minus expected margin), capped at ±21 points, so a blowout of an overmatched opponent cannot swing it.

**Data.** `scripts/updateCFBStats.mjs` calls the [CollegeFootballData.com](https://collegefootballdata.com) API with a free key (`CFBD_API_KEY`). Twice-daily runs use about 250 of the free tier's 1,000 monthly calls. CFBD's terms forbid republishing its data as a standalone dataset, so the public CSVs hold only derived values:

- the rating blend and a disagreement band
- consensus lines (the median across books, to the nearest half point)
- rest, travel and elevation context

Pending picks and season-static responses stay in a private Actions cache.

**Validation.** Once per game, 72 hours before kickoff, the updater logs the automatic-factor pick at the consensus line. After the game it grades that pick against the final score and the closing line. `cfb_predictions.csv` carries the `evaluatePredictions.mjs` columns (sport `CFB`, market `spread`) plus closing-line value. `scripts/calibrateCFBWalters.mjs` checks the constants against completed seasons using only pre-game numbers: closing lines, CFBD pre-game Elo, schedule context and the poll released before each game. It fits on earlier seasons and scores the last one. It suggests a value only when the estimate is at least two standard errors from zero, and it never edits the engine. CFBD keeps no weekly SP+/FPI snapshots, so Elo stands in for the rating there; the live pick log is the real test of the blend.

## Data contract and conversational boundaries

- Canonical source: `frontend/public/stats`, or `STATS_DIR` for the MCP deployment. The duplicate top-level `stats/` folder is not the board's source.
- `predictionCore.ts` performs shared CSV parsing, joins and projections. Optional blank values stay absent. Invalid values, malformed rows, missing required scores and ambiguous teams produce errors.
- `predict_game` takes identifiers and an optional existing line, never generated statistics. Results include model version, snapshot date, source files, actual inputs, drivers and limitations.
- `get_sports_catalog` supports comparison and team questions. ChatGPT supplies the language understanding and calls typed tools; no extra language model runs inside the projection engine.
- `ask_sports` offers a bounded direct-text interface: team-stat questions, methods and simple `away at home` requests. Ambiguity returns clarification. It does not pretend to understand arbitrary language; the host can use `predict_game` after resolving it.
- Predictions use no database, AI API key, live injury feed or external scraping. Ingestion remains an explicit step that writes and commits CSVs; the server downloads the committed files at startup, hourly and before the daily run (`tools/statsSync.ts`), never while answering a prediction.
- Public MCP defaults to four read-only prediction tools. Legacy AI/account/bet tools are opt-in via `ENABLE_LEGACY_TOOLS=true`; they are outside the CSV-only guarantee and should not be exposed for this product's prediction-only use case.

## How to validate and tune next

The November 2026 backtest is reproducible with `scripts/backtest/` (see its README). It rebuilds pre-game inputs from the committed snapshots and box scores, downloads results and closing lines from public sources, and runs **the production modules themselves** old-versus-new. Re-run it as results accumulate. Change `priorGames`, `marketGapScale` or `marketTrust` only when a re-fit moves them by more than their standard error.


Use saved **pre-game** snapshots and settled game outcomes, grouped by sport and market. Keep all records for a game together. Train on earlier dates, validate on later dates, and reserve a final untouched season/window. Never use today's cumulative CSV to reconstruct past pre-game knowledge.

Fit a small regularized margin/count model with only the existing metrics. Tune weights, residual variance and home effects inside chronological training folds; compare to the present structural baseline. Calibrate probabilities on held-out predictions, then measure final log loss, Brier score, reliability bins, margin/total MAE and performance by season. Do not select weights by win rate or return alone. Treat pushes as their own outcome or explicitly evaluate conditional non-push probabilities.

The included `scripts/evaluatePredictions.mjs` scores exported pre-game binary predictions and reports reliability bins by sport/market. It refuses forecasts recorded at or after tipoff and excludes pushes/voids explicitly. It is an evaluation utility, not automatic training or evidence of accuracy.

[scikit-learn calibration guidance](https://scikit-learn.org/stable/modules/calibration.html) distinguishes proper scoring rules from calibration alone and requires separate calibration data. [TimeSeriesSplit](https://scikit-learn.org/stable/modules/generated/sklearn.model_selection.TimeSeriesSplit.html) explains why ordinary shuffled folds can train on future observations. Adapt splits to game dates rather than blindly assuming equally spaced games.
