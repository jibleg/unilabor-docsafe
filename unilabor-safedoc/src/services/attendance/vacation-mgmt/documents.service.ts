import { createHash } from 'crypto';
import pool from '../../../config/db';
import { withTransaction, type Queryable } from '../../../utils/transaction';
import { writeSignaturePng } from '../../../utils/signature-image';
import { conflict, invalid, notFound } from '../attendance-errors';
import { contiguousRanges } from '../engine/vacation-rules';
import { buildCalendarGrid, type MonthGridDay } from './calendar.service';
import { notifyMany } from './notices.service';
import { KIND_LABELS } from './requests.service';
import { getSemester, type SemesterView } from './semesters.service';

/**
 * REH-REG-014 Calendarizacion del semestre y sus adendas. RH genera la foto
 * (snapshot) y la envia a firma del Director General, que firma desde su Buzon
 * de firmas. Cada solicitud resuelta queda documentada una sola vez: en la
 * calendarizacion o en la primera adenda posterior.
 */

export type DocType = 'calendar' | 'addendum';
export type DocStatus = 'in_signature' | 'signed' | 'cancelled';

export interface CalendarVacationRow {
  employee_id: number;
  full_name: string;
  employee_code: string;
  position: string | null;
  branch_name: string | null;
  ranges: Array<{ start: string; end: string; days: number }>;
  total_days: number;
}

/** Que dias lista la vista previa: autorizados, solicitados (aun sin resolver) o ambos. */
export type PreviewDays = 'authorized' | 'requested' | 'both';

/** Fila de la vista previa: suma a lo autorizado los dias que esperan resolucion. */
export interface PreviewVacationRow extends CalendarVacationRow {
  requested_ranges: Array<{ start: string; end: string; days: number }>;
  requested_days: number;
}

export interface AddendumChangeRow {
  request_id: number;
  folio: string | null;
  kind_label: string;
  employee_name: string;
  position: string | null;
  branch_name: string | null;
  added: string[];
  removed: string[];
  net_days: number;
  resolved_at: string | null;
  notes: string | null;
}

export interface DocumentSnapshot {
  semester: { id: number; label: string; start_date: string; end_date: string; year: number; half: number };
  generated_at: string;
  generated_by: string | null;
  grid: MonthGridDay[];
  vacations: CalendarVacationRow[];
  changes: AddendumChangeRow[];
}

export interface VacationDocumentView {
  id: number;
  semester_id: number;
  doc_type: DocType;
  sequence: number;
  folio: string;
  status: DocStatus;
  director: { id: number; full_name: string };
  requested_by_name: string | null;
  requested_at: string;
  signed_at: string | null;
  signed_on_behalf: boolean;
  cancelled_at: string | null;
  cancel_reason: string | null;
  vacations: number;
  changes: number;
}

interface DocRow {
  id: string; semester_id: string; doc_type: DocType; sequence: number; folio: string; status: DocStatus;
  director_employee_id: string; director_name: string; requested_by_name: string | null; requested_at: Date;
  signed_at: Date | null; signed_on_behalf: boolean; cancelled_at: Date | null; cancel_reason: string | null;
  vacations: number; changes: number;
}

const SELECT_DOC = `
  SELECT d.id::text, d.semester_id::text, d.doc_type, d.sequence, d.folio, d.status, d.director_employee_id::text,
         de.full_name AS director_name, ru.full_name AS requested_by_name, d.requested_at, d.signed_at, d.signed_on_behalf,
         d.cancelled_at, d.cancel_reason,
         COALESCE(jsonb_array_length(d.snapshot -> 'vacations'), 0)::int AS vacations,
         COALESCE(jsonb_array_length(d.snapshot -> 'changes'), 0)::int AS changes
    FROM attendance.vacation_documents d
    JOIN public.employees de ON de.id = d.director_employee_id
    LEFT JOIN public.users ru ON ru.id = d.requested_by_user_id`;

const toView = (row: DocRow): VacationDocumentView => ({
  id: Number(row.id),
  semester_id: Number(row.semester_id),
  doc_type: row.doc_type,
  sequence: row.sequence,
  folio: row.folio,
  status: row.status,
  director: { id: Number(row.director_employee_id), full_name: row.director_name },
  requested_by_name: row.requested_by_name,
  requested_at: row.requested_at.toISOString(),
  signed_at: row.signed_at ? row.signed_at.toISOString() : null,
  signed_on_behalf: row.signed_on_behalf,
  cancelled_at: row.cancelled_at ? row.cancelled_at.toISOString() : null,
  cancel_reason: row.cancel_reason,
  vacations: row.vacations,
  changes: row.changes,
});

