/**
 * Shared building blocks for the "Lane" design system: pictograms, the race
 * bib (the number to act on), the edge lane (model vs. break-even), meters,
 * segmented controls and the loading / empty / error states used on every page.
 * Styles live in /design/*.css.
 */
import React, { useId, useState } from 'react';

/* ------------------------------- Pictograms ------------------------------- */
const svg = (children: React.ReactNode, size: number, className = '') => (
  <svg className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" aria-hidden="true">{children}</svg>
);

const ICONS: Record<string, React.ReactNode> = {
  lab: <><path d="M3 7h11M3 17h11" /><circle cx="17.5" cy="7" r="3.2" /><circle cx="17.5" cy="17" r="3.2" fill="currentColor" /></>,
  games: <><path d="M3 5h18v15H3z" /><path d="M3 10h18M12 10v10" /></>,
  estimator: <><path d="M3 20a9 9 0 0 1 18 0" /><path d="M12 20l5-8" /></>,
  walters: <><path d="M5 21V4h13l-3 4.5 3 4.5H5" /></>,
  kelly: <><path d="M4 4h16v16H4z" /><path d="M8 16V12M12 16V8M16 16v-6" /></>,
  bets: <><path d="M5 3h14v18l-3.5-2.5L12 21l-3.5-2.5L5 21z" /><path d="M9 8h6M9 12.5h6" /></>,
  stats: <path d="M3 20h18M6 16v-5M12 16V4M18 16V8" />,
  media: <path d="M6 4l14 8-14 8z" />,
  promos: <><path d="M3 12l9-9h9v9l-9 9z" /><circle cx="16.5" cy="7.5" r="1" fill="currentColor" /></>,
  account: <><circle cx="12" cy="7.5" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  close: <path d="M5 5l14 14M19 5L5 19" />,
  swap: <path d="M4 8h15l-4-4M20 16H5l4 4" />,
  refresh: <><path d="M20 12a8 8 0 1 1-2.5-5.8" /><path d="M20 3v5h-5" /></>,
  arrow: <path d="M4 12h15M13 6l6 6-6 6" />,
  chevron: <path d="M6 9l6 6 6-6" />,
  lock: <><path d="M5 11h14v10H5z" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>,
  trash: <path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15" />,
  plus: <path d="M12 4v16M4 12h16" />,
  check: <path d="M4 12.5l5 5L20 6.5" />,
  play: <path d="M7 4l13 8-13 8z" fill="currentColor" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="4" />,
  prev: <path d="M15 5l-7 7 7 7" />,
  next: <path d="M9 5l7 7-7 7" />,
  download: <path d="M12 3v12M7 11l5 5 5-5M4 21h16" />,
  upload: <path d="M12 21V8M7 12l5-5 5 5M4 3h16" />,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></>,
  link: <path d="M9 5h10v10M19 5L6 18" />,
  /* Sports: each ball reduced to circle, ellipse and straight line. */
  NBA: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3v18" /><path d="M5.6 5.6a9 9 0 0 1 0 12.8M18.4 5.6a9 9 0 0 0 0 12.8" /></>,
  NFL: <><ellipse cx="12" cy="12" rx="10" ry="6" transform="rotate(-45 12 12)" /><path d="M9 15l6-6M10 11.5l2.5 2.5M12 9.5l2.5 2.5" /></>,
  NHL: <><path d="M5 3l7 15h9" /><path d="M14 21h7" strokeWidth="3.4" /></>,
  MLB: <><circle cx="12" cy="12" r="9" /><path d="M7 4.5a10 10 0 0 1 0 15M17 4.5a10 10 0 0 0 0 15" /></>,
};
ICONS.CFB = ICONS.NFL;
ICONS.CBB = ICONS.NBA;
ICONS.WNBA = ICONS.NBA;

export function Icon({ name, size = 20, className }: { name: string; size?: number; className?: string }) {
  return svg(ICONS[name] ?? <circle cx="12" cy="12" r="8" />, size, className);
}

