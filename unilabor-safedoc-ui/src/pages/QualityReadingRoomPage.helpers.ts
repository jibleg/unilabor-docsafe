import type { AcknowledgementStatus, BulkExtendScope, ReadingAssignment, ReadingPublication } from '../types/models';

export const READER_STATUS_LABEL: Record<AcknowledgementStatus, string> = {
  pending: 'Pendiente',
  in_progress: 'En lectura',
  read: 'Leído · falta firmar',
  signed: 'Firmado',
  expired: 'Vencido',
  cancelled: 'Cancelado',
};

export const READER_STATUS_STYLE: Record<AcknowledgementStatus, string> = {
  pending: 'bg-slate-100 text-slate-700',
  in_progress: 'bg-amber-100 text-amber-800',
  read: 'bg-sky-100 text-sky-800',
  signed: 'bg-emerald-100 text-emerald-800',
  expired: 'bg-rose-100 text-rose-800',
  cancelled: 'bg-slate-100 text-slate-500',
};

export const formatStamp = (value: string | null): string =>
  value
    ? new Date(value).toLocaleString('es-MX', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      })
    : '—';

/** Porcentaje de firmas sobre el total asignado: es el avance que importa. */
export const signedPercent = (publication: ReadingPublication): number => {
  if (publication.readers_total <= 0) {
    return 0;
  }
  return Math.round((publication.readers_signed / publication.readers_total) * 100);
};

// Estados que admiten "Ampliar plazo": todavía sin firmar ni cancelar.
const EXTENDABLE_STATUSES: AcknowledgementStatus[] = ['pending', 'in_progress', 'read', 'expired'];

/**
 * Por qué Calidad no puede ampliar el plazo de esta lectura desde aquí, o null
 * si sí puede. Mismas reglas que el servidor (salvo el límite actual, que
 * depende de las horas que se elijan).
 */
export const extendBlockReason = (reader: ReadingAssignment): string | null => {
  if (!EXTENDABLE_STATUSES.includes(reader.status)) return null;
  if (reader.induction_linked) return 'Lectura de Inducción: solo consulta. RH la gestiona desde RH › Inducción';
  if (reader.has_other_active) return 'Tiene otra lectura activa en esta publicación: amplía esa';
  return null;
};

/** true si la lectura se puede ampliar (o seleccionar para ampliar en lote). */
export const canExtendReader = (reader: ReadingAssignment): boolean =>
  EXTENDABLE_STATUSES.includes(reader.status) && extendBlockReason(reader) === null;

/** Qué amplía el modal «Ampliar plazo»: un lector, un lote de la publicación, lecturas de un colaborador o las vencidas de varios documentos. */
export type ExtendTarget =
  | { kind: 'one'; reader: ReadingAssignment }
  | { kind: 'bulk'; publicationId: number; scope: BulkExtendScope; readingIds?: number[]; count: number }
  | { kind: 'collaborator'; userId: string; userName: string; scope: BulkExtendScope; readingIds?: number[]; count: number }
  | { kind: 'documents'; publicationIds: number[]; count: number };