export const listDocuments = async (semesterId: number): Promise<VacationDocumentView[]> => {
  const { rows } = await pool.query<DocRow>(`${SELECT_DOC} WHERE d.semester_id = $1 ORDER BY d.doc_type, d.sequence, d.id`, [semesterId]);
  return rows.map(toView);
};

export const getDocument = async (id: number, db: Queryable = pool): Promise<VacationDocumentView & { snapshot: DocumentSnapshot; signature_path: string | null }> => {
  const { rows } = await db.query<DocRow & { snapshot: DocumentSnapshot; signature_path: string | null }>(
    `${SELECT_DOC.replace('FROM attendance.vacation_documents d', ', d.snapshot, d.signature_path FROM attendance.vacation_documents d')} WHERE d.id = $1`,
    [id],
  );
  const row = rows[0];
  if (!row) return notFound('Documento no encontrado.');
  return { ...toView(row), snapshot: row.snapshot, signature_path: row.signature_path };
};

/** Quien sale de vacaciones y cuando; los dias colectivos aplican a todos y van solo en el calendario (verde). */
const loadVacationRows = async (semester: SemesterView, branchId: number | null, db: Queryable): Promise<CalendarVacationRow[]> => {
  const { rows } = await db.query<{
    employee_id: string; full_name: string; employee_code: string; position: string | null; branch_name: string | null;
    start_date: string; end_date: string; days: number | null;
  }>(
    `SELECT i.employee_id::text, e.full_name, e.employee_code, COALESCE(pp.name, e.position) AS position, u.name AS branch_name,
            i.start_date::text, i.end_date::text, i.days::float8
       FROM attendance.incidents i
       JOIN attendance.incident_types t ON t.id = i.incident_type_id
       JOIN public.employees e ON e.id = i.employee_id AND e.is_active
       LEFT JOIN public.rh_positions pp ON pp.id = e.primary_position_id
       LEFT JOIN public.helpdesk_asset_units u ON u.id = e.branch_id
       LEFT JOIN attendance.vacation_requests r ON r.id = i.vacation_request_id
      WHERE i.incident_status = 'authorized' AND t.deducts_vacation AND t.code <> 'company_rest' AND NOT t.is_hourly
        AND r.kind IS DISTINCT FROM 'collective'
        AND i.start_date <= $2::date AND i.end_date >= $1::date
        AND ($3::bigint IS NULL OR e.branch_id = $3)
      ORDER BY u.name NULLS LAST, e.full_name, i.start_date`,
    [semester.start_date, semester.end_date, branchId],
  );
  const byEmployee = new Map<number, CalendarVacationRow>();
  for (const row of rows) {
    const id = Number(row.employee_id);
    const current = byEmployee.get(id) ?? {
      employee_id: id, full_name: row.full_name, employee_code: row.employee_code, position: row.position,
      branch_name: row.branch_name, ranges: [], total_days: 0,
    };
    current.ranges.push({ start: row.start_date, end: row.end_date, days: row.days ?? 0 });
    current.total_days += row.days ?? 0;
    byEmployee.set(id, current);
  }
  return [...byEmployee.values()];
};

type PersonRow = Pick<CalendarVacationRow, 'employee_id' | 'full_name' | 'employee_code' | 'position' | 'branch_name'>;
export type RequestedRow = PersonRow & { days: Array<{ date: string; working: boolean }> };

