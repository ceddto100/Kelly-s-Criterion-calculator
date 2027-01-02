/**
 * WaltersEstimator.tsx
 *
 * THE WALTERS PROTOCOL — College Football
 *
 * Power ratings, not raw stat averages: college schedules are too uneven for
 * points-per-game to mean the same thing week to week, while SP+ and FPI both
 * adjust every result for the opponent. Each team's rating is the SP+/FPI
 * blend from /stats/cfb, then:
 *
 * - Home field: +3.0 (0 at neutral sites)
 * - S-Factors: off a bye, short week, 2+ time zones / early body clock,
 *   altitude, bounceback after a 21+ loss (all detected automatically from
 *   the weekly slate), plus lookahead (suggested) and letdown (manual)
 * - C-Factors: starting QB out, valued by the backup behind him
 * - Rivalry games pulled toward a pick'em; 28+ point lines cap at LEAN
 *
 * The math lives in mcp-server/src/utils/waltersCfb.ts and is shared with the
 * Today's Games cards and the automatic pick log, so all three agree.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  WALTERS_CFB,
  WALTERS_CFB_VERSION,
  projectWalters,
  updateRating,
  type AutoFactors,
  type QbStatus,
  type Venue,
} from '../utils/waltersCfb';
import {
  buildSlateGames,
  lineLabel,
  loadCFBData,
  prefillForTeams,
  summarizePicks,
  teamLabel,
  type CFBData,
  type PrefillTeam,
  type WaltersPrefill,
} from '../utils/cfbStatsLoader';
import { AutoTeamLogo } from '../components/TeamLogo';
import { Bib, Disclosure, Field, Icon, Loading, Segmented, StateMessage } from '../components/ui';

/* === TYPES === */
type FactorKey = 'bye' | 'shortWeek' | 'travel' | 'altitude' | 'bounceback' | 'lookahead' | 'letdown';

interface SideState {
  teamId: string;
  name: string;
  abbreviation: string;
  rating: string;
  rank?: number;
  factors: Record<FactorKey, boolean>;
  qb: QbStatus;
  /** What the slate detected for this team; null for a hand-built matchup. */
  auto: AutoFactors | null;
  hints: string[];
}

interface GameInfo {
  gameId?: number;
  week?: number;
  startDate?: string;
  startTimeTbd?: boolean;
  venueName?: string;
  total: number | null;
  lineBooks: number;
}

interface WaltersState {
  a: SideState;
  b: SideState;
  venue: Venue;
  marketSpread: string;
  rivalry: boolean;
  game: GameInfo | null;
}

const NO_FACTORS: Record<FactorKey, boolean> = {
  bye: false, shortWeek: false, travel: false, altitude: false, bounceback: false, lookahead: false, letdown: false,
};

const emptySide = (): SideState => ({
  teamId: '', name: '', abbreviation: '', rating: '', factors: { ...NO_FACTORS }, qb: 'none', auto: null, hints: [],
});

const getInitialState = (): WaltersState => ({
  a: emptySide(), b: emptySide(), venue: 'home', marketSpread: '', rivalry: false, game: null,
});

const fmtRating = (v: number | undefined) => (v === undefined ? '' : v.toFixed(1));

function sideFromPrefill(team: PrefillTeam, auto: AutoFactors, hints: string[]): SideState {
  return {
    teamId: team.teamId !== undefined ? String(team.teamId) : '',
    name: team.name,
    abbreviation: team.abbreviation,
    rating: fmtRating(team.rating),
    rank: team.rank,
    // Detected factors start switched on; a lookahead is only ever suggested.
    factors: { ...NO_FACTORS, bye: auto.bye, shortWeek: auto.shortWeek, travel: auto.travel, altitude: auto.altitude, bounceback: auto.bounceback },
    qb: 'none',
    auto,
    hints,
  };
}

