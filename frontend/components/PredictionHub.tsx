import React, { useEffect, useState } from 'react';
import { TrackRecordPanel } from './TrackRecordPanel';
import { TopEdgePicks } from './TopEdgePicks';
import { ModelLeans } from './ModelLeans';
import { AnimatedNumber } from './AnimatedNumber';
import { Bib, Disclosure, Field, Icon, Loading, Segmented, SplitLane, StateMessage } from './ui';
import { useHiddenSports } from '../utils/sportVisibility';
import { loadCatalog, predictFromCatalog, type Catalog, type Prediction, type PredictionSport } from '../../mcp-server/src/utils/predictionCore';

const SPORTS: {key: PredictionSport; name: string}[] = [
  {key:'NBA',name:'Basketball'},
  {key:'NFL',name:'Football'},
  {key:'MLB',name:'Baseball'},
  {key:'NHL',name:'Hockey'},
];
const cache = new Map<PredictionSport, {time:number; promise:Promise<Catalog>}>();
function catalogFor(sport: PredictionSport, refresh = false) {
  const saved=cache.get(sport);
  if(!refresh && saved && Date.now()-saved.time<60000) return saved.promise;
  const promise=loadCatalog(sport,async path=>{
    const r=await fetch('/stats/'+path,{cache:'no-cache'});
    if(!r.ok) throw new Error('Unable to load stats. Try refreshing the snapshot.');
    return r.text();
  }).catch(e=>{cache.delete(sport);throw e;});
  cache.set(sport,{time:Date.now(),promise});return promise;
}

const METHOD_STEPS = [
  {title:'Project',body:'Season stats run through a model built for that sport.'},
  {title:'Compare',body:'Bet only when the model beats the odds. Otherwise, pass.'},
  {title:'Size',body:'Kelly stakes more on a big edge and less on a thin one.'},
  {title:'Track',body:'Log every bet. Judge yourself over hundreds, not one weekend.'},
];

/** Shows its content blurred, with a sign-in prompt, to signed-out visitors. */
function SignInBlur({locked,label,onSignIn,children}:{locked:boolean;label:string;onSignIn?:()=>void;children:React.ReactNode}) {
  // inert keeps the blurred links and buttons out of the tab order (set via ref: not every React 19 rc typing has the prop).
  const hide=React.useCallback((el:HTMLDivElement|null)=>{if(el) el.setAttribute('inert','');},[]);
  if(!locked) return <>{children}</>;
  return <div className="locked">
    <div className="locked-content" aria-hidden="true" ref={hide}>{children}</div>
    <div className="locked-note"><Icon name="lock" size={28}/><strong>Sign in to see {label}</strong><button type="button" className="btn" onClick={onSignIn}>Sign in with Google</button><span>Free, no card needed.</span></div>
  </div>;
}

type HubProps = {isAuthenticated?: boolean; authLoading?: boolean; onSignIn?: () => void};

