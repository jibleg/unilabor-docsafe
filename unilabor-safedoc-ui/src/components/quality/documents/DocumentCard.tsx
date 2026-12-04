import { CalendarClock, Edit3, Eye, FileText, GitBranch, Power, RotateCcw } from 'lucide-react';
import { Tooltip } from '../../Tooltip';
import type { Document } from '../../../types/models';
import { qChip, qIconButton, rise } from '../ui/qualityStyles';
import { STATUS_DISPLAY, formatDocDate, isDocExpired, versionNote } from './documentDisplay';

interface DocumentCardProps {
  document: Document;
  /** Posición en la cuadrícula, para la entrada escalonada. */
  index: number;
  canManage: boolean;
  busy: boolean;
  onView: () => void;
  onEdit: () => void;
  onToggleStatus: () => void;
}

export const DocumentCard = ({ document, index, canManage, busy, onView, onEdit, onToggleStatus }: DocumentCardProps) => {
  const status = STATUS_DISPLAY[document.status] ?? STATUS_DISPLAY.active;
  const expired = isDocExpired(document);
  const note = versionNote(document);
  const editable = canManage && document.status !== 'superseded';
  const muted = document.status !== 'active';

  return (
    <article
      style={rise(Math.min(index, 11), 120, 45)}
      className={`myv-rise group relative flex flex-col overflow-hidden rounded-2xl border border-white/80 p-5 ring-1 ring-slate-900/[0.05] backdrop-blur-xl shadow-[0_1px_2px_rgba(15,23,42,0.04),0_10px_28px_-20px_rgba(15,23,42,0.2)] transition duration-300 hover:-translate-y-1 hover:ring-teal-500/30 hover:shadow-[0_22px_44px_-22px_rgba(13,148,136,0.45)] ${muted ? 'bg-slate-50/60' : 'bg-white/75'}`}
    >
      <span
        className="pointer-events-none absolute -right-12 -top-12 h-32 w-32 rounded-full bg-teal-400/0 blur-2xl transition duration-500 group-hover:bg-teal-400/20"
        aria-hidden
      />
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-0.5 origin-left scale-x-0 bg-gradient-to-r from-teal-400 to-teal-700 transition-transform duration-500 group-hover:scale-x-100"
        aria-hidden
      />
      <div className="flex items-start justify-between gap-3">
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition duration-300 group-hover:scale-110 group-hover:-rotate-3 ${muted ? 'bg-slate-100 text-slate-400' : 'bg-teal-50 text-teal-600 ring-1 ring-teal-600/10'}`}
          aria-hidden
        >
          <FileText size={19} strokeWidth={1.7} />
        </span>
        <div className="flex flex-wrap justify-end gap-1.5">
          <span className={`${qChip} ${status.chip}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
            {status.label}
          </span>
          {expired && <span className={`${qChip} bg-rose-50 text-rose-700 ring-1 ring-rose-600/15`}>Vencido</span>}
        </div>
      </div>

      <p className="mt-4 truncate text-[11px] font-semibold uppercase tracking-[0.08em] text-teal-700/80" title={document.category_name}>
        {document.category_name || 'Sin área'}
      </p>
      <Tooltip
        className="block w-full"
        content={
          <div className="space-y-1.5">
            <p className="text-sm font-bold text-white">{document.title}</p>
            <p className="text-xs leading-5 text-white/75">{document.description || 'Sin descripción'}</p>
          </div>
        }
      >
        <h3 className="mt-1 line-clamp-2 text-[15px] font-semibold leading-snug text-slate-900">{document.title}</h3>
        <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-slate-500">{document.description || 'Sin descripción'}</p>
      </Tooltip>

      {note && (
        <p className="mt-3 inline-flex items-center gap-1.5 self-start rounded-lg bg-slate-50 px-2.5 py-1 text-[11px] text-slate-600 ring-1 ring-slate-200">
          <GitBranch size={12} className="text-slate-400" /> {note}
        </p>
      )}

      <div className="mt-auto pt-4">
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
          <span className={`inline-flex items-center gap-1.5 ${expired ? 'font-medium text-rose-600' : ''}`}>
            <CalendarClock size={13} className={expired ? 'text-rose-500' : 'text-slate-400'} />
            {document.expiry_date ? `Vence ${formatDocDate(document.expiry_date)}` : 'Sin vencimiento'}
          </span>
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
          <button
            type="button"
            onClick={onView}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-teal-700 transition hover:bg-teal-50"
          >
            <Eye size={15} /> Ver documento
          </button>
          {editable && (
            <div className="flex items-center gap-0.5 opacity-80 transition group-hover:opacity-100">
              <button type="button" onClick={onEdit} className={qIconButton} title="Editar metadatos o reemplazar el documento vigente" aria-label="Editar">
                <Edit3 size={16} />
              </button>
              <button
                type="button"
                onClick={onToggleStatus}
                disabled={busy}
                className={qIconButton}
                title={document.status === 'inactive' ? 'Reactivar documento' : 'Inactivar documento'}
                aria-label={document.status === 'inactive' ? 'Reactivar' : 'Inactivar'}
              >
                {document.status === 'inactive' ? <RotateCcw size={16} /> : <Power size={16} />}
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
