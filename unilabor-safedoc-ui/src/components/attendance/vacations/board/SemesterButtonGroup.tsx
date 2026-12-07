import type { Semester } from '../../../../types/vacations';
import { WINDOW_LABELS, windowRangeText } from '../vacationFormat';

/** Color por mitad del año: primer periodo (ene-jun) azul, segundo (jul-dic) violeta. */
const HALF_COLORS: Record<1 | 2, string> = { 1: '#1e73b4', 2: '#7c3aed' };

/** Estado de la ventana de solicitud: punto con color y su texto en el tooltip. */
const WINDOW_DOT: Record<Semester['window_status'], string> = {
  open: 'bg-emerald-500',
  closed: 'bg-slate-400',
  draft: 'bg-amber-400',
};

interface SemesterButtonGroupProps {
  semesters: Semester[];
  value: number | null;
  onChange: (id: number) => void;
}

/**
 * Selector de semestre en grupo de botones (control segmentado, mismo estilo
 * que los meses del calendario): color por mitad del año y punto con el estado
 * de la ventana.
 */
export const SemesterButtonGroup = ({ semesters, value, onChange }: SemesterButtonGroupProps) => {
  const ordered = [...semesters].sort((a, b) => a.start_date.localeCompare(b.start_date));
  return (
    <div
      className="inline-flex max-w-full flex-wrap overflow-hidden rounded-xl border border-[rgba(0,65,106,0.18)] bg-white shadow-sm"
      role="radiogroup"
      aria-label="Semestre"
    >
      {ordered.map((item, index) => {
        const color = HALF_COLORS[item.half];
        const selected = item.id === value;
        const range = windowRangeText(item);
        const windowText = `Ventana ${WINDOW_LABELS[item.window_status].toLowerCase()}${range ? ` (${range})` : ''}`;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={selected}
            title={`${item.label} · ${windowText}`}
            onClick={() => onChange(item.id)}
            className={`inline-flex h-[34px] items-center gap-1.5 px-3 text-xs font-semibold transition hover:brightness-95 ${
              index > 0 ? 'border-l border-[rgba(0,65,106,0.12)]' : ''
            }`}
            style={selected ? { backgroundColor: color, color: '#fff' } : { backgroundColor: `${color}0d`, color }}
          >
            <span className={`h-2 w-2 rounded-full ring-2 ${selected ? 'ring-white/70' : 'ring-white'} ${WINDOW_DOT[item.window_status]}`} aria-hidden="true" />
            {item.half === 1 ? 'Ene–Jun' : 'Jul–Dic'} {item.year}
            <span className="sr-only">· {windowText}</span>
          </button>
        );
      })}
    </div>
  );
};
