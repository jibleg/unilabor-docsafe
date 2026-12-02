import { CalendarClock, CopyCheck, FileCheck2, GraduationCap, X } from 'lucide-react';
import {
  READER_STATUS_LABEL,
  READER_STATUS_STYLE,
  canExtendReader,
  extendBlockReason,
  formatStamp,
} from '../../../pages/QualityReadingRoomPage.helpers';
import type { AcknowledgementStatus, ReadingAssignment } from '../../../types/models';

interface ReadingReaderRowProps {
  reader: ReadingAssignment;
  /** Publicación abierta: solo entonces se amplía o se selecciona. */
  publicationOpen: boolean;
  selected: boolean;
  onToggleSelected: (reader: ReadingAssignment) => void;
  onExtend: (reader: ReadingAssignment) => void;
  onCancel: (reader: ReadingAssignment) => void;
  onOpenSignedCopy: (reader: ReadingAssignment) => void;
  /** Encabezado de la fila; por defecto, el colaborador y su área. */
  heading?: { title: string; subtitle: string };
  /** false oculta la casilla de selección (no hay ampliación en lote en ese contexto). */
  selectable?: boolean;
}

const pagesPercent = (reader: ReadingAssignment): number =>
  reader.pages_total > 0 ? Math.min(100, Math.round((reader.pages_seen_count / reader.pages_total) * 100)) : 0;

const formatDuration = (seconds: number): string => {
  if (seconds <= 0) return '0 min';
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${Math.max(1, minutes)} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

const BAR_TONE: Record<AcknowledgementStatus, string> = {
  pending: 'bg-slate-300',
  in_progress: 'bg-amber-500',
  read: 'bg-sky-500',
  signed: 'bg-emerald-500',
  expired: 'bg-rose-500',
  cancelled: 'bg-slate-300',
};

/** Un lector del panel de la publicación: avance, plazos y acciones. */
export const ReadingReaderRow = ({
  reader,
  publicationOpen,
  selected,
  onToggleSelected,
  onExtend,
  onCancel,
  onOpenSignedCopy,
  heading,
  selectable = true,
}: ReadingReaderRowProps) => {
  const extendable = publicationOpen && canExtendReader(reader);
  const blockReason = extendBlockReason(reader);

  return (
    <li className={`rounded-xl border bg-white px-3 py-2.5 ${selected ? 'border-[var(--color-brand-300)] ring-1 ring-[var(--color-brand-300)]' : 'border-[rgba(0,65,106,0.1)]'}`}>
      <div className="flex flex-wrap items-center gap-2">
        {publicationOpen && selectable ? (
          // Casilla siempre en su lugar (deshabilitada si no aplica) para que la fila no salte.
          <span className="flex w-5 shrink-0 justify-center" title={extendable ? 'Seleccionar para ampliar el plazo' : blockReason ?? undefined}>
            {extendable || blockReason ? (
              <input
                type="checkbox"
                checked={selected}
                disabled={!extendable}
                onChange={() => onToggleSelected(reader)}
                aria-label={`Seleccionar a ${reader.user_name} para ampliar el plazo`}
                className="h-4 w-4 accent-[var(--color-brand-700)] disabled:opacity-30"
              />
            ) : null}
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-[var(--color-brand-700)]" title={heading?.title}>
            {heading?.title ?? reader.user_name}
          </p>
          <p className="truncate text-xs text-[var(--unilabor-neutral)]">{heading?.subtitle ?? reader.employee_area ?? 'Sin área'}</p>
        </div>
        {reader.induction_linked ? (
          <span
            title="Lectura de Inducción: solo consulta. RH la gestiona (plazo, cancelación) desde RH › Inducción"
            className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800"
          >
            <GraduationCap size={12} /> Inducción
          </span>
        ) : null}
        {reader.has_other_active && reader.status === 'expired' ? (
          <span
            title="Se le reasignó la lectura: tiene otra activa en esta publicación. Amplía esa."
            className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600"
          >
            <CopyCheck size={12} /> Reasignada
          </span>
        ) : null}
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${READER_STATUS_STYLE[reader.status]}`}>{READER_STATUS_LABEL[reader.status]}</span>
        {extendable ? (
          <button
            type="button"
            onClick={() => onExtend(reader)}
            title="Ampliar plazo (conserva lo que ya leyó)"
            aria-label={`Ampliar el plazo de ${reader.user_name}`}
            className={`rounded-full border p-1.5 ${
              reader.status === 'expired'
                ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                : 'border-[rgba(0,65,106,0.15)] text-[var(--color-brand-700)] hover:bg-[rgba(0,65,106,0.05)]'
            }`}
          >
            <CalendarClock size={14} />
          </button>
        ) : null}
        {reader.status === 'signed' ? (
          <button
            type="button"
            onClick={() => onOpenSignedCopy(reader)}
            title="Abrir la hoja de acuse firmada (no incluye el documento)"
            aria-label={`Ver hoja de acuse de ${reader.user_name}`}
            className="rounded-full border border-emerald-200 p-1.5 text-emerald-700 hover:bg-emerald-50"
          >
            <FileCheck2 size={14} />
          </button>
        ) : reader.status !== 'cancelled' && !reader.induction_linked ? (
          // Las de Inducción solo se consultan aquí: las gestiona RH.
          <button
            type="button"
            onClick={() => onCancel(reader)}
            title="Cancelar la lectura asignada"
            aria-label={`Cancelar la lectura de ${reader.user_name}`}
            className="rounded-full border border-rose-200 p-1.5 text-rose-700 hover:bg-rose-50"
          >
            <X size={14} />
          </button>
        ) : null}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[rgba(0,65,106,0.08)]">
          <div className={`h-full rounded-full transition-all ${BAR_TONE[reader.status]}`} style={{ width: `${pagesPercent(reader)}%` }} />
        </div>
        <span className="w-28 text-right text-xs font-semibold tabular-nums text-[var(--color-brand-700)]">
          {reader.pages_seen_count}/{reader.pages_total} pág. · {pagesPercent(reader)}%
        </span>
      </div>
      <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-[var(--unilabor-neutral)]">
        <span>Asignada {formatStamp(reader.assigned_at)}</span>
        <span>Vence {formatStamp(reader.deadline_at)}</span>
        {reader.started_at ? <span>Inició {formatStamp(reader.started_at)}</span> : <span>Sin iniciar</span>}
        {reader.active_seconds > 0 ? <span>Tiempo de lectura {formatDuration(reader.active_seconds)}</span> : null}
        {reader.read_completed_at ? <span>Terminó de leer {formatStamp(reader.read_completed_at)}</span> : null}
        {reader.signed_at ? <span className="font-semibold text-emerald-700">Firmó {formatStamp(reader.signed_at)}</span> : null}
      </p>
    </li>
  );
};