function stateFromPrefill(p: WaltersPrefill): WaltersState {
  return {
    a: sideFromPrefill(p.teamA, p.auto.A, p.hints.A),
    b: sideFromPrefill(p.teamB, p.auto.B, p.hints.B),
    venue: p.venue,
    marketSpread: p.marketSpread === null ? '' : String(p.marketSpread),
    rivalry: false,
    game:
      p.gameId === undefined
        ? null
        : { gameId: p.gameId, week: p.week, startDate: p.startDate, startTimeTbd: p.startTimeTbd, venueName: p.venueName, total: p.total, lineBooks: p.lineBooks },
  };
}

const flipVenue = (v: Venue): Venue => (v === 'home' ? 'away' : v === 'away' ? 'home' : 'neutral');
const signed = (v: number, dp = 1) => `${v > 0 ? '+' : ''}${v.toFixed(dp)}`;
/** A team's own spread as books write it: "+3.5", "-7", or "PK". */
const spreadText = (v: number) => (v === 0 ? 'PK' : `${v > 0 ? '+' : ''}${v}`);

function kickoffLabel(iso?: string, tbd?: boolean): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return tbd
    ? `${d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}, time to be set`
    : d.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

const shortDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';

/* === FACTOR COPY === */
const F = WALTERS_CFB.factors;
const S_FACTORS: { key: FactorKey; label: string; value: number }[] = [
  { key: 'bye', label: 'Off a bye (opponent not)', value: F.bye },
  { key: 'shortWeek', label: 'Short week (≤5 days)', value: F.shortWeek },
  { key: 'travel', label: '2+ time zones / early body clock', value: F.travel },
  { key: 'altitude', label: 'Visiting at altitude', value: F.altitude },
  { key: 'bounceback', label: 'Bounceback (lost by 21+)', value: F.bounceback },
  { key: 'lookahead', label: 'Lookahead (top-10 next)', value: F.lookahead },
  { key: 'letdown', label: 'Letdown spot', value: F.letdown },
];

/* === COMPONENT: Factor toggle === */
interface FactorProps {
  label: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  badge?: 'Auto' | 'Suggested';
  /** Radio = one of several (quarterback); checkbox = independent toggle. */
  radio?: boolean;
}

const Factor: React.FC<FactorProps> = ({ label, value, checked, onChange, badge, radio }) => (
  <button type="button" className="factor" role={radio ? 'radio' : 'checkbox'} aria-checked={checked} onClick={onChange}>
    <i aria-hidden="true">{checked && <Icon name="check" size={14} />}</i>
    <span>{label}{badge && <em className={badge === 'Suggested' ? 'is-suggested' : ''}>{badge}</em>}</span>
    <b className="num">{value}</b>
  </button>
);

/* === COMPONENT: Rating Updater === */
const RatingUpdater: React.FC = () => {
  const [form, setForm] = useState({ oldRating: '', oppRating: '', margin: '', adjustment: '0', venue: 'home' as Venue });
  const [result, setResult] = useState<ReturnType<typeof updateRating> | null>(null);
  const [error, setError] = useState(false);
  const keep = Math.round(WALTERS_CFB.decayRate * 100), move = Math.round((1 - WALTERS_CFB.decayRate) * 100);

  const handleCalculate = () => {
    const oldRating = parseFloat(form.oldRating);
    const opponentRating = parseFloat(form.oppRating);
    const actualMargin = parseFloat(form.margin);
    if ([oldRating, opponentRating, actualMargin].some((v) => Number.isNaN(v))) { setError(true); return; }
    setError(false);
    setResult(updateRating({ oldRating, opponentRating, actualMargin, venue: form.venue, adjustment: parseFloat(form.adjustment) || 0 }));
  };

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm({ ...form, [key]: e.target.value });

  return (
    <Disclosure className="panel" summary={`Weekly rating updater (${keep}/${move})`}>
      <p className="muted">
        Moves a rating {move}% toward how the team actually played against its
        rating, capped at ±{WALTERS_CFB.updateResidualCap} points so blowouts don't skew it.
      </p>
      <div className="field-row field-row-3">
        <Field label="Old rating" htmlFor="upd-old" hint="Before the game."><input id="upd-old" type="number" className="input num" value={form.oldRating} onChange={set('oldRating')} placeholder="12.5" step="0.1" /></Field>
        <Field label="Opponent's rating" htmlFor="upd-opp"><input id="upd-opp" type="number" className="input num" value={form.oppRating} onChange={set('oppRating')} placeholder="-4.0" step="0.1" /></Field>
        <Field label="Final margin" htmlFor="upd-margin" hint="From this team's side."><input id="upd-margin" type="number" className="input num" value={form.margin} onChange={set('margin')} placeholder="14 or -7" step="1" /></Field>
        <Field label="Where they played" htmlFor="upd-venue">
          <select id="upd-venue" className="input" value={form.venue} onChange={set('venue')}>
            <option value="home">Home</option>
            <option value="away">Away</option>
            <option value="neutral">Neutral site</option>
          </select>
        </Field>
        <Field label="Injury adjustment" htmlFor="upd-adj" hint="+3 if the QB sat."><input id="upd-adj" type="number" className="input num" value={form.adjustment} onChange={set('adjustment')} step="0.5" /></Field>
      </div>
      <button type="button" className="btn" onClick={handleCalculate}>Calculate new rating</button>
      {error && <p className="alert" role="alert">Enter both ratings and the final margin.</p>}
      {result && (
        <Bib
          label="New power rating"
          value={result.newRating.toFixed(2)}
          note={`Expected ${signed(result.expectedMargin)}, surprise ${signed(result.surprise)}${result.cappedSurprise !== result.surprise ? ` (capped at ${signed(result.cappedSurprise)})` : ''}`}
        />
      )}
    </Disclosure>
  );
};

