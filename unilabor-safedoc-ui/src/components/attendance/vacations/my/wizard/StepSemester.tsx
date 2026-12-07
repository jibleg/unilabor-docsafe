import { CalendarPlus, CheckCircle2, LifeBuoy, Lock, ShieldCheck, type LucideIcon } from 'lucide-react';
import type { MyVacationsOverview } from '../../../../../types/vacations';
import { SemesterTile } from '../SemesterTile';
import type { MyKind } from './wizardLogic';

interface StepSemesterProps {
  overview: MyVacationsOverview;
  semesterId: number | null;
  /** RH tiene abierta hoy la ventana de solicitud del periodo. */
  requestOpen: boolean;
  kind: MyKind;
  kinds: Array<[MyKind, string]>;
  onKind: (kind: MyKind) => void;
}

const KIND_INFO: Record<MyKind, { icon: LucideIcon; hint: string; color: string }> = {
  request: { icon: CalendarPlus, hint: 'Elige días libres', color: '#8b5cf6' },
  privileged_change: { icon: ShieldCheck, hint: 'Mueve días aprobados', color: '#0ea5e9' },
  force_majeure: { icon: LifeBuoy, hint: 'Imprevisto justificado', color: '#f97316' },
};

/** Paso 1: el periodo que habilitó RH (no se elige) y el tipo de trámite. */
export const StepSemester = ({ overview, semesterId, requestOpen, kind, kinds, onKind }: StepSemesterProps) => {
  const current = overview.semesters.find((item) => item.semester.id === semesterId);
  return (
    <div className="space-y-5">
      {current ? (
        <div className="mx-auto max-w-md">
          <SemesterTile semester={current.semester} allotment={current.allotment} delay={0} />
        </div>
      ) : (
        <p className="rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">Recursos Humanos aún no habilita un periodo de vacaciones.</p>
      )}

      {current && requestOpen ? (
        <p className="flex items-start gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
          <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          Periodo habilitado por Recursos Humanos.
        </p>
      ) : null}
      {current && !requestOpen ? (
        <p className="flex items-start gap-2 rounded-2xl bg-amber-100 px-4 py-3 text-xs font-medium text-amber-900">
          <Lock size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {overview.privileged
            ? 'Recursos Humanos aún no abre el periodo para solicitar vacaciones. Con tu privilegio puedes solicitar fuera de él o hacer cambios.'
            : 'Recursos Humanos aún no abre el periodo para solicitar vacaciones. Mientras tanto solo puedes hacer cambios por fuerza mayor de tus días aprobados.'}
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
