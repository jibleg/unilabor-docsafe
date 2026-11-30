import type { Semester } from '../../../../types/vacations';
import { WINDOW_LABELS, fmtDate } from '../vacationFormat';

/** Color por mitad del año: primer periodo (ene-jun) azul, segundo (jul-dic) violeta. */
const HALF_STYLES: Record<1 | 2, { active: string; idle: string }> = {
  1: { active: 'bg-[#1e73b4] text-white border-[#1e73b4]', idle: 'border-[#1e73b4]/40 bg-[#1e73b4]/10 text-[#155a8f] hover:bg-[#1e73b4]/20' },
  2: { active: 'bg-[#7c3aed] text-white border-[#7c3aed]', idle: 'border-[#7c3aed]/40 bg-[#7c3aed]/10 text-[#5b21b6] hover:bg-[#7c3aed]/20' },
};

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

/** Selector de semestre en grupo de botones (reemplaza el desplegable). */
export const SemesterButtonGroup = ({ semesters, value, onChange }: SemesterButtonGroupProps) => {
  const ordered = [...semesters].sort((a, b) => a.start_date.localeCompare(b.start_date));
  return (
    <div className="inline-flex flex-wrap gap-1" role="radiogroup" aria-label="Semestre">
      {ordered.map((item) => {
        const style = HALF_STYLES[item.half];
        const selected = item.id === value;
        const windowText = `Ventana ${WINDOW_LABELS[item.window_status].toLowerCase()}${
          item.window_opens_on ? ` (del ${fmtDate(item.window_opens_on)} al ${fmtDate(item.window_closes_on)})` : ''
        }`;
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={selected}
            title={`${item.label} · ${windowText}`}
            onClick={() => onChange(item.id)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${selected ? style.active : style.idle}`}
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
