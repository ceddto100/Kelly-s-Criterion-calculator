import React, { useEffect, useState } from 'react';
import { AnimatedNumber } from './AnimatedNumber';
import { Icon, Loading, ResultChip, StateMessage, Trend } from './ui';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || '';

export interface TrackRecord {
  settled:number; pending:number; wins:number; losses:number; pushes:number; totalBets?:number;
  winRate:number; roi:number; units:number; profit:number; wagered:number; avgStake:number; profitTrend:number[]; streak:{type:'win'|'loss'|null;count:number};
  unitsTrend:number[]; bySport:{sport:string;wins:number;losses:number;pushes:number;roi:number;profit:number}[];
  recent:{sport:string;matchup:string;pick:string;result:'win'|'loss'|'push';date:string;stake:number;profit:number;gapPick?:boolean}[];
  /** Gap picks (every green model-vs-market gap), as their own record. */
  gapPicks?:{settled:number;pending:number;wins:number;losses:number;pushes:number;winRate:number;units:number;profit:number;roi:number}|null;
  since:string|null;
}

const signed=(n:number,suffix='')=>`${n>0?'+':''}${n}${suffix}`;
const money=(n:number,showSign=false)=>{
  const abs=Math.abs(n).toLocaleString(undefined,{style:'currency',currency:'USD',minimumFractionDigits:Math.abs(n)>=1000?0:2,maximumFractionDigits:Math.abs(n)>=1000?0:2});
  return n<0?`-${abs}`:showSign&&n>0?`+${abs}`:abs;
};

interface TrackRecordPanelProps {
  /** API path that returns the track-record summary shape. */
  endpoint:string;
  title:string;
  explain?:React.ReactNode;
  emptyText?:string;
  footer?:React.ReactNode;
  /** Send the session cookie (personal records). */
  withCredentials?:boolean;
  /** Bump to refetch, e.g. after a bet is logged or graded. */
  refreshKey?:number;
}

export function TrackRecordPanel({endpoint,title,explain,emptyText='The first graded bets will show up here.',footer,withCredentials=false,refreshKey=0}:TrackRecordPanelProps) {
  const [data,setData]=useState<TrackRecord|null>(null);
  const [failed,setFailed]=useState(false);
  const [attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let active=true;
    fetch(`${BACKEND_URL}${endpoint}`,{cache:'no-store',credentials:withCredentials?'include':'same-origin'})
      .then(r=>r.ok?r.json():Promise.reject())
      .then(d=>{if(!active)return;if(d&&typeof d.settled==='number'&&Array.isArray(d.recent)&&Array.isArray(d.profitTrend)&&Array.isArray(d.bySport)){setData({...d,streak:d.streak||{type:null,count:0}});setFailed(false);}else setFailed(true);})
      .catch(()=>{if(active)setFailed(true);});
    return()=>{active=false;};
  },[endpoint,withCredentials,refreshKey,attempt]);
  if(!data) return <section className="panel" aria-label={title} aria-busy={!failed}>
    <h2>{title}</h2>
    {failed
      ? <StateMessage kind="error" title="The record didn't load" action={<button type="button" className="btn btn-quiet" onClick={()=>{setFailed(false);setAttempt(a=>a+1);}}><Icon name="refresh"/> Try again</button>}/>
      : <Loading label="Loading results…" rows={4}/>}
  </section>;

  return <section className="panel record" aria-label={title}>
    <div className="section-head"><div><h2>{title}</h2>{explain&&<p className="muted">{explain}</p>}</div></div>
    {data.settled===0 ? <StateMessage title="Nothing graded yet"><p>{emptyText}{data.pending?` ${data.pending} pending.`:''}</p></StateMessage> : <>
      <dl className="record-figures">
        <div className="record-main"><dt>Net profit</dt><dd className={`num ${data.profit>=0?'pos':'neg'}`}><AnimatedNumber value={data.profit} format={n=>money(n,true)}/></dd><dd>{signed(data.units,'u')} on {money(data.wagered)} staked</dd></div>
        <div><dt>Won-lost{data.pushes?'-push':''}</dt><dd className="num">{data.wins}-{data.losses}{data.pushes?`-${data.pushes}`:''}</dd><dd><AnimatedNumber value={data.winRate} format={n=>n.toFixed(1)}/>% won</dd></div>
        <div><dt>Return</dt><dd className={`num ${data.roi>=0?'pos':'neg'}`}><AnimatedNumber value={data.roi} format={n=>signed(Math.round(n*10)/10,'%')}/></dd><dd>per dollar staked</dd></div>
        <div><dt>Streak</dt><dd className="num">{data.streak.type?`${data.streak.type==='win'?'W':'L'}${data.streak.count}`:'None'}</dd><dd>{data.pending} pending{typeof data.totalBets==='number'?`, ${data.totalBets} total`:''}</dd></div>
      </dl>
      <div className="record-body">
        <div>
          <Trend points={data.profitTrend} format={v=>money(v,true)} label={`Profit across ${data.settled} graded bets`}/>
          <p className="field-hint">Average bet {money(data.avgStake)}.</p>
          {data.bySport.length>0&&<ul className="by-sport">{data.bySport.map(s=><li key={s.sport}><Icon name={s.sport.toUpperCase()} size={18}/>{s.sport} <b className={`num ${s.profit>=0?'pos':'neg'}`}>{money(s.profit,true)}</b></li>)}</ul>}
          {data.gapPicks&&<p className="note" title="Earlier leans with a gap of +3 or more that were logged as bets"><b>Gap picks</b> {data.gapPicks.wins}-{data.gapPicks.losses}{data.gapPicks.pushes?`-${data.gapPicks.pushes}`:''}{data.gapPicks.settled?`, ${data.gapPicks.winRate}% won`:''}, <b className={data.gapPicks.units>=0?'pos':'neg'}>{signed(data.gapPicks.units,'u')}</b>{data.gapPicks.pending?`, ${data.gapPicks.pending} pending`:''}</p>}
        </div>
        {data.recent.length>0&&<div>
          <div className="section-head"><h3>Last {data.recent.length}</h3>
            <ul className="form-run" aria-label="Recent results, oldest first">{[...data.recent].reverse().map((r,i)=><li key={i} className={'form-'+r.result} title={`${r.pick}: ${r.result}`}>{r.result[0].toUpperCase()}</li>)}</ul></div>
          <ul className="recent">{data.recent.slice(0,5).map((r,i)=><li key={i}><ResultChip result={r.result}/><span><b>{r.pick}{r.gapPick&&<small> gap pick</small>}</b><small>{r.sport}, {r.matchup}</small></span><span><b className={`num ${r.profit>0?'pos':r.profit<0?'neg':''}`}>{money(r.profit,true)}</b><small>on {money(r.stake)}</small></span></li>)}</ul>
        </div>}
      </div>
    </>}
    {footer&&<p className="field-hint">{footer}</p>}
  </section>;
}

export default TrackRecordPanel;
