import type { CSSProperties } from 'react';

interface ProgressRingProps {
  /** 0 a 100. */
  percent: number;
  size?: number;
  stroke?: number;
  trackClass?: string;
  /** Color del trazo (acepta `url(#id)` para degradados). */
  color?: string;
  children?: React.ReactNode;
}

/** Anillo de avance que se dibuja al aparecer (clase q-ring). */
export const ProgressRing = ({ percent, size = 112, stroke = 10, trackClass = 'stroke-slate-200/70', color = '#0d9488', children }: ProgressRingProps) => {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circumference * (1 - clamped / 100);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={stroke} className={trackClass} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="q-ring transition-[stroke-dashoffset] duration-700"
          style={{ '--q-ring-full': `${circumference}` } as CSSProperties}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
};
