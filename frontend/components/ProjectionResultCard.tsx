import { useState } from "react";
import type { MLBProjectionResult, Lean } from "../utils/mlbProjection";
import { Confidence, Disclosure, Icon, Segmented, SplitLane } from "./ui";

/**
 * ProjectionResultCard
 * The MLB result: projected score, projection vs. book line, edge, lean and
 * confidence up front; drivers and risks behind a disclosure.
 */
type Props = {
  result: MLBProjectionResult;
  onUseInKelly?: (probabilityPercent: number, label: string) => void;
};

const LEAN_LABEL: Record<Lean, string> = {
  over: "Over",
  under: "Under",
  home: "Home moneyline",
  away: "Away moneyline",
  "no-bet": "No bet",
};

const sign = (n: number) => (n > 0 ? "+" : "");

export default function ProjectionResultCard({ result, onUseInKelly }: Props) {
  const [market, setMarket] = useState<"total" | "moneyline">("total");

  const { totals, moneyline } = result;
  const isTotal = market === "total";
  const lean: Lean = isTotal ? totals.lean : moneyline.lean;
  const confidence = isTotal ? totals.confidence : moneyline.confidence;
  const confLabel = isTotal ? totals.confidenceLabel : moneyline.confidenceLabel;
  const isNoBet = lean === "no-bet";
  const bestMlEdge = moneyline.homeEdge !== null && moneyline.awayEdge !== null ? Math.max(moneyline.homeEdge, moneyline.awayEdge) : null;

  const handleUseInKelly = () => {
    if (!onUseInKelly) return;
    if (isTotal) {
      const prob = lean === "under" ? totals.underProbability : totals.overProbability;
      onUseInKelly(prob, `${result.matchup} — ${lean === "under" ? "Under" : "Over"} ${totals.bookTotal ?? totals.projectedTotal.toFixed(1)}`);
    } else {
      const prob = lean === "away" ? moneyline.awayWinProbability : moneyline.homeWinProbability;
      const side = lean === "away" ? result.awayTeam : result.homeTeam;
      onUseInKelly(prob, `${result.matchup} — ${side} ML`);
    }
  };

  return (
    <div className="result" role="status" aria-live="polite">
      <h2>{result.matchup}</h2>
      <div className="scoreline">
        <div><span>{result.awayTeam}</span><b className="num">{totals.projectedAwayRuns.toFixed(1)}</b></div>
        <div><span>{result.homeTeam}</span><b className="num">{totals.projectedHomeRuns.toFixed(1)}</b></div>
      </div>

      <Segmented label="Market" value={market} onChange={setMarket} options={[{ value: "total", label: "Total" }, { value: "moneyline", label: "Moneyline" }]} className="seg-fill" />

      <div className={`bib ${isNoBet ? "bib-muted" : ""}`}>
        <p className="bib-label">{isTotal ? "Projected total" : "Model lean"}</p>
        <p className="bib-value">{isTotal ? totals.projectedTotal.toFixed(1) : `${Math.max(moneyline.homeWinProbability, moneyline.awayWinProbability).toFixed(0)}%`}</p>
        <p className="bib-note">{LEAN_LABEL[lean]}{isTotal && !isNoBet && totals.bookTotal !== null ? ` ${totals.bookTotal}` : ""}</p>
      </div>

      <dl className="figures">
        {isTotal ? <>
          <div><dt>Sportsbook line</dt><dd className="num">{totals.bookTotal !== null ? totals.bookTotal.toFixed(1) : "—"}</dd></div>
          <div><dt>Edge, runs</dt><dd className="num">{totals.edgeRuns !== null ? `${sign(totals.edgeRuns)}${totals.edgeRuns.toFixed(1)}` : "—"}</dd></div>
        </> : (
          <div><dt>Best edge</dt><dd className={`num ${bestMlEdge !== null && bestMlEdge > 0 ? "pos" : ""}`}>{bestMlEdge !== null ? `${sign(bestMlEdge)}${bestMlEdge.toFixed(1)}%` : "—"}</dd></div>
        )}
      </dl>

      {isTotal
        ? <SplitLane left={totals.overProbability} right={totals.underProbability} leftLabel="Over" rightLabel="Under" />
        : <SplitLane left={moneyline.awayWinProbability} right={moneyline.homeWinProbability} leftLabel={result.awayTeam} rightLabel={result.homeTeam} />}

      <Confidence score={confidence} label={confLabel} />

      {isNoBet && <p className="note"><b>No bet.</b> Too close to the line, or not enough data.</p>}

      {!isNoBet && onUseInKelly && (
        <button type="button" className="btn btn-block" onClick={handleUseInKelly}>Use in Kelly Calculator <Icon name="arrow" /></button>
      )}

      <Disclosure summary="Why this projection?">
        <h4>Main drivers</h4>
        {result.drivers.length ? <ul className="plain-list driver-list">{result.drivers.map((d, i) => <li key={i}><span>{d.factor}</span><span>{d.detail}</span></li>)}</ul> : <p>No single factor stands out from average.</p>}
        <h4>Risk factors</h4>
        {result.riskFactors.length ? <ul className="plain-list">{result.riskFactors.map((r, i) => <li key={i}>{r}</li>)}</ul> : <p>No major risk flags.</p>}
        <p className="field-hint">Data completeness: {(result.dataCompleteness * 100).toFixed(0)}%</p>
      </Disclosure>
    </div>
  );
}
