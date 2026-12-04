import { useEffect, useRef, useState } from 'react';

const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Numero que "cuenta" hasta su valor (curva ease-out). Con movimiento reducido
 * (o sin requestAnimationFrame, p. ej. en pruebas) muestra el valor final.
 */
export const useCountUp = (target: number, duration = 900): number => {
  const [value, setValue] = useState(() => (prefersReducedMotion() || typeof requestAnimationFrame !== 'function' ? target : 0));
  const from = useRef(value);

  useEffect(() => {
    if (typeof requestAnimationFrame !== 'function') return undefined;
    const initial = from.current;
    const instant = prefersReducedMotion() || initial === target;
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const progress = instant ? 1 : Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = progress === 1 ? target : initial + (target - initial) * eased;
      from.current = next;
      setValue(next);
      if (progress < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return value;
};

/** Entero o un decimal, como se muestran los dias. */
export const fmtDays = (value: number): string => {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
};
