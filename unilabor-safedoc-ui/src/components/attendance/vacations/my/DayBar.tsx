import { fmtDays } from './useCountUp';
import { DAY_COLORS, segmentWidths, type DaySegment } from './vacationPalette';

interface DayBarProps {
  segments: DaySegment[];
  /** Sobre fondo de color (encabezado): pista translucida y leyenda clara. */
  onColor?: boolean;
  showLegend?: boolean;
}

/** Barra apilada de los dias con leyenda; cada tramo crece al aparecer. */
export const DayBar = ({ segments, onColor = false, showLegend = true }: DayBarProps) => {
  const parts = segmentWidths(segments).filter((part) => part.percent > 0);
  return (
    <div>
      <div
        className={`flex h-3 w-full overflow-hidden rounded-full ${onColor ? 'bg-white/25' : 'bg-[color-mix(in_srgb,var(--color-brand-200)_35%,transparent)]'}`}
        role="img"
        aria-label={segments.map((segment) => `${segment.label} ${fmtDays(segment.value)}`).join(', ')}
      >
        {parts.map((part, index) => (
          <span
            key={part.key}
            className="myv-bar h-full first:rounded-l-full last:rounded-r-full"
            style={{
              width: `${part.percent}%`,
              background: onColor && part.key === 'available' ? 'rgba(255,255,255,0.92)' : DAY_COLORS[part.key],
              animationDelay: `${150 + index * 120}ms`,
            }}
            title={`${part.label}: ${fmtDays(part.value)}`}
          />
        ))}
      </div>
      {showLegend ? (
        <ul className={`mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] ${onColor ? 'text-white/90' : 'text-[var(--unilabor-neutral)]'}`}>
          {segments.map((segment) => (
            <li key={segment.key} className="inline-flex items-center gap-1.5">
              <span
                className={`h-2.5 w-2.5 rounded-full ${onColor ? 'ring-1 ring-white/60' : ''}`}
                style={{ background: onColor && segment.key === 'available' ? '#fff' : DAY_COLORS[segment.key] }}
                aria-hidden="true"
              />
              {segment.label} <b className={onColor ? 'text-white' : 'text-[var(--unilabor-ink)]'}>{fmtDays(segment.value)}</b>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
};
