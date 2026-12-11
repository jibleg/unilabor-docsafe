import { registerAuditEvent } from '../audit.service';

/** Bitacora del modulo; un fallo de auditoria no debe tumbar la operacion. */
export const auditAnalytical = (
  userId: string,
  action: string,
  entityType: string,
  entityId: number,
  metadata: Record<string, unknown>,
) =>
  registerAuditEvent({
    user_id: userId,
    action,
    module_code: 'ANALYTICAL',
    entity_type: entityType,
    entity_id: entityId,
    metadata,
  }).catch(() => undefined);

/**
 * Arma `col = $n` para un UPDATE parcial. Las llaves vienen de un esquema Zod
 * cerrado (nunca de entrada libre), por eso es seguro usarlas como columnas.
 */
export const buildUpdateSet = (input: Record<string, unknown>, firstIndex = 1) => {
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [column, value] of Object.entries(input)) {
    if (value === undefined) continue;
    values.push(value);
    sets.push(`${column} = $${values.length + firstIndex - 1}`);
  }
  return { sets, values };
};

/** 'AAAA-MM' -> 'AAAA-MM-01' (primer dia del mes, como se guarda la vigencia). */
export const monthToDate = (month: string): string => `${month}-01`;

/** 'AAAA-MM' desplazado `delta` meses. */
export const shiftMonth = (month: string, delta: number): string => {
  const [year, mon] = month.split('-').map(Number) as [number, number];
  const date = new Date(Date.UTC(year, mon - 1 + delta, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
};

const MONTHS_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** 'AAAA-MM' -> 'octubre 2026'. */
export const monthNameEs = (month: string): string => {
  const [year, mon] = month.split('-').map(Number) as [number, number];
  return `${MONTHS_ES[mon - 1]} ${year}`;
};
