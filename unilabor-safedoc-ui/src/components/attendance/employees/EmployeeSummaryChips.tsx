import type { CSSProperties } from 'react';
import { Briefcase, Building2, CalendarClock, FileSignature, Hash, IdCard, Power, RefreshCw, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { EmployeeSummary } from '../../../api/service.api-attendance-employees';
import type { SummaryChipKey } from './readiness';

interface Props {
  summary: EmployeeSummary | null;
  active: SummaryChipKey | null;
  onSelect: (key: SummaryChipKey | null) => void;
}

/** Un color por filtro: pinta el icono y la cuenta, y rellena el boton cuando esta aplicado. */
const FILTERS: Array<{ key: SummaryChipKey; label: string; title?: string; icon: LucideIcon; color: string }> = [
  { key: 'enabled', label: 'Habilitados', icon: Power, color: '#047857' },
  { key: 'without_branch', label: 'Sin sucursal', icon: Building2, color: '#1d4ed8' },
  { key: 'without_device_number', label: 'Sin número', title: 'Sin número de empleado', icon: Hash, color: '#7c3aed' },
  { key: 'pending_sync', label: 'Por sincronizar', icon: RefreshCw, color: '#a16207' },
  { key: 'without_schedule', label: 'Sin horario', icon: CalendarClock, color: '#0e7490' },
  { key: 'without_employer', label: 'Sin patrón', icon: Briefcase, color: '#a21caf' },
  { key: 'without_curp', label: 'Sin CURP', icon: IdCard, color: '#c2410c' },
  { key: 'without_notice', label: 'Sin aviso firmado', icon: FileSignature, color: '#334155' },
  { key: 'sync_error', label: 'Con error', title: 'Con error de sincronización', icon: TriangleAlert, color: '#b91c1c' },
];

/** Grupo de filtros rapidos a todo el ancho; volver a pulsar el aplicado lo quita. */
export const EmployeeSummaryChips = ({ summary, active, onSelect }: Props) => (
  <div
    className="grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-[rgba(15,23,42,0.1)] bg-[rgba(15,23,42,0.1)] shadow-sm lg:grid-cols-9"
    role="group"
    aria-label="Resumen de colaboradores"
  >
    {FILTERS.map(({ key, label, title, icon: Icon, color }) => {
      const isActive = active === key;
      return (
        <button
          key={key}
          type="button"
          title={title}
          aria-pressed={isActive}
          onClick={() => onSelect(isActive ? null : key)}
          style={{ '--filter': color } as CSSProperties}
          className={`flex min-w-0 flex-col items-center gap-0.5 px-1 py-2.5 transition focus-visible:outline-2 focus-visible:-outline-offset-4 ${
            isActive
              ? 'bg-[var(--filter)] text-white focus-visible:outline-white'
              : 'bg-white text-[var(--filter)] hover:bg-[color-mix(in_srgb,var(--filter)_10%,white)] focus-visible:outline-[var(--filter)]'
          }`}
        >
          <span className="flex items-center gap-1.5 text-lg font-bold leading-6">
            <Icon size={16} aria-hidden="true" /> {summary ? summary[key] : '—'}
          </span>
          <span className={`w-full truncate text-center text-xs font-semibold ${isActive ? '' : 'text-[var(--unilabor-ink)]'}`}>{label}</span>
        </button>
      );
    })}
  </div>
);
