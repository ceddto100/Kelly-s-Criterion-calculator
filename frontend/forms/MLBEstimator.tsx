import React, { useEffect, useMemo, useState } from "react";
import { projectMLBGame, type MLBProjectionInput, type WindDirection } from "../utils/mlbProjection";
import ProjectionResultCard from "../components/ProjectionResultCard";
import { BoxScore, Disclosure, Field, StateMessage, type BoxRow } from "../components/ui";
import {
  loadMLBStats,
  findPitcherRow,
  type MLBStats,
  type MLBTeamRow,
} from "../utils/mlbStatsLoader";

/**
 * MLBEstimator
 * Self-contained MLB over/under + moneyline projector. Holds its own form
 * state, runs the explainable run-projection engine client-side, and renders a
 * modern result card. Kept separate from the football/basketball/hockey flow so
 * baseball's richer inputs (pitching, bullpen, park, weather, lineup) don't
 * complicate the other sports.
 *
 * Inputs follow the engine's "manual inputs + sensible defaults" contract: only
 * a couple of fields are required to get a projection; anything omitted falls
 * back to neutral and lowers the confidence score.
 */

type Props = {
  onUseInKelly?: (probabilityPercent: number, label: string) => void;
  /**
   * Pre-filled field values (e.g. from a "Today's Games" card). When this object
   * changes the form re-seeds and auto-runs the projection so the user lands on
   * a result immediately.
   */
  initialFields?: FieldState | null;
};

type FieldState = Record<string, string>;

const num = (v: string): number | undefined => {
  if (v === undefined || v.trim() === "") return undefined;
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : undefined;
};

const yesField = (v?: string): boolean | undefined =>
  v === undefined ? undefined : v === "yes";

// Assemble the engine input from the flat field state. Shared by the manual
// "Run Projection" button and the auto-run when fields are pre-filled.
function buildInput(f: FieldState): MLBProjectionInput {
  return {
    home: {
      name: f.homeName?.trim() || "Home",
      offense: {
        wrcPlus: num(f.homeWrc),
        woba: num(f.homeWoba),
        ops: num(f.homeOps),
        runsPerGame: num(f.homeRpg),
        recentRunsPerGame: num(f.homeRecentRpg),
      },
      starter: {
        siera: num(f.homeSierra),
        xfip: num(f.homeXfip),
        fip: num(f.homeFip),
        era: num(f.homeEra),
        confirmed: yesField(f.homeStarterConfirmed),
      },
      bullpen: {
        fip: num(f.homeBpFip),
        era: num(f.homeBpEra),
        whip: num(f.homeBpWhip),
        inningsLast1d: num(f.homeBpIp1),
        inningsLast3d: num(f.homeBpIp3),
        closerAvailable: yesField(f.homeCloser),
      },
      lineup: {
        confirmed: yesField(f.homeLineupConfirmed),
        starsOut: num(f.homeStarsOut),
        platoonAdvantage: yesField(f.homePlatoon),
      },
    },
    away: {
      name: f.awayName?.trim() || "Away",
      offense: {
        wrcPlus: num(f.awayWrc),
        woba: num(f.awayWoba),
        ops: num(f.awayOps),
        runsPerGame: num(f.awayRpg),
        recentRunsPerGame: num(f.awayRecentRpg),
      },
      starter: {
        siera: num(f.awaySierra),
        xfip: num(f.awayXfip),
        fip: num(f.awayFip),
        era: num(f.awayEra),
        confirmed: yesField(f.awayStarterConfirmed),
      },
      bullpen: {
        fip: num(f.awayBpFip),
        era: num(f.awayBpEra),
        whip: num(f.awayBpWhip),
        inningsLast1d: num(f.awayBpIp1),
        inningsLast3d: num(f.awayBpIp3),
        closerAvailable: yesField(f.awayCloser),
      },
      lineup: {
        confirmed: yesField(f.awayLineupConfirmed),
        starsOut: num(f.awayStarsOut),
        platoonAdvantage: yesField(f.awayPlatoon),
      },
    },
    environment: {
      parkFactor: num(f.parkFactor),
      temperatureF: num(f.temperatureF),
      windSpeedMph: num(f.windSpeedMph),
      windDirection: (f.windDirection as WindDirection) || undefined,
      roofClosed: yesField(f.roofClosed),
      weatherReliable: yesField(f.weatherReliable),
    },
    line: {
      total: num(f.bookTotal),
      homeMoneyline: num(f.homeMoneyline),
      awayMoneyline: num(f.awayMoneyline),
    },
  };
}