/* === MAIN COMPONENT === */
interface WaltersEstimatorProps {
  onApplyToKelly: (probability: number, matchupData: any, estimationData: any) => void;
  /** A matchup handed over by a Today's Games card; applied whenever a new object arrives. */
  prefill?: WaltersPrefill | null;
}

export const WaltersEstimator: React.FC<WaltersEstimatorProps> = ({ onApplyToKelly, prefill }) => {
  const [state, setState] = useState<WaltersState>(() => (prefill ? stateFromPrefill(prefill) : getInitialState()));
  const [data, setData] = useState<CFBData | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [conference, setConference] = useState('');

  useEffect(() => {
    let alive = true;
    loadCFBData()
      .then((d) => alive && setData(d))
      .catch((e) => alive && setDataError(e instanceof Error ? e.message : 'unavailable'));
    return () => {
      alive = false;
    };
  }, []);

  // Re-seed whenever a new pre-fill arrives (a Today's Games tap).
  useEffect(() => {
    if (prefill) setState(stateFromPrefill(prefill));
  }, [prefill]);

  const top25 = useMemo(
    () => (data ? buildSlateGames(data).filter((g) => g.isTop25 && !g.started) : []),
    [data],
  );
  const record = useMemo(() => (data ? summarizePicks(data.picks) : null), [data]);
  const conferences = useMemo(
    () => (data ? [...new Set(data.teams.map((t) => t.conference).filter(Boolean))].sort() : []),
    [data],
  );

  const labelA = state.a.abbreviation || state.a.name || 'Team A';
  const labelB = state.b.abbreviation || state.b.name || 'Team B';

  // Live projection: every input change recomputes, so a result is never stale.
  const result = useMemo(() => {
    const ratingA = parseFloat(state.a.rating);
    const ratingB = parseFloat(state.b.rating);
    if (Number.isNaN(ratingA) || Number.isNaN(ratingB)) return null;
    const spread = parseFloat(state.marketSpread);
    return projectWalters({
      ratingA,
      ratingB,
      venue: state.venue,
      marketSpread: Number.isNaN(spread) ? null : spread,
      rivalry: state.rivalry,
      factorsA: { ...state.a.factors, qb: state.a.qb },
      factorsB: { ...state.b.factors, qb: state.b.qb },
    });
  }, [state]);

  const updateSide = (slot: 'a' | 'b', patch: Partial<SideState>) =>
    setState((prev) => ({ ...prev, [slot]: { ...prev[slot], ...patch } }));

  const toggleFactor = (slot: 'a' | 'b', key: FactorKey) =>
    setState((prev) => ({
      ...prev,
      [slot]: { ...prev[slot], factors: { ...prev[slot].factors, [key]: !prev[slot].factors[key] } },
    }));

  /** Picking a team fills its rating; picking both pulls in this week's game if they meet. */
  const pickTeam = (slot: 'a' | 'b', teamId: string) => {
    if (!data) return;
    setState((prev) => {
      const team = data.teams.find((t) => String(t.teamId) === teamId);
      const side: SideState = team
        ? {
            ...emptySide(),
            teamId,
            name: team.team,
            abbreviation: team.abbreviation,
            rating: fmtRating(team.rating),
            hints: team.ratingsGapBand === '6+' ? ['SP+ and FPI disagree by 6+ points — check QB and injury news'] : [],
          }
        : emptySide();
      const next = { ...prev, game: null, [slot]: side };
      if (next.a.teamId && next.b.teamId) {
        const p = prefillForTeams(data, Number(next.a.teamId), Number(next.b.teamId), prev.venue);
        if (p?.gameId !== undefined) return stateFromPrefill(p);
      }
      return next;
    });
  };

  const handleSwapTeams = () => {
    setState((prev) => {
      const spread = parseFloat(prev.marketSpread);
      return {
        ...prev,
        a: prev.b,
        b: prev.a,
        venue: flipVenue(prev.venue),
        marketSpread: Number.isNaN(spread) ? prev.marketSpread : String(spread === 0 ? 0 : -spread),
      };
    });
  };

  const handleReset = () => {
    setState(getInitialState());
  };

  // Kelly bets the PICKED side, so it becomes Team A with its own spread and probability.
  const handleApplyToKelly = () => {
    if (!result || result.pick === null || result.pickProbability === null || result.pickSpread === null) return;
    const pickA = result.pick === 'A';
    const picked = pickA ? state.a : state.b;
    const other = pickA ? state.b : state.a;
    const matchupData = {
      sport: 'cfb',
      teamA: { name: picked.name || (pickA ? 'Team A' : 'Team B'), abbreviation: picked.abbreviation || undefined, stats: {} },
      teamB: { name: other.name || (pickA ? 'Team B' : 'Team A'), abbreviation: other.abbreviation || undefined, stats: {} },
      venue: pickA ? state.venue : flipVenue(state.venue),
    };
    const estimationData = {
      pointSpread: result.pickSpread,
      calculatedProbability: result.pickProbability,
      expectedMargin: pickA ? result.predictedMargin : -result.predictedMargin,
      trueLine: pickA ? result.trueLine : -result.trueLine,
      edge: result.edge,
      confidence: result.confidence,
      method: 'walters_protocol_cfb',
      modelVersion: WALTERS_CFB_VERSION,
    };
    onApplyToKelly(result.pickProbability, matchupData, estimationData);
  };

  const teamOptions = (slot: 'a' | 'b') => {
    if (!data) return [];
    const selected = state[slot].teamId;
    return data.teams
      .filter((t) => !conference || t.conference === conference || String(t.teamId) === selected)
      .sort((x, y) => x.team.localeCompare(y.team));
  };

  const noData = data !== null && data.teams.length === 0;
  const pickLabel = result?.pick === 'A' ? labelA : labelB;
  const recommendation =
    !result || result.marketSpread === null
      ? ''
      : result.confidence === 'NO_BET' || result.pick === null
        ? 'No value. Pass.'
        : `${result.confidence === 'STRONG' ? 'Strong bet' : result.confidence === 'BET' ? 'Bet' : 'Lean'}: ${pickLabel} ${spreadText(result.pickSpread!)}`;

  const renderSide = (slot: 'a' | 'b') => {
    const s = state[slot];
    const label = slot === 'a' ? 'Team A' : 'Team B';
    return (
      <div className="stack-tight">
        {data && data.teams.length > 0 && (
          <Field label={label} htmlFor={`walters-team-${slot}`}>
            <select id={`walters-team-${slot}`} className="input" value={s.teamId} onChange={(e) => pickTeam(slot, e.target.value)}>
              <option value="">Choose a team</option>
              {teamOptions(slot).map((t) => (
                <option key={t.teamId} value={t.teamId}>
                  {t.team}{t.rating === undefined ? ' (not rated)' : ''}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={`${label} name`} htmlFor={`walters-name-${slot}`}>
          <input id={`walters-name-${slot}`} type="text" className="input" value={s.name} onChange={(e) => updateSide(slot, { name: e.target.value, teamId: '', abbreviation: '' })} placeholder={slot === 'a' ? 'Georgia' : 'Alabama'} />
        </Field>
        <Field label={`${label} power rating`} htmlFor={`walters-rating-${slot}`}>
          <input id={`walters-rating-${slot}`} type="number" className="input num input-lg" value={s.rating} onChange={(e) => updateSide(slot, { rating: e.target.value })} placeholder="18.5" step="0.5" />
        </Field>
        {s.hints.map((h) => <p key={h} className="note"><b>Check:</b> {h}</p>)}
      </div>
    );
  };

  const teamHead = (slot: 'a' | 'b') => {
    const s = state[slot];
    return (
      <p className="factor-team">
        {s.name && <AutoTeamLogo sport="CFB" name={s.name} abbr={s.abbreviation} id={s.teamId || null} size={26} />}
        <strong>{s.rank !== undefined ? `#${s.rank} ` : ''}{s.name || (slot === 'a' ? 'Team A' : 'Team B')}</strong>
      </p>
    );
  };

  const renderFactors = (slot: 'a' | 'b') => {
    const s = state[slot];
    return (
      <div role="group" aria-label={`${slot === 'a' ? labelA : labelB} situation`}>
        {teamHead(slot)}
        {S_FACTORS.map((f) => {
          const detected = s.auto?.[f.key as keyof AutoFactors];
          return (
            <Factor
              key={f.key}
              label={f.label}
              value={signed(f.value)}
              checked={s.factors[f.key]}
              onChange={() => toggleFactor(slot, f.key)}
              badge={detected ? (f.key === 'lookahead' ? 'Suggested' : 'Auto') : undefined}
            />
          );
        })}
      </div>
    );
  };

  const renderQb = (slot: 'a' | 'b') => {
    const s = state[slot];
    const options: { value: QbStatus; label: string; points: number }[] = [
      { value: 'none', label: 'Starting QB playing', points: 0 },
      { value: 'experienced', label: 'QB out, experienced backup', points: F.qbOutExperienced },
      { value: 'inexperienced', label: 'QB out, inexperienced backup', points: F.qbOutInexperienced },
    ];
    return (
      <div role="radiogroup" aria-label={`${slot === 'a' ? labelA : labelB} quarterback`}>
        {teamHead(slot)}
        {options.map((o) => (
          <Factor key={o.value} radio label={o.label} value={signed(o.points)} checked={s.qb === o.value} onChange={() => updateSide(slot, { qb: o.value })} />
        ))}
      </div>
    );
  };

  const game = state.game;
  const hasPick = !!result && result.marketSpread !== null && result.pick !== null && result.confidence !== 'NO_BET';

  return (
    <div className="stack">
      {dataError && <p className="alert" role="alert">Ratings didn't load ({dataError}). Enter them by hand.</p>}
      {noData && <p className="alert" role="status">No ratings published yet. Enter them by hand.</p>}

      {!data && !dataError && <div className="panel"><Loading label="Loading ratings and this week's slate…" rows={2} /></div>}

      {/* This week's Top 25 */}
      {top25.length > 0 && (
        <section className="panel" aria-label="This week's Top 25">
          <h2>This week's Top 25</h2>
          <div className="strip">
            {top25.map((g) => {
              const { teamA: home, teamB: away } = g.prefill;
              const p = g.projection;
              const selected = game?.gameId === g.row.gameId;
              const noEdge = !p || p.pick === null || p.confidence === 'NO_BET';
              const line = g.prefill.marketSpread === null ? null : lineLabel(g.prefill.marketSpread, teamLabel(home), teamLabel(away));
              return (
                <button key={g.row.gameId} type="button" className="strip-game" onClick={() => setState(stateFromPrefill(g.prefill))} aria-pressed={selected}>
                  <small>{kickoffLabel(g.row.startDate, g.row.startTimeTbd)}</small>
                  <span>{away.rank !== undefined && <b>#{away.rank}</b>} {teamLabel(away)}</span>
                  <span>{g.row.neutralSite ? 'vs' : 'at'} {home.rank !== undefined && <b>#{home.rank}</b>} {teamLabel(home)}</span>
                  <strong className={noEdge ? 'muted' : 'pos'}>
                    {line === null ? 'No line yet' : !p ? `${line}, not rated` : noEdge ? `${line}, no edge` : `${p.confidence === 'STRONG' ? 'Strong' : p.confidence === 'BET' ? 'Bet' : 'Lean'} ${teamLabel(p.pick === 'A' ? home : away)} ${spreadText(p.pickSpread!)}`}
                  </strong>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className="tool">
        <div className="tool-main stack">
          <section className="panel" aria-label="Power ratings">
            <div className="section-head">
              <h2>Power ratings</h2>
              <div className="section-actions">
                <button type="button" className="link-btn" onClick={handleSwapTeams}><Icon name="swap" size={16} /> Swap</button>
                <button type="button" className="link-btn" onClick={handleReset}>Reset</button>
              </div>
            </div>
            {conferences.length > 0 && (
              <Field label="Conference" htmlFor="walters-conference">
                <select id="walters-conference" className="input" value={conference} onChange={(e) => setConference(e.target.value)}>
                  <option value="">All conferences</option>
                  {conferences.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
            )}
            <div className="field-row">
              {renderSide('a')}
              {renderSide('b')}
            </div>
            <Field
              label="Market spread, Team A's side"
              htmlFor="walters-spread"
              hint={game
                ? [kickoffLabel(game.startDate, game.startTimeTbd), game.venueName, game.lineBooks > 0 ? `consensus of ${game.lineBooks} book${game.lineBooks === 1 ? '' : 's'}` : 'no line posted yet', game.total !== null ? `total ${game.total}` : ''].filter(Boolean).join(', ')
                : 'Negative means Team A is favored.'}
            >
              <input id="walters-spread" type="number" className="input num input-lg" value={state.marketSpread} onChange={(e) => setState({ ...state, marketSpread: e.target.value })} placeholder="-3.5" step="0.5" />
            </Field>
            <Field label="Venue">
              <Segmented label="Venue" className="seg-fill" value={state.venue} onChange={(venue) => setState({ ...state, venue })}
                options={[{ value: 'home', label: `${labelA} home` }, { value: 'neutral', label: 'Neutral' }, { value: 'away', label: `${labelB} home` }]} />
            </Field>
            <Factor label="Rivalry game, pulled toward a pick'em" value={WALTERS_CFB.rivalryPull.toFixed(1)} checked={state.rivalry} onChange={() => setState({ ...state, rivalry: !state.rivalry })} />
          </section>

          <section className="panel" aria-label="Situational factors">
            <h2>Situation</h2>
            <p className="muted">S-factors, in points. Auto comes from this week's schedule, travel and stadium data. Suggested is worth a look but never applied for you.</p>
            <div className="factor-cols">{renderFactors('a')}{renderFactors('b')}</div>
          </section>

          <section className="panel" aria-label="Quarterbacks">
            <h2>Quarterbacks</h2>
            <p className="muted">C-factors, in points. There's no NCAA-wide injury report, so this is always yours to set.</p>
            <div className="factor-cols">{renderQb('a')}{renderQb('b')}</div>
          </section>

          <RatingUpdater />
        </div>

        <div className="panel tool-side" aria-live="polite">
          {!result ? (
            <StateMessage title="No matchup yet"><p>Pick two teams, or enter both power ratings, to see the true line.</p></StateMessage>
          ) : (
            <div className="result">
              <h2>{labelB} {state.venue === 'home' ? 'at' : 'vs'} {labelA}</h2>
              <Bib
                muted={!hasPick}
                label="True line"
                value={lineLabel(Math.round(result.trueLine * 10) / 10, labelA, labelB)}
                note={result.marketSpread === null ? 'Enter the market spread to see the edge.' : recommendation}
              />
              {result.marketSpread !== null && (
                <dl className="figures">
                  <div><dt>Market</dt><dd className="num">{lineLabel(result.marketSpread, labelA, labelB)}</dd></div>
                  <div><dt>Edge, points</dt><dd className={`num ${result.edge! >= WALTERS_CFB.thresholds.lean ? 'pos' : ''}`}>{result.edge!.toFixed(1)}</dd></div>
                  {result.pick !== null && <div><dt>{pickLabel} covers</dt><dd className="num">{result.pickProbability!.toFixed(1)}%</dd></div>}
                </dl>
              )}
              {result.marketSpread !== null && result.cappedForBigSpread && (
                <p className="note"><b>Capped at Lean.</b> Games with {WALTERS_CFB.bigSpread}+ point lines are the least predictable: starters sit and garbage time decides it.</p>
              )}
              {result.marketSpread !== null && result.pick !== null && result.edge! >= WALTERS_CFB.thresholds.checkNews && (
                <p className="note"><b>Check the news.</b> A {result.edge!.toFixed(1)}-point edge usually means the market knows something the ratings don't. Look for QB, injury and suspension reports first.</p>
              )}

              <button type="button" className="btn btn-block" onClick={handleApplyToKelly} disabled={result.pick === null}>
                {result.pick !== null
                  ? <>Use {pickLabel} {spreadText(result.pickSpread!)} in Kelly <Icon name="arrow" /></>
                  : result.marketSpread === null
                    ? 'Enter a market spread to size a bet'
                    : 'No edge at this line'}
              </button>

              <Disclosure summary="How the line was built">
                <ul className="plain-list driver-list">
                  {([
                    ['Rating difference', result.breakdown.baseMargin],
                    ['Home field', result.breakdown.homeField],
                    [`${labelA} situation`, result.breakdown.situationalA],
                    [`${labelB} situation`, result.breakdown.situationalB],
                    [`${labelA} QB`, result.breakdown.injuriesA],
                    [`${labelB} QB`, result.breakdown.injuriesB],
                    ['Rivalry pull', result.breakdown.rivalryAdjustment],
                    [`Predicted margin, ${labelA} minus ${labelB}`, result.predictedMargin],
                  ] as [string, number][]).map(([label, value]) => (
                    <li key={label}><span>{label}</span><b className={`num ${value > 0 ? 'pos' : value < 0 ? 'neg' : ''}`}>{signed(value)}</b></li>
                  ))}
                </ul>
                <p className="field-hint">
                  Cover chance assumes the final margin lands within a normal spread of ±{result.sigma.toFixed(1)} points
                  of the projection. Pushes are ignored.
                </p>
              </Disclosure>
            </div>
          )}
        </div>
      </div>

      {/* Track record */}
      {record && record.picks > 0 && (
        <section className="panel" aria-label="Model track record">
          <h2>How the model has done</h2>
          <dl className="figures">
            <div><dt>Against the spread</dt><dd className="num">{record.wins}-{record.losses}{record.pushes ? `-${record.pushes}` : ''}</dd></div>
            <div><dt>Graded picks</dt><dd className="num">{record.picks}</dd></div>
            {record.withClose > 0 && <>
              <div><dt>Beat the closing line</dt><dd className="num">{record.beatClose} of {record.withClose}</dd></div>
              <div><dt>Average line value</dt><dd className="num">{signed(record.averageClv ?? 0)}<small>pts</small></dd></div>
            </>}
          </dl>
          <p className="field-hint">Lean or better, logged 72 hours before kickoff at the consensus line.</p>
        </section>
      )}

      <p className="field-hint">
        Power ratings blend SP+ and FPI (points against an average FBS team), plus {WALTERS_CFB.homeFieldAdvantage.toFixed(1)} for home
        field, then schedule, travel and QB factors. Lines of {WALTERS_CFB.bigSpread}+ cap at Lean.
        {data?.meta?.updatedAt && ` Week ${data.meta.week} slate updated ${shortDate(data.meta.updatedAt)}${data.meta.ratingsUpdatedAt ? `, ratings ${shortDate(data.meta.ratingsUpdatedAt)}` : ''}${data.meta.poll ? `. Ranks: ${data.meta.poll}` : ''}.`}
      </p>
    </div>
  );
};

export default WaltersEstimator;
