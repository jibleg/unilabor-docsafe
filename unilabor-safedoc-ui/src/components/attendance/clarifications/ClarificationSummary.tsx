import { Paperclip } from 'lucide-react';
import { myClarificationFile, type Clarification } from '../../../api/service.api-my-attendance';
import { openAttendanceFile } from '../../../api/service.api-attendance-common';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { notifyError } from '../../../utils/notify';
import { formatDateTime } from '../shared/format';
import { CLARIFICATION_STATUS, KIND_LABEL, requestedTimes } from './clarificationHelpers';

export const StatusPill = ({ status }: { status: Clarification['status'] }) => (
  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${CLARIFICATION_STATUS[status].className}`}>{CLARIFICATION_STATUS[status].label}</span>
);

/** Solicitud y respuesta; `filePath` cambia según quién la mira (el colaborador o RH). */
export const ClarificationSummary = ({ item, filePath = myClarificationFile(item.id) }: { item: Clarification; filePath?: string }) => (
  <section className="space-y-2 rounded-2xl border border-[rgba(15,23,42,0.1)] p-4 text-sm">
    <div className="flex items-start justify-between gap-3">
      <p className="font-bold text-[var(--unilabor-ink)]">{KIND_LABEL[item.kind]}</p>
      <StatusPill status={item.status} />
    </div>
    {requestedTimes(item) ? <p className="font-semibold text-[var(--color-brand-700)]">{requestedTimes(item)}</p> : null}
    <p className="whitespace-pre-line text-[var(--unilabor-ink)]">{item.comment}</p>
    {item.file_name ? (
      <button
        type="button"
        className="inline-flex max-w-full items-center gap-1.5 text-xs font-semibold text-[var(--color-brand-700)] underline"
        onClick={() => void openAttendanceFile(filePath).catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo abrir el archivo.')))}
      >
        <Paperclip size={13} className="shrink-0" aria-hidden /> <span className="truncate">{item.file_name}</span>
      </button>
    ) : null}
    <p className="text-xs text-slate-500">Enviada {formatDateTime(item.created_at)}</p>
    {item.status !== 'pending' ? (
      <div className="border-t border-[rgba(15,23,42,0.08)] pt-2">
        <p className="text-[var(--unilabor-ink)]">
          {item.response ?? 'Aceptada.'}
          {item.incident_name ? ` Se registró: ${item.incident_name}.` : item.punches_created > 0 ? ' Se corrigieron tus checadas.' : ''}
        </p>
        <p className="text-xs text-slate-500">{item.resolved_by_name ?? 'Recursos Humanos'} · {formatDateTime(item.resolved_at)}</p>
      </div>
    ) : null}
  </section>
);
