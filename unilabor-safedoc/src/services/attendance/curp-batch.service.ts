import pool from '../../config/db';
import type { CurpBatchInput } from '../../schemas/attendance/curp-batch.schema';
import { withTransaction, type Queryable } from '../../utils/transaction';
import { conflict } from './attendance-errors';
import { isValidCurp } from './identity';

/** Captura en lote de la CURP a partir de la constancia del expediente de RH. */

export interface CurpCandidate {
  employee_id: number;
  full_name: string;
  branch_name: string | null;
  /** Constancia vigente en el expediente; null si no la tiene o su consulta esta deshabilitada. */
  document_id: number | null;
}

/** Colaboradores activos sin CURP capturada. */
export const listCurpCandidates = async (db: Queryable = pool): Promise<CurpCandidate[]> =>
  (
    await db.query<CurpCandidate>(
      `SELECT e.id::int AS employee_id, e.full_name, u.name AS branch_name, doc.id::int AS document_id
         FROM public.employees e
         LEFT JOIN attendance.employee_profiles p ON p.employee_id = e.id
         LEFT JOIN public.helpdesk_asset_units u ON u.id = e.branch_id
         LEFT JOIN LATERAL (
           SELECT d.id
             FROM public.employee_documents d
             JOIN public.document_types t ON t.id = d.document_type_id AND t.code = 'CURP' AND t.is_active
             JOIN public.document_sections s ON s.id = t.section_id AND s.is_active
             LEFT JOIN public.employee_document_section_access sa ON sa.employee_id = d.employee_id AND sa.section_id = s.id
             LEFT JOIN public.employee_document_type_access ta ON ta.employee_id = d.employee_id AND ta.document_type_id = t.id
            WHERE d.employee_id = e.id AND d.is_current AND d.status = 'active'
              AND COALESCE(sa.is_enabled, TRUE) AND COALESCE(ta.is_enabled, TRUE)
            ORDER BY d.id DESC
            LIMIT 1
         ) doc ON TRUE
        WHERE e.is_active AND p.curp IS NULL
        ORDER BY e.full_name`,
    )
  ).rows;

export interface CurpBatchResult {
  saved: number[];
  failed: Array<{ employee_id: number; message: string }>;
}

interface StoredRow {
  id: number;
  is_active: boolean;
  curp: string | null;
}

/** Guarda las filas validas y explica las demas. Nunca reemplaza una CURP ya capturada. */
export const saveCurps = async (items: CurpBatchInput['items'], db: Queryable): Promise<CurpBatchResult> => {
  const ids = items.map((item) => item.employee_id);
  const curps = items.map((item) => item.curp);
  const stored = await db.query<StoredRow>(
    `SELECT e.id::int AS id, e.is_active, p.curp
       FROM public.employees e LEFT JOIN attendance.employee_profiles p ON p.employee_id = e.id
      WHERE e.id = ANY($1::bigint[]) OR p.curp = ANY($2::text[])`,
    [ids, curps],
  );
  const byId = new Map(stored.rows.map((row) => [row.id, row]));
  const taken = new Set(stored.rows.map((row) => row.curp).filter(Boolean));
  const repeated = (values: Array<number | string>, value: number | string) => values.filter((item) => item === value).length > 1;

  const problemOf = ({ employee_id: id, curp }: CurpBatchInput['items'][number]): string | null => {
    const employee = byId.get(id);
    if (!employee?.is_active) return 'El colaborador no existe o está inactivo.';
    if (repeated(ids, id)) return 'El colaborador aparece repetido en el lote.';
    if (employee.curp) return 'Ya tiene una CURP capturada.';
    if (!isValidCurp(curp)) return 'CURP inválida: revisa la constancia.';
    if (taken.has(curp)) return 'Esa CURP ya la tiene otro colaborador.';
    if (repeated(curps, curp)) return 'La misma CURP aparece en otro colaborador del lote.';
    return null;
  };

  const failed: CurpBatchResult['failed'] = [];
  const valid = items.filter((item) => {
    const message = problemOf(item);
    if (message) failed.push({ employee_id: item.employee_id, message });
    return !message;
  });
  if (valid.length === 0) return { saved: [], failed };

  const { rows } = await db.query<{ id: number }>(
    `INSERT INTO attendance.employee_profiles (employee_id, curp)
     SELECT * FROM UNNEST($1::bigint[], $2::text[])
     ON CONFLICT (employee_id) DO UPDATE SET curp = EXCLUDED.curp WHERE attendance.employee_profiles.curp IS NULL
     RETURNING employee_id::int AS id`,
    [valid.map((item) => item.employee_id), valid.map((item) => item.curp)],
  );
  const saved = rows.map((row) => row.id);
  // Otra persona la capturo entre la revision y el guardado.
  for (const item of valid) {
    if (!saved.includes(item.employee_id)) failed.push({ employee_id: item.employee_id, message: 'Ya tiene una CURP capturada.' });
  }
  return { saved, failed };
};

export const saveCurpBatch = async (items: CurpBatchInput['items']): Promise<CurpBatchResult> => {
  try {
    return await withTransaction((client) => saveCurps(items, client));
  } catch (error) {
    if ((error as { code?: string })?.code === '23505') return conflict('Alguien capturó una de estas CURP al mismo tiempo. Vuelve a intentar.');
    throw error;
  }
};
