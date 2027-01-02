import { useEffect, useState } from 'react';
import { AutoTeamLogo } from './TeamLogo';
import { Icon, Loading, ResultChip, StateMessage } from './ui';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || '';
const POLL_MS = 30000;

export type Result = 'win' | 'loss' | 'push';
interface Side { name: string; abbr: string; score: number | null; logo?: string }
export interface TopPick {
  id: string; sport: string; pick: string; market: string;
  edge: number | null; probability: number | null; stake: number;
  home: Side; away: Side;
  status: 'scheduled' | 'in_progress' | 'final' | 'unknown';
  statusDetail: string; startTime: string | null;
  result: Result | null; currentGrade: Result | null; profit: number | null;
}
interface TopPicksResponse { day: string | null; picks: TopPick[] }

const money = (n: number) => {
  const abs = Math.abs(n).toLocaleString(undefined, { style: 'currency', currency: 'USD' });
  return n < 0 ? `-${abs}` : n > 0 ? `+${abs}` : abs;
};

function clock(p: TopPick) {
  if (p.status === 'final') return p.statusDetail && /final/i.test(p.statusDetail) ? p.statusDetail : 'Final';
  if (p.status === 'in_progress') return p.statusDetail || 'Live';
  if (p.status === 'scheduled' && p.startTime) {
    const d = new Date(p.startTime);
    const sameDay = d.toDateString() === new Date().toDateString();
    return (sameDay ? '' : d.toLocaleDateString(undefined, { weekday: 'short' }) + ' ') +
      d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  }
  return p.statusDetail || 'Awaiting game';
}

/** Graded result, or how the bet stands right now while the game is live. */
export function GradeChip({ result, live, grade }: { result: Result | null; live: boolean; grade: Result | null }) {
  if (result) return <ResultChip result={result} />;
  if (live) return <ResultChip result="live">{grade === 'win' ? 'Winning' : grade === 'loss' ? 'Losing' : grade === 'push' ? 'Level' : 'Live'}</ResultChip>;
  return <ResultChip result="pending" />;
}

/** Away over home with scores; the side in front is set heavier. */
export function GameLines({ sport, away, home }: { sport: string; away: { name: string; abbr?: string; score: number | null; logo?: string }; home: { name: string; abbr?: string; score: number | null; logo?: string } }) {
  const scored = away.score !== null && home.score !== null;
  return (
    <div className="game-lines">
      {[away, home].map((s, i) => {
        const other = i ? away : home;
        return (
          <div key={i} className={scored && s.score! > other.score! ? 'is-ahead' : ''}>
            <AutoTeamLogo sport={sport} name={s.name} abbr={s.abbr || ''} src={s.logo || null} size={22} />
            <span>{s.name}</span>
            {s.score !== null && <b className="num">{s.score}</b>}
          </div>
        );
      })}
    </div>
  );
}

/**
 * The highest-edge bets from the latest auto-log run as a start list: one lane
 * per pick, lane length proportional to its edge, with live and final scores.
 */
export function TopEdgePicks() {
  const [data, setData] = useState<TopPicksResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      fetch(`${BACKEND_URL}/api/track-record/top-picks`, { cache: 'no-store' })
        .then(r => r.ok ? r.json() : Promise.reject())
        .then((d: TopPicksResponse) => {
          if (!active) return;
          if (!d || !Array.isArray(d.picks)) { setFailed(true); return; }
          setData(d); setFailed(false);
          // Keep scores fresh until every game is final.
          if (d.picks.some(p => !p.result)) timer = setTimeout(tick, POLL_MS);
        })
        .catch(() => { if (active) { setFailed(true); timer = setTimeout(tick, POLL_MS * 2); } });
    };
    // Skip polls while the tab is hidden; resume on the next tick.
    const tick = () => { if (document.visibilityState === 'hidden') timer = setTimeout(tick, POLL_MS); else load(); };
    load();
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, [attempt]);

  if (!data) {
    return (
      <section className="panel" aria-busy={!failed}>
        <h2>Biggest edges</h2>
        {failed
          ? <StateMessage kind="error" title="The picks didn't load" action={<button type="button" className="btn btn-quiet" onClick={() => { setFailed(false); setAttempt(a => a + 1); }}><Icon name="refresh" /> Try again</button>} />
          : <Loading label="Loading top picks…" rows={5} />}
      </section>
    );
  }
  if (!data.picks.length) {
    return <section className="panel"><h2>Biggest edges</h2><StateMessage title="No bets on the board"><p>Nothing has cleared its break-even price yet. The next run fills this in.</p></StateMessage></section>;
  }

  const settled = data.picks.filter(p => p.result);
  const wins = settled.filter(p => p.result === 'win').length;
  const losses = settled.filter(p => p.result === 'loss').length;
  const pushes = settled.length - wins - losses;
  const liveCount = data.picks.filter(p => !p.result && p.status === 'in_progress').length;
  const day = data.day ? new Date(data.day + 'T12:00:00') : null;
  const isToday = !!day && day.toDateString() === new Date().toDateString();
  const dayLabel = day ? day.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }) : '';
  const maxEdge = Math.max(1, ...data.picks.map(p => p.edge ?? 0));

  return (
    <section className="panel" aria-label="Biggest edges">
      <div className="section-head">
        <div>
          <h2>{isToday ? "Today's" : 'Latest'} biggest edges</h2>
          <p className="muted">{dayLabel}{dayLabel ? '. ' : ''}{liveCount ? `${liveCount} live now.` : settled.length ? `Went ${wins}-${losses}${pushes ? `-${pushes}` : ''}.` : 'Logged automatically, graded from final scores.'}</p>
        </div>
      </div>
      <ol className="startlist">
        {data.picks.map((p, i) => (
          <li key={p.id}>
            <span className="startlist-n num" aria-hidden="true">{i + 1}</span>
            <div className="startlist-pick"><strong>{p.pick}</strong><span><Icon name={p.sport} size={16} /> {p.sport}, {clock(p)}</span></div>
            <GameLines sport={p.sport} away={p.away} home={p.home} />
            <div className="startlist-edge">
              {p.edge !== null && <>
                <b className={`num ${p.edge > 0 ? 'pos' : 'neg'}`}>{p.edge > 0 ? '+' : ''}{p.edge.toFixed(1)}%</b>
                <span className="startlist-lane" aria-hidden="true"><i style={{ width: `${Math.max(3, Math.max(0, p.edge) / maxEdge * 100)}%` }} /></span>
              </>}
              <small>{p.probability !== null ? `edge at ${p.probability.toFixed(1)}% to win` : 'edge'}</small>
            </div>
            <div className="startlist-end">
              <GradeChip result={p.result} live={p.status === 'in_progress'} grade={p.currentGrade} />
              <span>{p.profit !== null ? <b className={`num ${p.profit > 0 ? 'pos' : p.profit < 0 ? 'neg' : ''}`}>{money(p.profit)}</b> : <><b className="num">{money(p.stake).replace('+', '')}</b> stake</>}</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default TopEdgePicks;
