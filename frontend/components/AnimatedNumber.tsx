import { useEffect, useRef, useState } from 'react';

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Counts a number up (or down) to `value` whenever it changes, then renders it
 * through `format`. Respects prefers-reduced-motion.
 */
export function AnimatedNumber({ value, format = (n: number) => String(n), duration = 650 }: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
}) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const first = useRef(true);

  useEffect(() => {
    // First render counts up from zero; later changes tween from the last value.
    const start = first.current ? 0 : from.current;
    first.current = false;
    if (!Number.isFinite(value) || reducedMotion() || start === value) {
      from.current = value; setShown(value); return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const v = start + (value - start) * eased;
      from.current = v;
      setShown(p < 1 ? v : value);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return <>{format(shown)}</>;
}

export default AnimatedNumber;
