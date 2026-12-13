import { CircleCheck, CircleDashed, ClipboardList, Hourglass, Ban, ShieldAlert } from 'lucide-react';
import {
  FOLLOWUP_KIND_LABELS,
  FOLLOWUP_STATUS_LABELS,
  type FollowupBrief,
  type FollowupKind,
  type FollowupStatus,
} from '../../../api/service.api-analytical';
import { alertLabel } from '../ui/analyticalStyles';

/** Colores por estado: pendiente ámbar, en revisión azul, cerrado lima, anulado gris. */
const STATUS_STYLE: Record<FollowupStatus, { className: string; icon: typeof CircleCheck }> = {
  OPEN: { className: 'bg-amber-50 text-amber-800 ring-amber-200/70', icon: CircleDashed },
  SUBMITTED: { className: 'bg-sky-50 text-sky-800 ring-sky-200/70', icon: Hourglass },
  CLOSED: { className: 'bg-lime-50 text-lime-800 ring-lime-200/70', icon: CircleCheck },
  VOIDED: { className: 'bg-slate-100 text-slate-500 ring-slate-200/70', icon: Ban },
};

export const FollowupStatusPill = ({ status }: { status: FollowupStatus }) => {
  const { className, icon: Icon } = STATUS_STYLE[status];
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${className}`}>
      <Icon size={11} /> {FOLLOWUP_STATUS_LABELS[status]}
    </span>
  );
};

export const FollowupKindPill = ({ kind }: { kind: FollowupKind }) =>
  kind === 'NONCONFORMITY' ? (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
      <ShieldAlert size={11} /> {FOLLOWUP_KIND_LABELS[kind]}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
      <ClipboardList size={11} /> {FOLLOWUP_KIND_LABELS[kind]}
    </span>
  );

/** Seguimientos del mes de un analito; cada uno abre su ficha. */
export const FollowupChips = ({ followups, onOpen }: { followups: FollowupBrief[]; onOpen: (id: number) => void }) => {
  if (!followups.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Seguimiento</span>
      {followups.map((followup) => (
        <button
          key={followup.id}
          type="button"
          onClick={() => onOpen(followup.id)}
          className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700 transition hover:border-lime-300 hover:bg-lime-50"
          title={`${FOLLOWUP_KIND_LABELS[followup.kind]} · ${FOLLOWUP_STATUS_LABELS[followup.status]}`}
        >
          {alertLabel(followup.alert_code, followup.level)}
          <FollowupStatusPill status={followup.status} />
        </button>
      ))}
    </div>
  );
};
