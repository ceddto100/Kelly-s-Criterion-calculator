import React from "react";
import { BoxScore, type BoxRow } from "../components/ui";

export type BasketballStats = {
  teamPointsFor: string;
  opponentPointsFor: string;
  teamPointsAgainst: string;
  opponentPointsAgainst: string;
  teamFgPct: string;
  opponentFgPct: string;
  teamReboundMargin: string;
  opponentReboundMargin: string;
  teamTurnoverMargin: string;
  opponentTurnoverMargin: string;
  teamPace: string;
  opponentPace: string;
  team3PRate: string;
  opponent3PRate: string;
  team3PPct: string;
  opponent3PPct: string;
  teamAName?: string;
  teamBName?: string;
};

type Props = {
  stats: BasketballStats;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
};

const ROWS: BoxRow[] = [
  { label: "Points per game", a: "teamPointsFor", b: "opponentPointsFor", placeholder: ["115.3", "112.1"], better: "high" },
  { label: "Points allowed", a: "teamPointsAgainst", b: "opponentPointsAgainst", placeholder: ["110.8", "114.5"], better: "low" },
  { label: "Field goal %", a: "teamFgPct", b: "opponentFgPct", placeholder: ["48.7", "46.5"], better: "high" },
  { label: "Rebound margin", a: "teamReboundMargin", b: "opponentReboundMargin", placeholder: ["3.5", "-1.2"], better: "high" },
  { label: "Turnover margin", a: "teamTurnoverMargin", b: "opponentTurnoverMargin", placeholder: ["2.1", "-0.8"], better: "high" },
  { label: "Pace", note: "possessions per game", a: "teamPace", b: "opponentPace", placeholder: ["100.5", "98.2"] },
  { label: "3-point %", a: "team3PPct", b: "opponent3PPct", placeholder: ["36.5", "35.0"], better: "high" },
  { label: "3-point rate", note: "3PA / FGA, e.g. 0.40", a: "team3PRate", b: "opponent3PRate", placeholder: ["0.40", "0.38"] },
];

export default function BasketballEstimator({ stats, onChange }: Props) {
  return <BoxScore rows={ROWS} values={stats} onChange={onChange} teamA={stats.teamAName} teamB={stats.teamBName} fallbackA="Your team" fallbackB="Opponent" />;
}