// At least one offense signal per team is required to project. wOBA and season
// R/G count too — the engine accepts them, so the gate must as well.
function canProject(f: FieldState): boolean {
  const offense = (side: "home" | "away") =>
    num(f[`${side}Wrc`]) ??
    num(f[`${side}Woba`]) ??
    num(f[`${side}Ops`]) ??
    num(f[`${side}Rpg`]) ??
    num(f[`${side}RecentRpg`]);
  return offense("home") !== undefined && offense("away") !== undefined;
}

/** Fill the form from a team's CSV row (offense + bullpen +, for home, park). */
function fieldsFromTeamRow(row: MLBTeamRow, side: "home" | "away"): FieldState {
  const s = (v: number | undefined, dp?: number) =>
    v === undefined || !Number.isFinite(v) ? "" : dp === undefined ? String(Math.round(v * 100) / 100) : v.toFixed(dp);
  const out: FieldState = {
    [`${side}Name`]: row.team,
    [`${side}Wrc`]: s(row.wrcPlus, 1),
    [`${side}Woba`]: s(row.woba, 3),
    [`${side}Ops`]: s(row.ops, 3),
    [`${side}Rpg`]: s(row.runsPerGame, 2),
    [`${side}RecentRpg`]: s(row.recentRunsPerGame, 2),
    [`${side}BpFip`]: s(row.bullpenFip, 2),
    [`${side}BpEra`]: s(row.bullpenEra, 2),
    [`${side}BpWhip`]: s(row.bullpenWhip, 2),
    [`${side}BpIp1`]: s(row.inningsLast1d, 1),
    [`${side}BpIp3`]: s(row.inningsLast3d, 1),
  };
  if (row.closerAvailable !== undefined) {
    out[`${side}Closer`] = row.closerAvailable ? "yes" : "no";
  }
  // The ballpark is a property of the HOME team's venue.
  if (side === "home") {
    if (row.parkFactor !== undefined) out.parkFactor = s(row.parkFactor);
    const domed = row.roofType === "Dome" || row.roofType === "Closed";
    if (row.roofType) out.roofClosed = domed ? "yes" : "no";
  }
  return out;
}

/** Fill the starter fields from a pitcher's CSV row. */
function fieldsFromPitcher(stats: MLBStats, name: string, side: "home" | "away", abbr?: string) {
  const p = findPitcherRow(stats.pitchers, name, abbr);
  const s = (v: number | undefined) => (v === undefined ? "" : v.toFixed(2));
  if (!p) return { [`${side}StarterConfirmed`]: "" } as FieldState;
  return {
    [`${side}Era`]: s(p.era),
    [`${side}Fip`]: s(p.fip),
    [`${side}Xfip`]: s(p.xfip),
    [`${side}Sierra`]: s(p.siera),
    [`${side}StarterConfirmed`]: "yes",
  } as FieldState;
}

const EXAMPLE: FieldState = {
  homeName: "Dodgers",
  awayName: "Rockies",
  bookTotal: "9.5",
  homeMoneyline: "-160",
  awayMoneyline: "140",
  homeWrc: "112",
  awayWrc: "94",
  homeWoba: "0.330",
  awayWoba: "0.305",
  homeOps: "0.760",
  awayOps: "0.700",
  homeRpg: "4.90",
  awayRpg: "4.10",
  homeRecentRpg: "5.1",
  awayRecentRpg: "3.9",
  homeSierra: "3.40",
  homeXfip: "3.50",
  homeFip: "3.55",
  awaySierra: "4.70",
  awayXfip: "4.75",
  awayFip: "4.85",
  homeStarterConfirmed: "yes",
  awayStarterConfirmed: "yes",
  homeBpFip: "3.70",
  awayBpFip: "4.40",
  homeBpEra: "3.80",
  awayBpEra: "4.55",
  homeBpWhip: "1.22",
  awayBpWhip: "1.38",
  homeBpIp1: "1.0",
  awayBpIp1: "3.5",
  homeCloser: "yes",
  awayCloser: "yes",
  parkFactor: "104",
  temperatureF: "78",
  windSpeedMph: "8",
  windDirection: "out",
  roofClosed: "no",
  homeLineupConfirmed: "yes",
  awayLineupConfirmed: "yes",
  homeStarsOut: "0",
  awayStarsOut: "0",
};