/** Dias pedidos en solicitudes sin resolver (en una resuelta por rondas, solo los que faltan). */
const loadRequestedRows = async (semester: SemesterView, branchId: number | null, db: Queryable): Promise<RequestedRow[]> => {
  const { rows } = await db.query<{
    employee_id: string; full_name: string; employee_code: string; position: string | null; branch_name: string | null;
    days: Array<{ date: string; working: boolean }>;
  }>(
    `SELECT e.id::text AS employee_id, e.full_name, e.employee_code, COALESCE(pp.name, e.position) AS position, u.name AS branch_name,
            jsonb_agg(jsonb_build_object('date', d.day_date::text, 'working', d.is_working_day) ORDER BY d.day_date) AS days
       FROM attendance.vacation_requests r
       JOIN attendance.vacation_request_days d ON d.request_id = r.id AND d.operation = 'add' AND d.decision = 'pending'
       JOIN public.employees e ON e.id = r.employee_id AND e.is_active
       LEFT JOIN public.rh_positions pp ON pp.id = e.primary_position_id
       LEFT JOIN public.helpdesk_asset_units u ON u.id = e.branch_id
      WHERE r.status = 'submitted' AND d.day_date BETWEEN $1::date AND $2::date
        AND ($3::bigint IS NULL OR e.branch_id = $3)
      GROUP BY e.id, e.full_name, e.employee_code, COALESCE(pp.name, e.position), u.name`,
    [semester.start_date, semester.end_date, branchId],
  );
  return rows.map((row) => ({ ...row, employee_id: Number(row.employee_id) }));
};

/** Une por colaborador lo autorizado y lo solicitado, y deja solo a quien tiene dias del filtro elegido. */
export const mergePreviewRows = (authorized: CalendarVacationRow[], requested: RequestedRow[], days: PreviewDays): PreviewVacationRow[] => {
  const byEmployee = new Map<number, PreviewVacationRow>(
    authorized.map((row) => [row.employee_id, { ...row, requested_ranges: [], requested_days: 0 }]),
  );
  for (const { days: pending, ...person } of requested) {
    const current = byEmployee.get(person.employee_id) ?? { ...person, ranges: [], total_days: 0, requested_ranges: [], requested_days: 0 };
    const working = new Set(pending.filter((day) => day.working).map((day) => day.date));
    current.requested_ranges = contiguousRanges(pending.map((day) => day.date)).map(([start, end]) => ({
      start,
      end,
      days: [...working].filter((date) => date >= start && date <= end).length,
    }));
    current.requested_days = working.size;
    byEmployee.set(person.employee_id, current);
  }
  return [...byEmployee.values()]
    .filter((row) => (days !== 'requested' && row.ranges.length > 0) || (days !== 'authorized' && row.requested_ranges.length > 0))
    .sort(
      (a, b) =>
        Number(a.branch_name === null) - Number(b.branch_name === null) ||
        (a.branch_name ?? '').localeCompare(b.branch_name ?? '', 'es') ||
        a.full_name.localeCompare(b.full_name, 'es'),
    );
};

const loadUndocumentedChanges = async (semesterId: number, branchId: number | null, db: Queryable): Promise<Array<AddendumChangeRow & { id: number }>> => {
  const { rows } = await db.query<{
    id: string; folio: string | null; kind: keyof typeof KIND_LABELS; full_name: string; position: string | null; branch_name: string | null;
    approved_days: number | null; resolved_at: Date | null; resolution_notes: string | null; added: string[]; removed: string[];
  }>(
    `SELECT r.id::text, r.folio, r.kind, e.full_name, COALESCE(pp.name, e.position) AS position, u.name AS branch_name, r.approved_days::float8, r.resolved_at,
            r.resolution_notes,
            ARRAY(SELECT d.day_date::text FROM attendance.vacation_request_days d WHERE d.request_id = r.id AND d.operation = 'add' AND d.decision = 'approved' ORDER BY d.day_date) AS added,
            ARRAY(SELECT d.day_date::text FROM attendance.vacation_request_days d WHERE d.request_id = r.id AND d.operation = 'remove' AND d.decision = 'approved' ORDER BY d.day_date) AS removed
       FROM attendance.vacation_requests r
       JOIN public.employees e ON e.id = r.employee_id
       LEFT JOIN public.rh_positions pp ON pp.id = e.primary_position_id
       LEFT JOIN public.helpdesk_asset_units u ON u.id = e.branch_id
      WHERE r.semester_id = $1 AND r.addendum_document_id IS NULL
        AND r.status IN ('approved', 'partially_approved', 'applied')
        AND ($2::bigint IS NULL OR e.branch_id = $2)
      ORDER BY r.resolved_at, r.id`,
    [semesterId, branchId],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    request_id: Number(row.id),
    folio: row.folio,
    kind_label: KIND_LABELS[row.kind] ?? row.kind,
    employee_name: row.full_name,
    position: row.position,
    branch_name: row.branch_name,
    added: row.added,
    removed: row.removed,
    net_days: row.approved_days ?? 0,
    resolved_at: row.resolved_at ? row.resolved_at.toISOString() : null,
    notes: row.resolution_notes,
  }));
};

