import { registerAuditEvent } from '../audit.service';
import { getUserPermissionCodes } from '../permission.service';

export const CAPTURE_PERMISSION = 'QUALITY.INDICATORS.CAPTURE';
export const MANAGE_PERMISSION = 'QUALITY.INDICATORS.MANAGE';
export const UNLOCK_PERMISSION = 'QUALITY.INDICATORS.UNLOCK';

/** Bitácora de Calidad; un fallo de auditoría no debe tumbar la operación. */
export const auditIndicators = (userId: string, action: string, entityType: string, entityId: number, metadata: Record<string, unknown>) =>
  registerAuditEvent({ user_id: userId, action, module_code: 'QUALITY', entity_type: entityType, entity_id: entityId, metadata }).catch(() => undefined);

export const loadAccess = async (userId: string) => {
  const codes = await getUserPermissionCodes(userId);
  return { canCapture: codes.has(CAPTURE_PERMISSION), canManage: codes.has(MANAGE_PERMISSION), canUnlock: codes.has(UNLOCK_PERMISSION) };
};

/** Columnas del catálogo, con los números como número (NUMERIC llega como texto). */
export const INDICATOR_COLUMNS = `i.id::int AS id, i.number::int AS number, i.name, i.process, i.objective, i.formula, i.direction,
  i.frequency, i.kind, i.unit, i.responsible_label, i.data_source, i.capture_notes, i.numerator_label, i.denominator_label,
  i.default_denominator::float8 AS default_denominator, i.yellow_from::float8 AS yellow_from, i.allow_progress, i.is_active`;