/** Google's "G", in its own colours as the sign-in branding asks. */
export function GoogleMark() {
  return (
    <svg className="icon" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z" fill="#4285F4"/>
      <path d="M9.003 18c2.43 0 4.467-.806 5.956-2.18L12.05 13.56c-.806.54-1.836.86-3.047.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9.003 18z" fill="#34A853"/>
      <path d="M3.964 10.71c-.18-.54-.282-1.117-.282-1.71s.102-1.17.282-1.71V4.958H.957C.347 6.173 0 7.548 0 9s.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05"/>
      <path d="M9.003 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.464.891 11.426 0 9.003 0 5.482 0 2.438 2.017.957 4.958L3.964 7.29c.708-2.127 2.692-3.71 5.036-3.71z" fill="#EA4335"/>
    </svg>
  );
}

/* ---------------------------------- Bib ----------------------------------- */
/** The race bib: the one number on the page the user should act on. */
export function Bib({ label, value, note, children, muted = false, className = '' }: {
  label: React.ReactNode; value: React.ReactNode; note?: React.ReactNode; children?: React.ReactNode; muted?: boolean; className?: string;
}) {
  return (
    <div className={`bib ${muted ? 'bib-muted' : ''} ${className}`}>
      <p className="bib-label">{label}</p>
      <p className="bib-value">{value}</p>
      {note && <p className="bib-note">{note}</p>}
      {children}
    </div>
  );
}

/* ------------------------------- Edge lane -------------------------------- */
const pct = (n: number) => `${n.toFixed(1)}%`;
/**
 * Model probability against the probability the price needs, on one lane. The
 * filled stretch between the two markers IS the edge: green when the model is
 * ahead, red when it is behind.
 */
export function EdgeLane({ model, market, modelLabel = 'Model', marketLabel = 'Break-even', domain, compact = false }: {
  model: number; market: number; modelLabel?: string; marketLabel?: string; domain?: [number, number]; compact?: boolean;
}) {
  const lo = Math.min(model, market), hi = Math.max(model, market);
  const [d0, d1] = domain ?? [Math.max(0, Math.floor((lo - 10) / 5) * 5), Math.min(100, Math.ceil((hi + 10) / 5) * 5)];
  const x = (v: number) => Math.max(0, Math.min(100, ((v - d0) / (d1 - d0 || 1)) * 100));
  const ahead = model >= market;
  const place = (v: number): React.CSSProperties => ({ left: `${x(v)}%`, transform: `translateX(-${x(v)}%)` });
  return (
    <div className={`lane ${compact ? 'lane-compact' : ''}`} role="img" aria-label={`${modelLabel} ${pct(model)}, ${marketLabel} ${pct(market)}, edge ${(model - market).toFixed(1)} points`}>
      {!compact && <div className="lane-label lane-label-top"><span style={place(model)}>{modelLabel} <b>{pct(model)}</b></span></div>}
      <div className="lane-track">
        <span className={`lane-gap ${ahead ? 'is-ahead' : 'is-behind'}`} style={{ left: `${x(lo)}%`, width: `${x(hi) - x(lo)}%` }} />
        <i className="lane-mark lane-mark-market" style={{ left: `${x(market)}%` }} />
        <i className={`lane-mark lane-mark-model ${ahead ? 'is-ahead' : 'is-behind'}`} style={{ left: `${x(model)}%` }} />
      </div>
      {!compact && <div className="lane-label"><span style={place(market)}>{marketLabel} <b>{pct(market)}</b></span></div>}
    </div>
  );
}

/** Two sides of one game as a single split lane (always sums to 100%). */
export function SplitLane({ left, right, leftLabel, rightLabel }: { left: number; right: number; leftLabel: string; rightLabel: string }) {
  return (
    <div className="split" role="img" aria-label={`${leftLabel} ${pct(left)}, ${rightLabel} ${pct(right)}`}>
      <div className="split-labels"><span>{leftLabel} <b>{pct(left)}</b></span><span>{rightLabel} <b>{pct(right)}</b></span></div>
      <div className="split-track"><i className={left >= right ? 'is-lead' : ''} style={{ width: `${left}%` }} /><i className={right > left ? 'is-lead' : ''} style={{ width: `${right}%` }} /></div>
    </div>
  );
}

