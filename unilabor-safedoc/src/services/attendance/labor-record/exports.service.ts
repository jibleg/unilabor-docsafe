import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import pool from '../../../config/db';
import { withTransaction, type Queryable } from '../../../utils/transaction';
import { buildPaginatedResult, resolvePagination } from '../../../utils/pagination';
import { insertAuditEvent } from '../../audit.service';
import { conflict, invalid, notFound } from '../attendance-errors';
import { getAttendanceSettings } from '../attendance-settings.service';
import { addDays, daysBetween } from '../engine/time';
import { todayInZone } from '../timezone';
import { buildLaborRecord, toLocalIso, type RecordScope } from './data.service';
import { canonicalContent, toCsvFile, toJsonFile } from './formats';
import { renderLaborRecordPdf } from './pdf';
import { seal, sealKeyId, sealMatches, sha256 } from './seal';

/** Emision, descarga y verificacion del registro de jornada. */

export const RECORD_FORMATS = ['pdf', 'csv', 'json'] as const;
export type RecordFormat = (typeof RECORD_FORMATS)[number];

const MAX_PERIOD_DAYS = 366;

export const getLaborRecordsDir = (): string =>
  path.resolve(process.env.DIRECTORY_UPLOAD_ATTENDANCE_RECORDS?.trim() || path.join('uploads', 'attendance-labor-records'));

export type EmitScope = RecordScope & { employerId: number };

export const assertRecordPeriod = async (from: string, to: string): Promise<void> => {
  if (from > to) invalid('La fecha inicial no puede ser posterior a la final.');
  if (daysBetween(from, to) + 1 > MAX_PERIOD_DAYS) invalid(`El periodo máximo es de ${MAX_PERIOD_DAYS} días.`);
  const { timezone } = await getAttendanceSettings();
  if (to > addDays(todayInZone(timezone), -1)) invalid('El periodo solo puede incluir días ya cerrados (hasta ayer).');
};

interface ExportRow {
  id: number;
  folio: string;
  employer_name: string;
  period_from: string;
  period_to: string;
  branch_name: string | null;
  employee_name: string | null;
  people_count: number;
  day_count: number;
  content_seal: string;
  created_at: Date;
  created_by_name: string | null;
}

interface StoredExport extends ExportRow {
  files_seal: string;
  seal_key_id: string;
  pdf_sha256: string;
  csv_sha256: string;
  json_sha256: string;
  files_path: string;
}

const EXPORT_COLUMNS = `x.id::int AS id, x.folio, x.employer_name, x.period_from::text AS period_from, x.period_to::text AS period_to,
  b.name AS branch_name, e.full_name AS employee_name, x.people_count, x.day_count, x.content_seal, x.created_at, u.full_name AS created_by_name`;
const EXPORT_FROM = `FROM attendance.labor_record_exports x
  LEFT JOIN public.helpdesk_asset_units b ON b.id = x.branch_id
  LEFT JOIN public.employees e ON e.id = x.employee_id
  LEFT JOIN public.users u ON u.id = x.created_by_user_id`;

const toView = (row: ExportRow) => ({
  id: row.id,
  folio: row.folio,
  employer_name: row.employer_name,
  period_from: row.period_from,
  period_to: row.period_to,
  branch_name: row.branch_name,
  employee_name: row.employee_name,
  people_count: row.people_count,
  day_count: row.day_count,
  created_at: row.created_at.toISOString(),
  created_by_name: row.created_by_name,
});
export type LaborRecordExportView = ReturnType<typeof toView>;

const hashesText = (row: Pick<StoredExport, 'folio' | 'content_seal' | 'pdf_sha256' | 'csv_sha256' | 'json_sha256'>): string =>
  [row.folio, row.content_seal, row.pdf_sha256, row.csv_sha256, row.json_sha256].join('|');