export default function MLBEstimator({ onUseInKelly, initialFields }: Props) {
  const [f, setF] = useState<FieldState>(() =>
    initialFields ? { windDirection: "out", ...initialFields } : { windDirection: "out" },
  );
  const [result, setResult] = useState<ReturnType<typeof projectMLBGame> | null>(null);

  // Team/pitcher CSVs, loaded once and shared with Today's Games via the same
  // cached loader. Failure is non-fatal: the form still works fully by hand.
  const [stats, setStats] = useState<MLBStats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    loadMLBStats()
      .then((s) => alive && setStats(s))
      .catch((e) => alive && setStatsError(e instanceof Error ? e.message : "unavailable"));
    return () => {
      alive = false;
    };
  }, []);

  // Re-seed + auto-run whenever a new pre-fill arrives (e.g. a Today's Games tap).
  useEffect(() => {
    if (!initialFields) return;
    const seeded: FieldState = { windDirection: "out", ...initialFields };
    setF(seeded);
    setResult(canProject(seeded) ? projectMLBGame(buildInput(seeded)) : null);
  }, [initialFields]);

  const set = (name: string, value: string) => setF((prev) => ({ ...prev, [name]: value }));
  const onChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    set(e.target.name, e.target.value);

  /** Picking a team autofills every stat that team's CSV rows provide. */
  const pickTeam = (side: "home" | "away", abbreviation: string) => {
    if (!stats) return;
    const row = stats.teams.find((t) => t.abbreviation === abbreviation);
    setF((prev) => {
      if (!row) return { ...prev, [`${side}Name`]: "", [`${side}Abbr`]: "" };
      return { ...prev, [`${side}Abbr`]: abbreviation, ...fieldsFromTeamRow(row, side) };
    });
    setResult(null);
  };

  /** Picking a probable starter autofills their ERA/FIP/xFIP/SIERA. */
  const pickStarter = (side: "home" | "away", name: string) => {
    setF((prev) => {
      const next = { ...prev, [`${side}Starter`]: name };
      if (!stats || !name) return next;
      return { ...next, ...fieldsFromPitcher(stats, name, side, prev[`${side}Abbr`]) };
    });
    setResult(null);
  };

  // Only offer pitchers from the selected team, so the dropdown stays usable
  // with ~770 pitchers loaded.
  const pitchersFor = (side: "home" | "away") => {
    const abbr = f[`${side}Abbr`];
    if (!stats || !abbr) return [];
    return stats.pitchers
      .filter((p) => p.abbreviation === abbr)
      .sort((a, b) => a.pitcher.localeCompare(b.pitcher));
  };

  const canCalculate = useMemo(() => canProject(f), [f]);

  const handleCalculate = () => {
    setResult(projectMLBGame(buildInput(f)));
  };

  const teamOptions = stats?.teams ?? [];

  const loadExample = () => { setF({ ...EXAMPLE }); setResult(null); };
  const box = { values: f, onChange, teamA: f.homeName, teamB: f.awayName, fallbackA: "Home", fallbackB: "Away" };

  return (
    <div className="tool">
      <div className="panel tool-main">
        <div className="section-head">
          <h2>Matchup</h2>
          <button type="button" className="link-btn" onClick={loadExample}>Load example</button>
        </div>

        {/* Picking a team or starter autofills every stat its CSV rows provide. */}
        <div className="field-row">
          {(["home", "away"] as const).map((side) => {
            const label = side === "home" ? "Home" : "Away";
            return (
              <div key={side} className="stack-tight">
                <Field label={`${label} team`} htmlFor={`mlb-${side}-team`}>
                  <select id={`mlb-${side}-team`} className="input" value={f[`${side}Abbr`] || ""} onChange={(e) => pickTeam(side, e.target.value)} disabled={!stats}>
                    <option value="">{stats ? `Choose ${side}` : statsError ? "Teams unavailable" : "Loading teams…"}</option>
                    {teamOptions.map((t) => <option key={t.abbreviation} value={t.abbreviation}>{t.team}</option>)}
                  </select>
                </Field>
                <Field label={`${label} starter`} htmlFor={`mlb-${side}-starter`}>
                  <select id={`mlb-${side}-starter`} className="input" value={f[`${side}Starter`] || ""} onChange={(e) => pickStarter(side, e.target.value)} disabled={!f[`${side}Abbr`]}>
                    <option value="">{f[`${side}Abbr`] ? "Choose starter" : "Pick a team first"}</option>
                    {pitchersFor(side).map((p) => <option key={p.pitcher} value={p.pitcher}>{p.pitcher}</option>)}
                  </select>
                </Field>
                <Field label={`${label} name`} htmlFor={`mlb-${side}-name`}>
                  <input id={`mlb-${side}-name`} className="input" name={`${side}Name`} value={f[`${side}Name`] || ""} onChange={onChange} placeholder={label} />
                </Field>
              </div>
            );
          })}
        </div>
        {statsError && <p className="alert" role="alert">Team stats didn't load ({statsError}). You can still enter them by hand below.</p>}

        <Field label="Sportsbook total" htmlFor="mlb-total" hint="The over/under in runs.">
          <input id="mlb-total" type="number" step="0.5" className="input num input-lg" name="bookTotal" value={f.bookTotal || ""} onChange={onChange} placeholder="8.5" />
        </Field>

        <h2>Offense</h2>
        <BoxScore rows={OFFENSE} {...box} />

        <h2>Starting pitchers</h2>
        <BoxScore rows={STARTERS} {...box} />
        <div className="box"><YesNoRow label="Starter confirmed?" field="StarterConfirmed" f={f} onChange={onChange} /></div>

        <Disclosure summary="Bullpen, ballpark, weather, lineup and moneyline">
          <p className="field-hint">Optional, but every blank lowers the model's confidence.</p>
          <h3>Bullpen</h3>
          <BoxScore rows={BULLPEN} {...box} />
          <div className="box"><YesNoRow label="Closer available?" field="Closer" f={f} onChange={onChange} /></div>

          <h3>Ballpark and weather</h3>
          <div className="field-row field-row-3">
            <Field label="Park factor" htmlFor="mlb-park" hint="100 is neutral, Coors is about 112."><input id="mlb-park" className="input num" type="number" name="parkFactor" value={f.parkFactor || ""} onChange={onChange} placeholder="100" /></Field>
            <Field label="Temperature (°F)" htmlFor="mlb-temp"><input id="mlb-temp" className="input num" type="number" name="temperatureF" value={f.temperatureF || ""} onChange={onChange} placeholder="70" /></Field>
            <Field label="Wind (mph)" htmlFor="mlb-wind"><input id="mlb-wind" className="input num" type="number" name="windSpeedMph" value={f.windSpeedMph || ""} onChange={onChange} placeholder="8" /></Field>
            <Field label="Wind direction" htmlFor="mlb-winddir">
              <select id="mlb-winddir" className="input" name="windDirection" value={f.windDirection || "out"} onChange={onChange}>
                <option value="out">Blowing out</option>
                <option value="in">Blowing in</option>
                <option value="crosswind">Crosswind</option>
                <option value="none">None / calm</option>
              </select>
            </Field>
            <Field label="Roof closed?" htmlFor="mlb-roof"><YesNo id="mlb-roof" name="roofClosed" value={f.roofClosed} onChange={onChange} /></Field>
            <Field label="Forecast reliable?" htmlFor="mlb-forecast" hint="No for a retractable roof."><YesNo id="mlb-forecast" name="weatherReliable" value={f.weatherReliable} onChange={onChange} /></Field>
          </div>

          <h3>Lineups</h3>
          <BoxScore rows={LINEUP} {...box} />
          <div className="box">
            <YesNoRow label="Lineup confirmed?" field="LineupConfirmed" f={f} onChange={onChange} />
            <YesNoRow label="Platoon edge?" field="Platoon" f={f} onChange={onChange} />
          </div>

          <h3>Moneyline</h3>
          <BoxScore rows={MONEYLINE} {...box} />
        </Disclosure>

        <div className="actions">
          <button type="button" className="btn btn-grow" onClick={handleCalculate} disabled={!canCalculate}>Run projection</button>
        </div>
        {!canCalculate && <p className="field-hint" role="status">Pick both teams, or enter one offense stat (wRC+, wOBA, OPS or runs per game) for each.</p>}
      </div>

      <div className="panel tool-side">
        {result
          ? <ProjectionResultCard result={result} onUseInKelly={onUseInKelly} />
          : <StateMessage title={canCalculate ? "Ready to project" : "No game loaded"}><p>{canCalculate ? "Press Run projection for the score, the lean and the model's confidence." : "Pick two teams and their starters. The projected score and the lean land here."}</p></StateMessage>}
      </div>
    </div>
  );
}