/** Five-step confidence meter: readable without colour. */
export function Confidence({ score, label }: { score: number; label: string }) {
  const filled = Math.max(1, Math.round(Math.max(0, Math.min(100, score)) / 20));
  return (
    <div className="confidence">
      <span>Confidence <b>{label}</b></span>
      <span className="confidence-bars" aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <i key={i} className={i <= filled ? 'on' : ''} />)}</span>
    </div>
  );
}

/* -------------------------------- Results --------------------------------- */
const RESULT_TEXT: Record<string, string> = { win: 'Won', loss: 'Lost', push: 'Push', pending: 'Pending' };
export function ResultChip({ result, children }: { result: string; children?: React.ReactNode }) {
  return <span className={`chip chip-${result}`}>{children ?? RESULT_TEXT[result] ?? result}</span>;
}

/* --------------------------------- Fields --------------------------------- */
export function Field({ label, htmlFor, hint, error, children, className = '' }: {
  label: React.ReactNode; htmlFor?: string; hint?: React.ReactNode; error?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <div className={`field ${className}`}>
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? <p className="field-error" role="alert">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}

export interface SegmentOption<T extends string> { value: T; label: React.ReactNode; title?: string }
export function Segmented<T extends string>({ label, value, options, onChange, className = '' }: {
  label: string; value: T; options: readonly SegmentOption<T>[]; onChange: (v: T) => void; className?: string;
}) {
  return (
    <div className={`seg ${className}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" title={o.title} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

/* ------------------------------- Box score -------------------------------- */
export interface BoxRow { label: string; note?: string; a: string; b: string; placeholder: [string, string]; step?: string; better?: 'high' | 'low' }
/** Mirrored stat entry: one team each side, the metric down the middle. */
export function BoxScore({ rows, values, onChange, teamA, teamB, fallbackA, fallbackB }: {
  rows: BoxRow[]; values: Record<string, string | undefined>; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  teamA?: React.ReactNode; teamB?: React.ReactNode; fallbackA: string; fallbackB: string;
}) {
  const nameA = teamA || fallbackA, nameB = teamB || fallbackB;
  return (
    <div className="box" role="group" aria-label="Team stats">
      <div className="box-head"><strong>{nameA}{teamA && <small>{fallbackA}</small>}</strong><span /><strong>{nameB}{teamB && <small>{fallbackB}</small>}</strong></div>
      {rows.map((r) => {
        const va = parseFloat(values[r.a] || ''), vb = parseFloat(values[r.b] || '');
        const comparable = r.better && Number.isFinite(va) && Number.isFinite(vb) && va !== vb;
        const aBetter = comparable && (r.better === 'high' ? va > vb : va < vb);
        return (
          <div className="box-row" key={r.a}>
            <input className={`input num ${aBetter ? 'is-better' : ''}`} name={r.a} type="number" inputMode="decimal" step={r.step ?? 'any'} value={values[r.a] ?? ''} onChange={onChange} placeholder={r.placeholder[0]} aria-label={`${r.label}, ${fallbackA}`} />
            <span>{r.label}{r.note && <small>{r.note}</small>}</span>
            <input className={`input num ${comparable && !aBetter ? 'is-better' : ''}`} name={r.b} type="number" inputMode="decimal" step={r.step ?? 'any'} value={values[r.b] ?? ''} onChange={onChange} placeholder={r.placeholder[1]} aria-label={`${r.label}, ${fallbackB}`} />
          </div>
        );
      })}
    </div>
  );
}

/* --------------------------------- States --------------------------------- */
export function Loading({ label, rows = 3, className = '' }: { label: string; rows?: number; className?: string }) {
  return (
    <div className={`loading ${className}`} role="status">
      <p>{label}</p>
      {Array.from({ length: rows }, (_, i) => <span key={i} className="loading-lane" style={{ animationDelay: `${i * 120}ms` }} aria-hidden="true" />)}
    </div>
  );
}

export function StateMessage({ kind = 'empty', title, children, action }: {
  kind?: 'empty' | 'error'; title: React.ReactNode; children?: React.ReactNode; action?: React.ReactNode;
}) {
  return (
    <div className={`state state-${kind}`} role={kind === 'error' ? 'alert' : undefined}>
      <div className="state-lanes" aria-hidden="true"><i /><i /><i /></div>
      <h3>{title}</h3>
      {children && <div className="state-body">{children}</div>}
      {action && <div className="state-action">{action}</div>}
    </div>
  );
}

/* ------------------------------- Disclosure ------------------------------- */
export function Disclosure({ summary, children, className = '' }: { summary: React.ReactNode; children: React.ReactNode; className?: string }) {
  return <details className={`disclosure ${className}`}><summary><span>{summary}</span><Icon name="chevron" size={18} /></summary><div className="disclosure-body">{children}</div></details>;
}

/* ------------------------------- Trend line ------------------------------- */
/** Running total after each bet. Hover, drag or arrow-key to read any point. */
export function Trend({ points, format = String, label }: { points: number[]; format?: (v: number) => string; label: string }) {
  const [at, setAt] = useState<number | null>(null);
  const clip = useId();
  if (points.length < 2) return null;
  const data = [0, ...points];
  const w = 600, h = 140, pad = 8;
  const min = Math.min(...data), max = Math.max(...data), span = max - min || 1;
  const x = (i: number) => (i / (data.length - 1)) * w;
  const y = (v: number) => pad + (h - pad * 2) * (1 - (v - min) / span);
  const line = data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
  const area = `${line} L${w} ${y(0)} L0 ${y(0)} Z`;
  const last = data.length - 1;
  const i = at ?? last;
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(last, Math.round(((e.clientX - r.left) / r.width) * last))));
  };
  return (
    <figure className="trend">
      <figcaption><span>{label}</span><b className={data[i] >= 0 ? 'pos' : 'neg'}>{format(data[i])}</b><small>{i === 0 ? 'Start' : i === last ? 'Now' : `After bet ${i}`}</small></figcaption>
      <div className="trend-plot" tabIndex={0} role="slider" aria-label={label} aria-valuemin={0} aria-valuemax={last} aria-valuenow={i} aria-valuetext={`${i === 0 ? 'Start' : `After bet ${i}`}: ${format(data[i])}`}
        onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
        onKeyDown={(e) => { if (e.key === 'ArrowLeft') { e.preventDefault(); setAt(Math.max(0, i - 1)); } if (e.key === 'ArrowRight') { e.preventDefault(); setAt(Math.min(last, i + 1)); } }}>
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
          <defs><clipPath id={`${clip}a`}><rect width={w} height={Math.max(0, y(0))} /></clipPath><clipPath id={`${clip}b`}><rect y={y(0)} width={w} height={Math.max(0, h - y(0))} /></clipPath></defs>
          <path d={area} className="trend-above" clipPath={`url(#${clip}a)`} /><path d={area} className="trend-below" clipPath={`url(#${clip}b)`} />
          <line x1="0" x2={w} y1={y(0)} y2={y(0)} className="trend-zero" />
          <path d={line} className="trend-line" />
        </svg>
        <span className="trend-cursor" style={{ left: `${(i / last) * 100}%` }} aria-hidden="true"><i style={{ top: `${(y(data[i]) / h) * 100}%` }} /></span>
      </div>
    </figure>
  );
}

/* -------------------------------- Lane art -------------------------------- */
/**
 * The track bend behind every page title. Lanes leave staggered start lines to
 * the right of the title, so nothing runs behind the text. Each page lights one.
 */
export function LaneArt({ lit = 0 }: { lit?: number }) {
  return (
    <svg className="lane-art" viewBox="0 0 1000 320" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const r = 250 - i * 30, y = 308 - i * 30;
        return <path key={i} className={i === lit ? 'lit' : ''} pathLength={1} d={`M${738 - i * 16} ${y}H740A${r} ${r} 0 0 0 ${740 + r} ${y - r}V-500`} />;
      })}
    </svg>
  );
}
