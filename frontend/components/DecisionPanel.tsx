import type { DecisionResult } from "../utils/decision";
import { Confidence, Disclosure, EdgeLane } from "./ui";

/**
 * DecisionPanel
 * The shared decision layer for spread/total results: bet / pass / no-bet, the
 * edge against the fair line on a lane, a confidence meter, and the reasons.
 */
const VERDICT: Record<DecisionResult["recommendation"], string> = {
  bet: "Possible edge",
  pass: "Pass",
  "no-bet": "No bet",
};

export default function DecisionPanel({
  decision,
  riskFactors = [],
}: {
  decision: DecisionResult;
  riskFactors?: string[];
}) {
  const edge = decision.edgePct;
  return (
    <div className="decision">
      <div className="decision-head">
        <span className={`verdict verdict-${decision.recommendation}`}>{VERDICT[decision.recommendation]}</span>
        <span className="decision-edge">Edge <b className={`num ${edge > 0 ? "pos" : "neg"}`}>{edge > 0 ? "+" : ""}{edge.toFixed(1)}%</b></span>
      </div>
      <EdgeLane model={decision.fairImpliedPct + edge} market={decision.fairImpliedPct} marketLabel="Fair line" />
      <Confidence score={decision.confidence} label={decision.confidenceLabel} />
      <p className="decision-summary">{decision.summary}</p>
      {riskFactors.length > 0 && (
        <Disclosure summary={`Risk factors (${riskFactors.length})`}>
          <ul className="plain-list">{riskFactors.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </Disclosure>
      )}
    </div>
  );
}
