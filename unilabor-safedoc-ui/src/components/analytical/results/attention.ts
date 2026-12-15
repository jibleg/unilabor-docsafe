import type { FollowupBrief, SheetItem } from '../../../api/service.api-analytical';
import { alertLabel } from '../ui/analyticalStyles';

/** Algo que revisar del analito en el mes: un aviso y, si lo tiene, su seguimiento. */
export interface AttentionRow {
  key: string;
  message: string;
  followup: FollowupBrief | null;
}

/** Une cada aviso con su seguimiento (mismo código y nivel) para no mostrarlos dos veces. */
export const attentionRows = (item: SheetItem): AttentionRow[] => {
  const pending = [...item.followups];
  const rows: AttentionRow[] = (item.performance?.alerts ?? []).map((alert, i) => {
    const at = pending.findIndex((f) => f.alert_code === alert.code && f.level === alert.level);
    return { key: `alert-${i}`, message: alert.message, followup: at >= 0 ? pending.splice(at, 1)[0]! : null };
  });
  // Seguimientos cuyo aviso ya no sale del cálculo (por ejemplo, tras una corrección).
  for (const followup of pending) {
    rows.push({ key: `followup-${followup.id}`, message: alertLabel(followup.alert_code, followup.level), followup });
  }
  item.warnings.forEach((message, i) => rows.push({ key: `warning-${i}`, message, followup: null }));
  return rows;
};

/** Falta atenderlo: no tiene un seguimiento cerrado. */
export const isPending = (row: AttentionRow) => row.followup?.status !== 'CLOSED';
