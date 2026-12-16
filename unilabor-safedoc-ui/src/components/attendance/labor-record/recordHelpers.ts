import type { RecordNoticeCode, RecordVerification } from '../../../api/service.api-attendance-labor-record';

export const NOTICE_TEXT: Record<RecordNoticeCode, (count: number) => string> = {
  missing_curp: (count) => `${count} sin CURP`,
  missing_position: (count) => `${count} sin puesto`,
  no_records: (count) => `${count} sin días calculados en el periodo`,
  without_employer: (count) => `${count} sin patrón asignado: no aparecen en ningún documento`,
  pending_review: (count) => `${count} ${count === 1 ? 'día' : 'días'} con checadas por revisar`,
  unlinked_punches: (count) => `${count} ${count === 1 ? 'checada' : 'checadas'} sin colaborador`,
};

export const VERIFICATION: Record<RecordVerification['status'], { title: string; text: string; className: string }> = {
  valid: { title: 'Archivo auténtico', text: 'Es idéntico al que emitió SafeDoc.', className: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  altered: { title: 'Archivo alterado', text: 'Tiene un folio de SafeDoc, pero no coincide con el emitido.', className: 'border-red-200 bg-red-50 text-red-800' },
  unknown: { title: 'No emitido por SafeDoc', text: 'No corresponde a ningún documento emitido.', className: 'border-amber-200 bg-amber-50 text-amber-900' },
};

/** Mes anterior completo respecto a hoy ('AAAA-MM-DD'). */
export const previousMonth = (today: string): { from: string; to: string } => {
  const [year, month] = today.split('-').map(Number) as [number, number, number];
  const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return { from: iso(new Date(year, month - 2, 1)), to: iso(new Date(year, month - 1, 0)) };
};