/** Genera los tres archivos con una sola lectura de datos, los guarda y registra la emision. */
export const emitLaborRecord = async (
  scope: EmitScope,
  user: { id: string; ip: string | null },
  now: Date = new Date(),
  db?: Queryable,
): Promise<LaborRecordExportView> => {
  await assertRecordPeriod(scope.from, scope.to);
  const { timezone } = await getAttendanceSettings();
  const run = async (client: Queryable): Promise<LaborRecordExportView> => {
    const record = await buildLaborRecord(scope, client);
    if (!record.employer) return notFound('Patrón no encontrado.');
    if (record.people.length === 0) return conflict('No hay registros de ese patrón en el periodo.');
    const author = await client.query<{ full_name: string | null }>('SELECT full_name FROM public.users WHERE id = $1', [user.id]);

    // Folio consecutivo por año; el candado evita que dos emisiones tomen el mismo.
    await client.query('SELECT pg_advisory_xact_lock(7104, 1)');
    const issuedAt = toLocalIso(now, timezone);
    const prefix = `RJ-${issuedAt.slice(0, 4)}-`;
    const last = await client.query<{ next: number }>(
      `SELECT COALESCE(MAX(SUBSTRING(folio FROM '[0-9]+$')::int), 0) + 1 AS next FROM attendance.labor_record_exports WHERE folio LIKE $1`,
      [`${prefix}%`],
    );
    const folio = `${prefix}${String(last.rows[0]?.next ?? 1).padStart(5, '0')}`;
    const head = { folio, issued_at: issuedAt, issued_by: author.rows[0]?.full_name ?? 'SafeDoc' };
    const issue = { ...head, seal: seal(canonicalContent(record, head)) };

    const files: Record<RecordFormat, Buffer> = {
      pdf: await renderLaborRecordPdf(record, issue, now),
      csv: toCsvFile(record, issue),
      json: toJsonFile(record, issue),
    };
    const hashes = { pdf_sha256: sha256(files.pdf), csv_sha256: sha256(files.csv), json_sha256: sha256(files.json) };
    const relative = `${issuedAt.slice(0, 4)}/${folio}-${hashes.json_sha256.slice(0, 8)}`;
    const directory = path.join(getLaborRecordsDir(), relative);
    await mkdir(directory, { recursive: true });
    for (const format of RECORD_FORMATS) await writeFile(path.join(directory, `${folio}.${format}`), files[format], { flag: 'wx', mode: 0o600 });

    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO attendance.labor_record_exports
         (folio, employer_id, employer_name, period_from, period_to, branch_id, employee_id, people_count, day_count,
          content_seal, files_seal, seal_key_id, pdf_sha256, csv_sha256, json_sha256, files_path, created_by_user_id, created_at)
       VALUES ($1, $2, $3, $4::date, $5::date, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18) RETURNING id::int AS id`,
      [
        folio, scope.employerId, record.employer.legal_name, scope.from, scope.to, scope.branchId ?? null, scope.employeeId ?? null,
        record.people.length, record.people.reduce((sum, person) => sum + person.days.length, 0), issue.seal,
        seal(hashesText({ folio, content_seal: issue.seal, ...hashes })), sealKeyId(), hashes.pdf_sha256, hashes.csv_sha256, hashes.json_sha256,
        relative, user.id, now,
      ],
    );
    const id = rows[0]!.id;
    await insertAuditEvent(client, {
      user_id: user.id,
      action: 'attendance_labor_record_issued',
      ip_address: user.ip,
      module_code: 'ATTENDANCE',
      entity_type: 'attendance_labor_record',
      entity_id: id,
      employee_id: scope.employeeId ?? null,
      metadata: { folio, employer_id: scope.employerId, from: scope.from, to: scope.to, branch_id: scope.branchId ?? null },
    });
    const view = await client.query<ExportRow>(`SELECT ${EXPORT_COLUMNS} ${EXPORT_FROM} WHERE x.id = $1`, [id]);
    return toView(view.rows[0]!);
  };
  return db ? run(db) : withTransaction(run);
};

export const listLaborRecords = async (query: { employer_id?: number | undefined; page?: number | undefined; limit?: number | undefined }) => {
  const { page, limit, offset } = resolvePagination(query, { defaultLimit: 30, maxLimit: 100 });
  const { rows } = await pool.query<ExportRow & { total: number }>(
    `SELECT ${EXPORT_COLUMNS}, COUNT(*) OVER()::int AS total ${EXPORT_FROM}
      WHERE ($1::bigint IS NULL OR x.employer_id = $1) ORDER BY x.created_at DESC, x.id DESC LIMIT $2 OFFSET $3`,
    [query.employer_id ?? null, limit, offset],
  );
  return buildPaginatedResult(rows.map(toView), rows[0]?.total ?? 0, page, limit);
};

const STORED_COLUMNS = `${EXPORT_COLUMNS}, x.files_seal, x.seal_key_id, x.pdf_sha256, x.csv_sha256, x.json_sha256, x.files_path`;

/** Archivo emitido. Si el guardado ya no coincide con su huella, no se entrega. */
export const readLaborRecordFile = async (id: number, format: RecordFormat, db: Queryable = pool): Promise<{ folio: string; content: Buffer }> => {
  const { rows } = await db.query<StoredExport>(`SELECT ${STORED_COLUMNS} ${EXPORT_FROM} WHERE x.id = $1`, [id]);
  const row = rows[0];
  if (!row) return notFound('Documento no encontrado.');
  const content = await readFile(path.join(getLaborRecordsDir(), row.files_path, `${row.folio}.${format}`)).catch(() => null);
  if (!content) return notFound('El archivo del documento no está disponible.');
  if (sha256(content) !== row[`${format}_sha256`]) return conflict('El archivo guardado no coincide con el emitido. Avisa a Sistemas.');
  return { folio: row.folio, content };
};

export type VerificationStatus = 'valid' | 'altered' | 'unknown';

export interface Verification {
  status: VerificationStatus;
  format: RecordFormat | null;
  record: LaborRecordExportView | null;
}

/** Compara el archivo recibido con lo emitido: identico, alterado (trae un folio nuestro) o desconocido. */
export const verifyLaborRecord = async (content: Buffer, db: Queryable = pool): Promise<Verification> => {
  const hash = sha256(content);
  const { rows } = await db.query<StoredExport>(
    `SELECT ${STORED_COLUMNS} ${EXPORT_FROM} WHERE $1 IN (x.pdf_sha256, x.csv_sha256, x.json_sha256) LIMIT 1`,
    [hash],
  );
  const row = rows[0];
  if (row) {
    const format = RECORD_FORMATS.find((item) => row[`${item}_sha256`] === hash) ?? null;
    // Con la misma llave, ademas se comprueba que el registro de la emision no fue tocado en la base.
    const intact = row.seal_key_id !== sealKeyId() || sealMatches(hashesText(row), row.files_seal);
    return { status: intact ? 'valid' : 'altered', format, record: toView(row) };
  }
  const folio = /RJ-\d{4}-\d{5,}/.exec(content.toString('latin1'))?.[0];
  if (!folio) return { status: 'unknown', format: null, record: null };
  const known = await db.query<ExportRow>(`SELECT ${EXPORT_COLUMNS} ${EXPORT_FROM} WHERE x.folio = $1`, [folio]);
  return { status: known.rows[0] ? 'altered' : 'unknown', format: null, record: known.rows[0] ? toView(known.rows[0]) : null };
};
