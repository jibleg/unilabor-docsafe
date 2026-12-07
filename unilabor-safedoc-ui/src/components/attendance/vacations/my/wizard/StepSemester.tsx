import { CalendarPlus, LifeBuoy, Lock, ShieldCheck, type LucideIcon } from 'lucide-react';
import type { MyVacationsOverview } from '../../../../../types/vacations';
import { SemesterTile } from '../SemesterTile';
import type { MyKind } from './wizardLogic';

interface StepSemesterProps {
  overview: MyVacationsOverview;
  semesterId: number | null;
  onSemester: (id: number) => void;
  kind: MyKind;
  kinds: Array<[MyKind, string]>;
  onKind: (kind: MyKind) => void;
}

const KIND_INFO: Record<MyKind, { icon: LucideIcon; hint: string; color: string }> = {
  request: { icon: CalendarPlus, hint: 'Elige días libres', color: '#8b5cf6' },
  privileged_change: { icon: ShieldCheck, hint: 'Mueve días aprobados', color: '#0ea5e9' },
  force_majeure: { icon: LifeBuoy, hint: 'Imprevisto justificado', color: '#f97316' },
};

/** Paso 1: semestre (saldo, colectivos y ventana en cada tarjeta) y tipo de trámite. */
export const StepSemester = ({ overview, semesterId, onSemester, kind, kinds, onKind }: StepSemesterProps) => {
  const current = overview.semesters.find((item) => item.semester.id === semesterId);
  const windowClosed = current && !current.semester.window_open_today && !overview.privileged;
  return (
    <div className="space-y-5">
      {overview.semesters.length === 0 ? <p className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">Sin semestres disponibles.</p> : null}
      <div className={`grid gap-4 md:grid-cols-2 ${overview.semesters.length >= 3 ? 'xl:grid-cols-3' : ''}`}>
        {overview.semesters.map(({ semester, allotment }, index) => (
          <SemesterTile
            key={semester.id}
            semester={semester}
            allotment={allotment}
            selected={semester.id === semesterId}
            delay={index * 90}
            onSelect={() => onSemester(semester.id)}
          />
        ))}
      </div>

      {windowClosed ? (
        <p className="flex items-start gap-2 rounded-2xl bg-amber-100 px-4 py-3 text-xs font-medium text-amber-900">
          <Lock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          La ventana de solicitud de este semestre no está abierta. Fuera de ella solo un colaborador con privilegio puede solicitar vacaciones; tú puedes hacer
          cambios por fuerza mayor.
        </p>
      ) : null}

      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">Trámite</p>
        <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Trámite">
          {kinds.map(([value, label]) => {
            const { icon: Icon, hint, color } = KIND_INFO[value];
            const active = kind === value;
            return (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onKind(value)}
                className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-left transition duration-200 hover:-translate-y-0.5 motion-reduce:hover:translate-y-0 ${
                  active ? 'text-white' : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
                style={active ? { background: color } : undefined}
              >
                <span
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                  style={{ background: active ? 'rgba(255,255,255,0.22)' : `${color}1f`, color: active ? '#fff' : color }}
                  aria-hidden="true"
                >
                  <Icon size={20} />
                </span>
                <span>
                  <span className="block text-sm font-bold leading-tight">{label}</span>
                  <span className={`block text-[11px] ${active ? 'text-white/85' : 'text-slate-500'}`}>{hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
