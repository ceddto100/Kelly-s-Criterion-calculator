import React from "react";
import { BoxScore, type BoxRow } from "../components/ui";

export type HockeyStats = {
  homeXgf60: string;      // Home Expected Goals For per 60
  homeXga60: string;      // Home Expected Goals Against per 60
  homeGsax60: string;     // Home Goalie GSAx per 60
  homeHdcf60: string;     // Home High Danger Chances For per 60
  homePP: string;         // Home Power Play Percentage
  homePK: string;         // Home Penalty Kill Percentage
  homeTimesShorthanded: string;  // Home Times Shorthanded Per Game
  awayXgf60: string;      // Away Expected Goals For per 60
  awayXga60: string;      // Away Expected Goals Against per 60
  awayGsax60: string;     // Away Goalie GSAx per 60
  awayHdcf60: string;     // Away High Danger Chances For per 60
  awayPP: string;         // Away Power Play Percentage
  awayPK: string;         // Away Penalty Kill Percentage
  awayTimesShorthanded: string;  // Away Times Shorthanded Per Game
  teamAName?: string;
  teamBName?: string;
};

type Props = {
  stats: HockeyStats;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
};

const ROWS: BoxRow[] = [
  { label: "xGF/60", note: "expected goals for", a: "homeXgf60", b: "awayXgf60", placeholder: ["2.85", "2.70"], step: "0.01", better: "high" },
  { label: "xGA/60", note: "expected goals against", a: "homeXga60", b: "awayXga60", placeholder: ["2.55", "2.80"], step: "0.01", better: "low" },
  { label: "GSAx/60", note: "goalie saves above expected", a: "homeGsax60", b: "awayGsax60", placeholder: ["0.15", "-0.05"], step: "0.01", better: "high" },
  { label: "HDCF/60", note: "high-danger chances", a: "homeHdcf60", b: "awayHdcf60", placeholder: ["12.5", "11.8"], step: "0.1", better: "high" },
  { label: "Power play %", a: "homePP", b: "awayPP", placeholder: ["22.5", "20.0"], step: "0.1", better: "high" },
  { label: "Penalty kill %", a: "homePK", b: "awayPK", placeholder: ["80.5", "78.0"], step: "0.1", better: "high" },
  { label: "Times shorthanded", note: "per game", a: "homeTimesShorthanded", b: "awayTimesShorthanded", placeholder: ["3.2", "3.0"], step: "0.1", better: "low" },
];

export default function HockeyEstimator({ stats, onChange }: Props) {
  return <BoxScore rows={ROWS} values={stats} onChange={onChange} teamA={stats.teamAName} teamB={stats.teamBName} fallbackA="Home" fallbackB="Away" />;
}