const assertDirector = async (directorEmployeeId: number, db: Queryable): Promise<void> => {
  const { rows } = await db.query<{ is_active: boolean; user_id: string | null }>(
    'SELECT is_active, user_id::text FROM public.employees WHERE id = $1',
    [directorEmployeeId],
  );
  const director = rows[0];
  if (!director || !director.is_active) invalid('El Director General elegido no existe o esta dado de baja.');
  if (!director!.user_id) invalid('El Director General elegido no tiene usuario: no podria abrir su Buzon de firmas.');
};

/** Foto del documento con los datos del momento: la misma para la vista previa y para el envio a firma. */
const buildSnapshot = async (
  semester: SemesterView,
  authorized: CalendarVacationRow[],
  changes: AddendumChangeRow[],
  userId: string,
  db: Queryable,
): Promise<DocumentSnapshot> => {
  const author = await db.query<{ full_name: string | null }>('SELECT full_name FROM public.users WHERE id = $1', [userId]);
  return {
    semester: { id: semester.id, label: semester.label, start_date: semester.start_date, end_date: semester.end_date, year: semester.year, half: semester.half },
    generated_at: new Date().toISOString(),
    generated_by: author.rows[0]?.full_name ?? null,
    grid: await buildCalendarGrid(semester.start_date, semester.end_date, db),
    vacations: authorized,
    changes,
  };
};

const nextAddendumSequence = (docs: Array<{ doc_type: DocType; sequence: number }>): number =>
  docs.filter((doc) => doc.doc_type === 'addendum').reduce((max, doc) => Math.max(max, doc.sequence), 0) + 1;

export interface PreviewOptions {
  days: PreviewDays;
  /** Unidad; null = todas. */
  branchId: number | null;
  /** Director General elegido para firmar; null = aun sin elegir. */
  directorId: number | null;
}

export interface DocumentPreview {
  doc_type: DocType;
  sequence: number;
  snapshot: DocumentSnapshot;
  days: PreviewDays;
  /** Unidad elegida; null = todas. */
  branch_name: string | null;
  director_name: string | null;
  rows: PreviewVacationRow[];
}

/**
 * Vista previa de lo que se enviaria a firma hoy: la calendarizacion o, si ya
 * esta firmada, la siguiente adenda. Solo lee: no crea documento ni folio.
 */
export const previewDocument = async (semesterId: number, { days, branchId, directorId }: PreviewOptions, userId: string): Promise<DocumentPreview> => {
  const semester = await getSemester(semesterId);
  const branch = branchId === null ? null : (await pool.query<{ name: string }>('SELECT name FROM public.helpdesk_asset_units WHERE id = $1', [branchId])).rows[0];
  if (branch === undefined) return notFound('Unidad no encontrada.');
  const director = directorId === null ? null : (await pool.query<{ full_name: string }>('SELECT full_name FROM public.employees WHERE id = $1', [directorId])).rows[0];
  if (director === undefined) return notFound('Director General no encontrado.');
  const docs = (await listDocuments(semesterId)).filter((doc) => doc.status !== 'cancelled');
  const docType: DocType = docs.some((doc) => doc.doc_type === 'calendar' && doc.status === 'signed') ? 'addendum' : 'calendar';
  const changes = docType === 'addendum' ? await loadUndocumentedChanges(semesterId, branchId, pool) : [];
  const [authorized, requested] =
    docType === 'calendar' ? await Promise.all([loadVacationRows(semester, branchId, pool), loadRequestedRows(semester, branchId, pool)]) : [[], []];
  return {
    doc_type: docType,
    sequence: docType === 'calendar' ? 0 : nextAddendumSequence(docs),
    days,
    branch_name: branch?.name ?? null,
    director_name: director?.full_name ?? null,
    rows: mergePreviewRows(authorized, requested, days),
    snapshot: await buildSnapshot(semester, authorized, changes.map(({ id: _id, ...change }) => change), userId, pool),
  };
};

