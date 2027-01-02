import { useEffect, useState } from 'react';
import { GameLines, GradeChip, type Result } from './TopEdgePicks';
import { EdgeLane, Icon, Loading, StateMessage } from './ui';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || '';
const POLL_MS = 60000;
const SHOW = 6;

interface Side { name: string; score: number | null; logo?: string }
interface Lean {
  id: string; sport: string; market: 'spread' | 'total'; pick: string;
  modelPct: number; marketPct: number; gap: number;
  odds: number | null; breakEven: number | null; priceFromBook: boolean | null;
  home: Side; away: Side;
  status: 'scheduled' | 'in_progress' | 'final' | 'postponed' | 'unknown';
  statusDetail: string; startTime: string | null;
  result: Result | null; currentGrade: Result | null;
}
interface Record_ { wins: number; losses: number; pushes: number; winRate: number | null; since: string | null;
  priced: { leans: number; units: number; breakEven: number } | null;
  bySport: { sport: string; wins: number; losses: number; pushes: number; winRate: number | null }[] }
interface LeansResponse { day: string | null; leans: Lean[]; record: Record_ }

const fmtOdds = (o: number) => (o > 0 ? `+${o}` : `${o}`);
const wlp = (r: { wins: number; losses: number; pushes: number }) => `${r.wins}-${r.losses}${r.pushes ? `-${r.pushes}` : ''}`;
const dayLabel = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

function clock(l: Lean) {
  if (l.status === 'final') return 'Final';
  if (l.status === 'in_progress') return l.statusDetail || 'Live';
  if (l.status === 'scheduled' && l.startTime) return new Date(l.startTime).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return l.statusDetail || 'Time to come';
}

/**
 * The model's lean on every game with a real line, tracked and graded but
 * never bet. Separate from the Founder's Track Record, which counts only real
 * bets: this is where the model earns (or loses) the right to make picks.
 */
export function ModelLeans() {
  const [data, setData] = useState<LeansResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [all, setAll] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      fetch(`${BACKEND_URL}/api/track-record/leans`, { cache: 'no-store' })
        .then(r => r.ok ? r.json() : Promise.reject())
        .then((d: LeansResponse) => {
          if (!active) return;
          if (!d || !Array.isArray(d.leans)) { setFailed(true); return; }
          setData(d); setFailed(false);
          if (d.leans.some(l => !l.result)) timer = setTimeout(tick, POLL_MS);
        })
        .catch(() => { if (active) { setFailed(true); timer = setTimeout(tick, POLL_MS * 2); } });
    };
    const tick = () => { if (document.visibilityState === 'hidden') timer = setTimeout(tick, POLL_MS); else load(); };
    load();
    return () => { active = false; if (timer) clearTimeout(timer); };
  }, [attempt]);

  if (!data) {
    return (
      <section className="panel" aria-busy={!failed}>
        <h2>Every lean, graded</h2>
        {failed
          ? <StateMessage kind="error" title="The leans didn't load" action={<button type="button" className="btn btn-quiet" onClick={() => { setFailed(false); setAttempt(a => a + 1); }}><Icon name="refresh" /> Try again</button>} />
          : <Loading label="Loading leans…" rows={4} />}
      </section>
    );
  }

  const { record, leans, day } = data;
  const shown = all ? leans : leans.slice(0, SHOW);
  const isToday = !!day && new Date(day + 'T12:00:00').toDateString() === new Date().toDateString();
  const graded = record.wins + record.losses + record.pushes;

  return (
    <section className="panel" aria-label="Model leans">
      <div className="leans-head">
        <div>
          <h2>Every lean, graded</h2>
          <p className="muted">The side the model prefers on every NBA, NFL and NHL game with a line. Tracked, never bet.</p>
        </div>
        <div className="leans-record">
          <b className="num">{graded ? wlp(record) : '0-0'}</b>
          <span>{record.winRate !== null ? `${record.winRate}% won against the line` : "First grades after tonight's games"}{record.since ? ` since ${dayLabel(record.since)}` : ''}</span>
          {record.priced && <span>{record.priced.units > 0 ? '+' : ''}{record.priced.units} units on {record.priced.leans} priced leans; {record.priced.breakEven}% breaks even</span>}
        </div>
      </div>
      {record.bySport.length > 0 && <ul className="by-sport">{record.bySport.map(s => <li key={s.sport}><Icon name={s.sport} size={18} />{s.sport} <b className="num">{wlp(s)}</b></li>)}</ul>}

      {leans.length === 0 ? <StateMessage title="No lines posted yet"><p>Leans appear as soon as sportsbooks post today's numbers.</p></StateMessage> : <>
        <h3>{isToday ? "Today's" : day ? dayLabel(day) : 'Latest'} leans, biggest gap first</h3>
        <ul className="leans">
          {shown.map(l => (
            <li key={l.id}>
              <div className="leans-pick"><strong>{l.pick}</strong><span><Icon name={l.sport} size={16} /> {l.sport}, {clock(l)}</span></div>
              <GameLines sport={l.sport} away={l.away} home={l.home} />
              <div className="leans-lane">
                <EdgeLane compact model={l.modelPct} market={l.marketPct} marketLabel="Market" domain={[30, 80]} />
                <small>Model <b>{l.modelPct.toFixed(1)}%</b>, market <b>{l.marketPct.toFixed(1)}%</b>
                  {l.odds !== null && l.breakEven !== null && <span title={l.priceFromBook ? 'Price posted by the sportsbook' : 'Estimated at standard vig'}>, {fmtOdds(l.odds)}{l.priceFromBook ? '' : ' est.'} needs {l.breakEven.toFixed(1)}%</span>}</small>
              </div>
              <div className="leans-gap"><b className={`num ${l.gap >= 3 ? 'pos' : ''}`}>{l.gap > 0 ? '+' : ''}{l.gap.toFixed(1)}</b><small>gap</small></div>
              <GradeChip result={l.result} live={l.status === 'in_progress'} grade={l.currentGrade} />
            </li>
          ))}
        </ul>
        {leans.length > SHOW && <button type="button" className="btn btn-quiet" onClick={() => setAll(v => !v)}>{all ? 'Show fewer' : `Show all ${leans.length} leans`}</button>}
      </>}
      <p className="field-hint">Gap is model minus market. Bets on NBA spreads and NHL totals start from the market's number, so a wide gap here is rarely a bet. Only picks that beat their price's break-even are logged, at half Kelly, in the founder's record.</p>
    </section>
  );
}

export default ModelLeans;
