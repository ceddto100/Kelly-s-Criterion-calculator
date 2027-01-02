import React from "react";
import { BoxScore, type BoxRow } from "../components/ui";

export type FootballStats = {
  teamPointsFor: string;
  opponentPointsFor: string;
  teamPointsAgainst: string;
  opponentPointsAgainst: string;
  teamOffYards: string;
  opponentOffYards: string;
  teamDefYards: string;
  opponentDefYards: string;
  teamTurnoverDiff: string;
  opponentTurnoverDiff: string;
  teamAName?: string;
  teamBName?: string;
};

type Props = {
  stats: FootballStats;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
};

const ROWS: BoxRow[] = [
  { label: "Points per game", a: "teamPointsFor", b: "opponentPointsFor", placeholder: ["26.1", "22.5"], step: "0.1", better: "high" },
  { label: "Points allowed", a: "teamPointsAgainst", b: "opponentPointsAgainst", placeholder: ["20.8", "23.1"], step: "0.1", better: "low" },
  { label: "Yards gained", note: "per game", a: "teamOffYards", b: "opponentOffYards", placeholder: ["385.2", "350.7"], step: "0.1", better: "high" },
  { label: "Yards allowed", note: "per game", a: "teamDefYards", b: "opponentDefYards", placeholder: ["330.1", "365.4"], step: "0.1", better: "low" },
  { label: "Turnover diff.", note: "season", a: "teamTurnoverDiff", b: "opponentTurnoverDiff", placeholder: ["7", "-2"], step: "1", better: "high" },
];

export default function FootballEstimator({ stats, onChange }: Props) {
  return <BoxScore rows={ROWS} values={stats} onChange={onChange} teamA={stats.teamAName} teamB={stats.teamBName} fallbackA="Your team" fallbackB="Opponent" />;
}
