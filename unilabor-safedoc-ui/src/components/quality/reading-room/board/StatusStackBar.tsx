import type { ReadingStatusCounts } from '../../../../types/models';
import { STATUS_SEGMENTS } from './readingBoard.helpers';

interface StatusStackBarProps {
  counts: ReadingStatusCounts;
  /** Alto de la barra en px. */
  height?: number;
  /** Texto accesible que antecede al desglose (p. ej. el nombre del área). */
  label?: string;
}

/**
 * Barra apilada por estado de lectura. Cada segmento lleva su desglose en el
 * tooltip; la leyenda vive aparte (StatusLegend) para no repetirla en cada fila.
 */
export const StatusStackBar = ({ counts, height = 10, label }: StatusStackBarProps) => {
  const parts = STATUS_SEGMENTS.filter((segment) => counts[segment.key] > 0);
  const summary = STATUS_SEGMENTS.map((segment) => `${segment.label}: ${counts[segment.key]}`).join(' · ');

  return (
    <div
      role="img"
      aria-label={`${label ? `${label}. ` : ''}${counts.total} lecturas. ${summary}`}
      className="flex w-full gap-[2px] overflow-hidden rounded-full bg-[rgba(0,65,106,0.08)]"
      style={{ height }}
    >
      {parts.map((segment) => (
        <div
          key={segment.key}
          title={`${segment.label}: ${counts[segment.key]} de ${counts.total} (${Math.round((counts[segment.key] / counts.total) * 100)}%)`}
          className={`${segment.bar} h-full first:rounded-l-full last:rounded-r-full transition-[flex-grow] duration-300`}
          style={{ flexGrow: counts[segment.key], flexBasis: 0, minWidth: 3 }}
        />
      ))}
    </div>
  );
};

/** Leyenda de los estados (siempre visible: el color nunca va solo). */
export const StatusLegend = () => (
  <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[var(--unilabor-neutral)]">
    {STATUS_SEGMENTS.map((segment) => (
      <li key={segment.key} className="inline-flex items-center gap-1.5">
        <span className={`h-2.5 w-2.5 rounded-full ${segment.dot}`} aria-hidden /> {segment.label}
      </li>
    ))}
  </ul>
);