const OFFENSE: BoxRow[] = [
  { label: "wRC+", note: "100 is average", a: "homeWrc", b: "awayWrc", placeholder: ["105", "98"], better: "high" },
  { label: "wOBA", note: "optional", a: "homeWoba", b: "awayWoba", placeholder: ["0.320", "0.310"], step: "0.001", better: "high" },
  { label: "OPS", note: "optional", a: "homeOps", b: "awayOps", placeholder: ["0.740", "0.710"], step: "0.001", better: "high" },
  { label: "Runs per game", note: "season", a: "homeRpg", b: "awayRpg", placeholder: ["4.6", "4.2"], step: "0.01", better: "high" },
  { label: "Runs per game", note: "last 3 weeks", a: "homeRecentRpg", b: "awayRecentRpg", placeholder: ["4.8", "4.1"], step: "0.1", better: "high" },
];
const STARTERS: BoxRow[] = [
  { label: "SIERA", note: "best predictor", a: "homeSierra", b: "awaySierra", placeholder: ["3.80", "4.20"], step: "0.01", better: "low" },
  { label: "xFIP", a: "homeXfip", b: "awayXfip", placeholder: ["3.85", "4.25"], step: "0.01", better: "low" },
  { label: "FIP", a: "homeFip", b: "awayFip", placeholder: ["3.90", "4.30"], step: "0.01", better: "low" },
  { label: "ERA", note: "season", a: "homeEra", b: "awayEra", placeholder: ["3.85", "4.25"], step: "0.01", better: "low" },
];
const BULLPEN: BoxRow[] = [
  { label: "FIP", a: "homeBpFip", b: "awayBpFip", placeholder: ["3.95", "4.10"], step: "0.01", better: "low" },
  { label: "ERA", a: "homeBpEra", b: "awayBpEra", placeholder: ["4.00", "4.20"], step: "0.01", better: "low" },
  { label: "WHIP", a: "homeBpWhip", b: "awayBpWhip", placeholder: ["1.30", "1.35"], step: "0.01", better: "low" },
  { label: "Relief innings", note: "last day", a: "homeBpIp1", b: "awayBpIp1", placeholder: ["1.0", "3.0"], step: "0.1", better: "low" },
  { label: "Relief innings", note: "last 3 days", a: "homeBpIp3", b: "awayBpIp3", placeholder: ["6.0", "10.0"], step: "0.1", better: "low" },
];
const LINEUP: BoxRow[] = [{ label: "Star hitters out", a: "homeStarsOut", b: "awayStarsOut", placeholder: ["0", "0"], better: "low" }];
const MONEYLINE: BoxRow[] = [{ label: "American odds", a: "homeMoneyline", b: "awayMoneyline", placeholder: ["-140", "+120"] }];

type SelectChange = (e: React.ChangeEvent<HTMLSelectElement>) => void;

function YesNo({ name, value, onChange, id, label }: { name: string; value?: string; onChange: SelectChange; id?: string; label?: string }) {
  return (
    <select id={id} aria-label={label} className="input" name={name} value={value || ""} onChange={onChange}>
      <option value="">Unknown</option>
      <option value="yes">Yes</option>
      <option value="no">No</option>
    </select>
  );
}

function YesNoRow({ label, field, f, onChange }: { label: string; field: string; f: FieldState; onChange: SelectChange }) {
  return (
    <div className="box-row">
      <YesNo name={`home${field}`} value={f[`home${field}`]} onChange={onChange} label={`${label} Home`} />
      <span>{label}</span>
      <YesNo name={`away${field}`} value={f[`away${field}`]} onChange={onChange} label={`${label} Away`} />
    </div>
  );
}
