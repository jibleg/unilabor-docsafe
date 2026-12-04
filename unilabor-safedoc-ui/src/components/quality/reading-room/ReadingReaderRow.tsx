import { CalendarClock, CopyCheck, FileCheck2, GraduationCap, X } from 'lucide-react';
import {
  READER_STATUS_LABEL,
  READER_STATUS_STYLE,
  canExtendReader,
  extendBlockReason,
  formatStamp,
} from '../../../pages/QualityReadingRoomPage.helpers';
import type { AcknowledgementStatus, ReadingAssignment } from '../../../types/models';
import { qChip, qDangerIconButton, qIconButton } from '../ui/qualityStyles';
import { SelectToggle } from './SelectToggle';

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

// Botones de ícono con color de estado (mismo tamaño que qIconButton).
const ICON_BUTTON_BASE = 'inline-flex h-8 w-8 items-center justify-center rounded-lg transition';
const EXPIRED_EXTEND_BUTTON = `${ICON_BUTTON_BASE} text-rose-600 hover:bg-rose-50 hover:text-rose-700`;
const SIGNED_COPY_BUTTON = `${ICON_BUTTON_BASE} text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700`;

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
    <li
      className={`myv-rise group rounded-2xl border bg-white/80 px-3.5 py-3 backdrop-blur transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_-18px_rgba(15,23,42,0.25)] ${
        selected ? 'border-teal-300 bg-teal-50/40 ring-2 ring-teal-500/15' : 'border-slate-200/70 hover:border-teal-200'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        {publicationOpen && selectable ? (
          // Interruptor siempre en su lugar (deshabilitado si no aplica) para que la fila no salte.
          <span className="flex w-9 shrink-0 justify-center">
            {extendable || blockReason ? (
              <SelectToggle
                checked={selected}
                disabled={!extendable}
                onChange={() => onToggleSelected(reader)}
                title={extendable ? 'Seleccionar para ampliar el plazo' : blockReason ?? undefined}
                ariaLabel={`Seleccionar ${heading?.title ?? `a ${reader.user_name}`} para ampliar el plazo`}
              />
            ) : null}
          </span>
        ) : null}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold tracking-tight text-slate-900" title={heading?.title}>
            {heading?.title ?? reader.user_name}
          </p>
          <p className="truncate text-xs text-slate-500">{heading?.subtitle ?? reader.employee_area ?? 'Sin área'}</p>
        </div>
        {reader.induction_linked ? (
          <span
            title="Lectura de Inducción: solo consulta. RH la gestiona (plazo, cancelación) desde RH › Inducción"
            className={`${qChip} bg-violet-50 text-violet-700 ring-1 ring-violet-600/15`}
          >
            <GraduationCap size={12} /> Inducción
          </span>
        ) : null}
        {reader.has_other_active && reader.status === 'expired' ? (
          <span
            title="Se le reasignó la lectura: tiene otra activa en esta publicación. Amplía esa."
            className={`${qChip} bg-slate-50 text-slate-600 ring-1 ring-slate-600/15`}
          >
            <CopyCheck size={12} /> Reasignada
          </span>
        ) : null}
        <span className={`${qChip} ${READER_STATUS_STYLE[reader.status]}`}>{READER_STATUS_LABEL[reader.status]}</span>
        {extendable ? (
          <button
            type="button"
            onClick={() => onExtend(reader)}
            title="Ampliar plazo (conserva lo que ya leyó)"
            aria-label={`Ampliar el plazo de ${reader.user_name}`}
            className={reader.status === 'expired' ? EXPIRED_EXTEND_BUTTON : qIconButton}
          >
            <CalendarClock size={16} />
          </button>
        ) : null}
        {reader.status === 'signed' ? (
          <button
            type="button"
            onClick={() => onOpenSignedCopy(reader)}
            title="Abrir la hoja de acuse firmada (no incluye el documento)"
            aria-label={`Ver hoja de acuse de ${reader.user_name}`}
            className={SIGNED_COPY_BUTTON}
          >
            <FileCheck2 size={16} />
          </button>
        ) : reader.status !== 'cancelled' && !reader.induction_linked ? (
          // Las de Inducción solo se consultan aquí: las gestiona RH.
          <button
            type="button"
            onClick={() => onCancel(reader)}
            title="Cancelar la lectura asignada"
            aria-label={`Cancelar la lectura de ${reader.user_name}`}
            className={qDangerIconButton}
          >
            <X size={16} />
          </button>
        ) : null}
      </div>
      <div className="mt-2 flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100">
          <div className={`myv-bar h-full rounded-full transition-all duration-500 ${BAR_TONE[reader.status]}`} style={{ width: `${pagesPercent(reader)}%` }} />
        </div>
        <span className="w-28 text-right text-xs font-medium tabular-nums text-slate-700">
          {reader.pages_seen_count}/{reader.pages_total} pág. · {pagesPercent(reader)}%
        </span>
      </div>
      <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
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