/** Genera el REH-REG-014 (calendarizacion) o una adenda y la envia a firma del Director General. */
export const createDocument = async (semesterId: number, docType: DocType, directorEmployeeId: number, userId: string): Promise<VacationDocumentView> => {
  const semester = await getSemester(semesterId);
  const id = await withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(7103, $1::int)', [semesterId]);
    await assertDirector(directorEmployeeId, client);
    const existing = await client.query<{ doc_type: DocType; status: DocStatus; sequence: number }>(
      `SELECT doc_type, status, sequence FROM attendance.vacation_documents WHERE semester_id = $1 AND status <> 'cancelled'`,
      [semesterId],
    );
    if (existing.rows.some((row) => row.status === 'in_signature')) conflict('Ya hay un documento de este semestre en firma: espera la firma o cancelalo.');
    const calendarSigned = existing.rows.some((row) => row.doc_type === 'calendar' && row.status === 'signed');
    if (docType === 'calendar') {
      if (calendarSigned) conflict('La calendarizacion de este semestre ya esta firmada: los cambios van en una adenda.');
      if (semester.window_status !== 'closed') conflict('Cierra la ventana de solicitud antes de generar la calendarizacion.');
      const pending = await client.query(
        "SELECT 1 FROM attendance.vacation_requests WHERE semester_id = $1 AND kind = 'request' AND status = 'submitted' LIMIT 1",
        [semesterId],
      );
      if (pending.rows.length) conflict('Hay solicitudes del semestre sin resolver: resuelvelas antes de generar la calendarizacion.');
    } else if (!calendarSigned) {
      conflict('La adenda se genera despues de firmada la calendarizacion del semestre.');
    }
    const changes = await loadUndocumentedChanges(semesterId, null, client);
    if (docType === 'addendum' && changes.length === 0) conflict('No hay cambios nuevos que documentar en una adenda.');
    const authorized = docType === 'calendar' ? await loadVacationRows(semester, null, client) : [];
    const documented = docType === 'addendum' ? changes.map(({ id: _id, ...change }) => change) : [];
    const snapshot = await buildSnapshot(semester, authorized, documented, userId, client);
    const sequence = docType === 'calendar' ? 0 : nextAddendumSequence(existing.rows);
    const base = `REH-REG-014-${semester.year}-${semester.half}`;
    const cancelledSame = await client.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM attendance.vacation_documents WHERE semester_id = $1 AND doc_type = $2 AND sequence = $3',
      [semesterId, docType, sequence],
    );
    const retry = Number(cancelledSame.rows[0]?.count ?? 0);
    const folio = `${base}${docType === 'addendum' ? `-A${String(sequence).padStart(2, '0')}` : ''}${retry ? `-R${retry}` : ''}`;
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO attendance.vacation_documents (semester_id, doc_type, sequence, folio, status, snapshot, director_employee_id, requested_by_user_id)
       VALUES ($1, $2, $3, $4, 'in_signature', $5, $6, $7) RETURNING id::text`,
      [semesterId, docType, sequence, folio, JSON.stringify(snapshot), directorEmployeeId, userId],
    );
    const docId = Number(rows[0]?.id);
    // Cada solicitud resuelta se documenta una vez: aqui o en la primera adenda posterior.
    await client.query(
      `UPDATE attendance.vacation_requests SET addendum_document_id = $2
        WHERE semester_id = $1 AND addendum_document_id IS NULL AND status IN ('approved', 'partially_approved', 'applied')`,
      [semesterId, docId],
    );
    return docId;
  });
  return getDocument(id);
};

export const cancelDocument = async (id: number, reason: string, userId: string): Promise<VacationDocumentView> => {
  const text = reason.trim();
  if (text.length < 5) invalid('Escribe el motivo de la cancelacion (minimo 5 caracteres).');
  await withTransaction(async (client) => {
    const { rowCount } = await client.query(
      `UPDATE attendance.vacation_documents SET status = 'cancelled', cancelled_at = NOW(), cancelled_by_user_id = $2, cancel_reason = $3
        WHERE id = $1 AND status = 'in_signature'`,
      [id, userId, text],
    );
    if (!rowCount) conflict('Solo se cancela un documento que aun espera firma.');
    await client.query('UPDATE attendance.vacation_requests SET addendum_document_id = NULL WHERE addendum_document_id = $1', [id]);
  });
  return getDocument(id);
};

// -----------------------------------------------------------------------------
// Buzon de firmas del Director General
// -----------------------------------------------------------------------------

export interface DirectorInboxDoc extends VacationDocumentView {
  title: string;
  semester_label: string;
}

const inboxTitle = (doc: VacationDocumentView): string =>
  doc.doc_type === 'calendar' ? 'Calendarización de vacaciones del personal' : `Adenda ${doc.sequence} a la calendarización de vacaciones`;

const withLabel = async (rows: DocRow[]): Promise<DirectorInboxDoc[]> => {
  const result: DirectorInboxDoc[] = [];
  for (const row of rows) {
    const view = toView(row);
    const semester = await getSemester(view.semester_id);
    result.push({ ...view, title: inboxTitle(view), semester_label: semester.label });
  }
  return result;
};

export const listDirectorInbox = async (employeeId: number): Promise<{ pending: DirectorInboxDoc[]; signed: DirectorInboxDoc[] }> => {
  const pending = await pool.query<DocRow>(`${SELECT_DOC} WHERE d.director_employee_id = $1 AND d.status = 'in_signature' ORDER BY d.requested_at`, [employeeId]);
  const signed = await pool.query<DocRow>(`${SELECT_DOC} WHERE d.director_employee_id = $1 AND d.status = 'signed' ORDER BY d.signed_at DESC LIMIT 30`, [employeeId]);
  return { pending: await withLabel(pending.rows), signed: await withLabel(signed.rows) };
};

/** Pendientes de firma de todos los directores (vista de firma a nombre de otro). */
export const listAllDirectorPending = async (): Promise<Array<{ employee_id: number; doc: DirectorInboxDoc }>> => {
  const { rows } = await pool.query<DocRow>(`${SELECT_DOC} WHERE d.status = 'in_signature' ORDER BY d.requested_at`);
  return (await withLabel(rows)).map((doc) => ({ employee_id: doc.director.id, doc }));
};

export const getDirectorDocument = async (id: number, employeeId: number) => {
  const doc = await getDocument(id);
  if (doc.director.id !== employeeId) {
    const error = Object.assign(new Error('RH_DOC_SIGNATURE_NOT_YOURS'), {
      code: 'RH_DOC_SIGNATURE_NOT_YOURS',
      publicMessage: 'Este REH-REG-014 no esta en tu buzon de firmas.',
    });
    throw error;
  }
  return doc;
};

export interface SignResult {
  doc: VacationDocumentView;
  notified: number;
}

/** Firma del Director General: con ella la calendarizacion (o la adenda) queda publicada. */
export const signDocument = async (id: number, employeeId: number, userId: string, png: Buffer, onBehalf: boolean): Promise<SignResult> => {
  await getDirectorDocument(id, employeeId);
  const path = writeSignaturePng(png, 'VAC-DG');
  const sha = createHash('sha256').update(png).digest('hex');
  const { rowCount } = await pool.query(
    `UPDATE attendance.vacation_documents
        SET status = 'signed', signed_at = NOW(), signed_by_user_id = $2, signed_on_behalf = $3, signature_path = $4, signature_sha256 = $5
      WHERE id = $1 AND status = 'in_signature' AND director_employee_id = $6`,
    [id, userId, onBehalf, path, sha, employeeId],
  );
  if (!rowCount) {
    const error = Object.assign(new Error('RH_DOC_SIGNATURE_ALREADY_SIGNED'), {
      code: 'RH_DOC_SIGNATURE_ALREADY_SIGNED',
      publicMessage: 'Este documento ya fue firmado o cancelado.',
    });
    throw error;
  }
  const doc = await getDocument(id);
  let notified = 0;
  if (doc.doc_type === 'calendar') {
    const people = doc.snapshot.vacations.filter((row) => row.ranges.length > 0);
    notified = await notifyMany(
      people.map((row) => ({
        employeeId: row.employee_id,
        semesterId: doc.semester_id,
        kind: 'calendar_published' as const,
        title: `Calendarización publicada: ${doc.snapshot.semester.label}`,
        body:
          `La Dirección General autorizó la calendarización de vacaciones. Tus fechas: ` +
          contiguousRanges(row.ranges.flatMap((range) => expand(range.start, range.end)))
            .map(([start, end]) => (start === end ? fmt(start) : `${fmt(start)} al ${fmt(end)}`))
            .join(', ') +
          '.',
      })),
    );
  }
  return { doc, notified };
};

const fmt = (date: string) => date.split('-').reverse().join('/');
const expand = (start: string, end: string): string[] => {
  const dates: string[] = [];
  const cursor = new Date(`${start}T00:00:00Z`);
  const last = new Date(`${end}T00:00:00Z`);
  while (cursor <= last) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
};