export default function PredictionHub({isAuthenticated=false,authLoading=false,onSignIn}: HubProps = {}) {
  const locked=!authLoading&&!isAuthenticated;
  const [sport,setSport]=useState<PredictionSport>('NBA');
  const hiddenSports=useHiddenSports();
  const visibleSports=SPORTS.filter(s=>!hiddenSports.includes(s.key));
  // If the admin hides the selected sport, jump to the first one still shown.
  useEffect(()=>{
    if(visibleSports.length && !visibleSports.some(s=>s.key===sport)) setSport(visibleSports[0].key);
  },[hiddenSports]); // eslint-disable-line react-hooks/exhaustive-deps
  const [catalog,setCatalog]=useState<Catalog|null>(null);
  const [home,setHome]=useState(''),[away,setAway]=useState(''),[line,setLine]=useState('');
  const [prediction,setPrediction]=useState<Prediction|null>(null);
  const [error,setError]=useState(''),[loading,setLoading]=useState(true),[revision,setRevision]=useState(0);
  useEffect(()=>{
    let active=true;setLoading(true);setError('');setCatalog(null);setPrediction(null);setLine('');
    catalogFor(sport,revision>0).then(data=>{
      if(!active)return;
      setCatalog(data);setHome('');setAway('');
    }).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});
    return()=>{active=false;};
  },[sport,revision]);
  function calculate(e:React.FormEvent) {
    e.preventDefault();setError('');
    try {if(catalog)setPrediction(predictFromCatalog(catalog,{sport,home,away,line:line.trim()===''?undefined:Number(line)}));}
    catch(e){setPrediction(null);setError(e instanceof Error?e.message:'Could not project this matchup');}
  }
  const change=()=>{setPrediction(null);setError('');};
  const isSpread=sport==='NBA'||sport==='NFL';
  const winnerPct=prediction?.homeWinProbability!==undefined&&prediction.awayWinProbability!==undefined
    ? Math.max(prediction.homeWinProbability,prediction.awayWinProbability) : undefined;
  // The bib carries the one number the scoreboard doesn't already show: the
  // probability at the entered line, or the win probability, margin or total.
  const pctText=(n:number)=>n.toFixed(1)+'%';
  const bibIsLine=line.trim()!==''&&prediction?.probability!==undefined;
  const bib=!prediction ? null
    : bibIsLine ? {label:prediction.probabilityLabel,value:prediction.probability!,format:pctText}
    : winnerPct!==undefined&&prediction.homeScore!==undefined ? {label:`${prediction.projectedWinner} to win`,value:winnerPct,format:pctText}
    : prediction.margin!==undefined ? {label:`${prediction.projectedWinner} by`,value:Math.abs(prediction.margin),format:(n:number)=>n.toFixed(1)}
    : prediction.total!==undefined ? {label:'Projected total',value:prediction.total,format:(n:number)=>n.toFixed(1)} : null;
  return <div className="stack hub">
    <section className="panel builder" aria-label="Build a matchup">
      <div className="builder-top">
        <Segmented label="Choose sport" value={sport} onChange={setSport} options={visibleSports.map(s=>({value:s.key,title:s.name,label:<><Icon name={s.key} size={18}/>{s.key}</>}))}/>
        <p className="builder-snap">
          <span>{loading?'Loading stats…':catalog?.updatedAt?`Season stats from ${new Date(catalog.updatedAt).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})}`:'Stats date unavailable'}</span>
          <button type="button" className="link-btn" onClick={()=>setRevision(v=>v+1)} disabled={loading}><Icon name="refresh" size={16}/> Refresh</button>
        </p>
      </div>

      <form id="matchup-builder" className="matchup" onSubmit={calculate}>
        <Field label="Away team" htmlFor="prediction-away">
          <select id="prediction-away" className="input input-lg" value={away} disabled={loading||!catalog} required onChange={e=>{setAway(e.target.value);change();}}><option value="">{loading?'Loading teams…':'Choose away'}</option>{catalog?.teams.map(t=><option key={t.abbreviation} value={t.abbreviation} disabled={t.abbreviation===home}>{t.team}</option>)}</select>
        </Field>
        <button type="button" className="icon-btn matchup-swap" aria-label="Swap home and away teams" onClick={()=>{setHome(away);setAway(home);change();}}><Icon name="swap"/></button>
        <Field label="Home team" htmlFor="prediction-home">
          <select id="prediction-home" className="input input-lg" value={home} disabled={loading||!catalog} required onChange={e=>{setHome(e.target.value);change();}}><option value="">{loading?'Loading teams…':'Choose home'}</option>{catalog?.teams.map(t=><option key={t.abbreviation} value={t.abbreviation} disabled={t.abbreviation===away}>{t.team}</option>)}</select>
        </Field>
        <Field label={isSpread?'Home spread (optional)':'Game total (optional)'} htmlFor="prediction-line" className="matchup-line">
          <input id="prediction-line" className="input num input-lg" type="number" step="0.5" value={line} onChange={e=>{setLine(e.target.value);change();}} placeholder={isSpread?'-3.5':'6.5'} title={isSpread?'Negative means the home team gives points.':'The total you want to compare against.'}/>
        </Field>
        <button type="submit" className="btn matchup-go" disabled={loading||!home||!away}>Predict <Icon name="arrow"/></button>
      </form>
      {error&&(catalog
        ? <p className="alert" role="alert">{error}</p>
        : <StateMessage kind="error" title="Stats didn't load" action={<button type="button" className="btn btn-quiet" onClick={()=>setRevision(v=>v+1)}><Icon name="refresh"/> Try again</button>}><p>{error}</p></StateMessage>)}

      <div className="prediction" aria-label="Prediction result" aria-live="polite">
        {prediction ? <div className="prediction-in">
          <div className="scoreboard">
            {([['Away',prediction.away,prediction.awayScore,prediction.awayWinProbability],['Home',prediction.home,prediction.homeScore,prediction.homeWinProbability]] as const).map(([side,team,score,prob])=>
              <div key={side} className={prediction.projectedWinner===team?'is-winner':''}>
                <span>{team}<small>{side}</small></span>
                {score!==undefined&&<b className="num">{score.toFixed(1)}</b>}
                {prob!==undefined&&score===undefined&&<b className="num">{prob.toFixed(1)}%</b>}
              </div>)}
          </div>
          <div className="prediction-read">
            <h2>{prediction.headline}</h2>
            <p>{prediction.summary}</p>
            {bib&&<Bib className="prediction-bib" label={bib.label} value={<AnimatedNumber value={bib.value} format={bib.format}/>} note={prediction.total!==undefined&&bib.label!=='Projected total'?`Projected total ${prediction.total.toFixed(1)}`:undefined}/>}
          </div>
          <div className="prediction-more">
            {winnerPct!==undefined&&prediction.homeScore!==undefined&&<SplitLane left={prediction.awayWinProbability!} right={prediction.homeWinProbability!} leftLabel={prediction.away} rightLabel={prediction.home}/>}
            {bibIsLine&&(!!prediction.pushProbability||(prediction.modelProbability!==undefined&&Math.abs(prediction.modelProbability-prediction.probability!)>=0.1))&&<div className="line-read">
              {!!prediction.pushProbability&&<p className="field-hint">Push at this line: {prediction.pushProbability.toFixed(1)}%</p>}
              {prediction.modelProbability!==undefined&&Math.abs(prediction.modelProbability-prediction.probability!)>=0.1&&<p className="field-hint">Model alone: {prediction.modelProbability.toFixed(1)}%, blended toward the market for this sport.</p>}
            </div>}
            <Disclosure summary="Why this prediction?">
              <ul className="plain-list">{prediction.drivers.map(d=><li key={d}>{d}</li>)}</ul>
              <p>{prediction.warnings.join(' ')}</p>
              <Disclosure summary="View source statistics"><pre tabIndex={0}>{JSON.stringify(prediction.inputs,(_k,v)=>typeof v==='number'&&!Number.isInteger(v)?Math.round(v*1000)/1000:v,2)}</pre></Disclosure>
            </Disclosure>
          </div>
        </div>
        : loading ? <Loading label={`Loading ${sport} teams…`} rows={2}/>
        : catalog&&!error&&<p className="muted">{home&&away?'Ready. Press Predict.':'Choose two teams for a projected score, a win probability and the reasons behind them.'}</p>}
      </div>
    </section>

    <SignInBlur locked={locked} label="today's top picks" onSignIn={onSignIn}><TopEdgePicks/></SignInBlur>
    <TrackRecordPanel
      endpoint="/api/track-record"
      title="The founder's record"
      explain="Real bets with real money, graded from final scores. Restarted Dec 19, 2026 with the updated model."
    />
    <SignInBlur locked={locked} label="the model's leans" onSignIn={onSignIn}><ModelLeans/></SignInBlur>

    <section className="method" aria-label="The Betgistics method">
      <h2>How it works</h2>
      <ol>{METHOD_STEPS.map((s,i)=><li key={s.title}><b className="num" aria-hidden="true">{i+1}</b><h3>{s.title}</h3><p>{s.body}</p></li>)}</ol>
    </section>
  </div>;
}
