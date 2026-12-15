import { describe, expect, it } from 'vitest';
import type { SheetItem } from '../../../api/service.api-analytical';
import { attentionRows, isPending } from './attention';

const item = (patch: object) => ({ performance: null, warnings: [], followups: [], ...patch }) as unknown as SheetItem;
const alert = (level: number | null, message: string) => ({ code: 'SIGMA_LOW', level, message });
const followup = (id: number, level: number | null, status: string) => ({ id, alert_code: 'SIGMA_LOW', level, status });

describe('avisos de un analito', () => {
  it('une cada aviso con el seguimiento de su nivel', () => {
    const rows = attentionRows(
      item({ performance: { alerts: [alert(1, 'uno'), alert(3, 'tres')] }, followups: [followup(9, 3, 'CLOSED'), followup(8, 1, 'OPEN')] }),
    );
    expect(rows.map((r) => [r.message, r.followup?.id])).toEqual([['uno', 8], ['tres', 9]]);
    expect(rows.map(isPending)).toEqual([true, false]);
  });

  it('conserva los seguimientos sin aviso y los avisos de captura', () => {
    const rows = attentionRows(item({ warnings: ['Faltan niveles'], followups: [followup(5, 2, 'CLOSED')] }));
    expect(rows.map((r) => r.key)).toEqual(['followup-5', 'warning-0']);
    expect(rows.map(isPending)).toEqual([false, true]);
  });

  it('sin avisos no hay nada que atender', () => {
    expect(attentionRows(item({}))).toEqual([]);
  });
});
