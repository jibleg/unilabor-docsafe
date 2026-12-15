import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { PoolClient } from 'pg';
import pool from '../../config/db';
import { decodeSignaturePng, readSignaturePng, writeSignaturePng } from '../../utils/signature-image';
import { CLOSURE_SLOTS, SLOT_SPEC, type ClosureSlot } from './ana-reg-053.format';
import { conflict, forbidden, invalid, notFound } from './analytical-errors';
import { auditAnalytical, monthToDate } from './analytical-shared';
import { getMonthResults, type SheetItem } from './capture.service';
import { buildClosurePdf, type ClosurePdfSignature } from './closure-pdf';
import { modulePermissionsOf } from './module-access';
import { notifyClosureReopened, notifyClosureSigned } from './notify.service';

/**
 * Cierre mensual del ANA-REG-053 por sede, area y mes (etapa 5).
 * Elaboro -> Reviso -> Aprobo, cada quien en su sesion, tres personas distintas.
 * Con la primera firma el mes queda bloqueado para captura; con la ultima se
 * archiva el PDF. Reabrir invalida las firmas (no las borra) y la siguiente
 * elaboracion crea la version siguiente.
 */

export type ClosureStatus = 'SIGNING' | 'CLOSED' | 'REOPENED';

export interface ClosureSignatureView {
  slot: ClosureSlot;
  signer_name: string;
  signer_title: string;
  signed_at: string;
  user_id: string;
}

export interface ClosureView {
  id: number;
  version: number;
  status: ClosureStatus;
  closed_at: string | null;
  reopened_at: string | null;
  reopened_by_name: string | null;
  reopen_reason: string | null;
  has_pdf: boolean;
  signatures: ClosureSignatureView[];
}

export interface AreaClosure {
  area_id: number;
  area_name: string;
  analytes_total: number;
  /** Capturados completos o registrados sin datos (justificados). */
  analytes_complete: number;
  /** De los anteriores, los registrados sin datos. */
  analytes_no_data: number;
  followups: { open: number; submitted: number; closed: number };
  live: ClosureView | null;
  history: ClosureView[];
  /** Siguiente casilla a firmar (null si ya esta cerrado o aun no se puede). */
  next_slot: ClosureSlot | null;
  can_sign: boolean;
  can_reopen: boolean;
  /** Motivos por los que no se puede firmar la siguiente casilla. */
  blockers: string[];
  suggested_title: string;
}

const PDF_DIR = () => process.env.DIRECTORY_UPLOAD_ANALYTICAL_CLOSURES || 'uploads/analytical-closures';

const assertClosableMonth = (month: string) => {
  const current = new Date().toISOString().slice(0, 7);
  if (month >= current) invalid('Solo se cierran meses ya terminados.');
};

interface AreaStats {
  area_id: number;
  area_name: string;
  analytes_total: number;
  analytes_complete: number;
  analytes_no_data: number;
  open: number;
  submitted: number;
  closed: number;
}

/** Analitos activos del area en la sede (con o sin captura) y seguimientos del mes. */
const loadAreaStats = async (branchId: number, monthDate: string, areaId?: number): Promise<AreaStats[]> => {
  const { rows } = await pool.query<AreaStats>(
    `WITH ba AS (
       SELECT ba.id, a.area_id, a.level_count,
              EXISTS (SELECT 1 FROM analytical.no_data_months n
                       WHERE n.branch_analyte_id = ba.id AND n.period_month = $2::date AND n.voided_at IS NULL) AS no_data
         FROM analytical.branch_analytes ba JOIN analytical.analytes a ON a.id = ba.analyte_id
        WHERE ba.branch_id = $1 AND ba.is_active AND ($3::bigint IS NULL OR a.area_id = $3)
     )
     SELECT ar.id::int AS area_id, ar.name AS area_name,
            COUNT(DISTINCT ba.id)::int AS analytes_total,
            COUNT(DISTINCT ba.id) FILTER (WHERE (SELECT COUNT(*) FROM analytical.level_results r
                                                  WHERE r.branch_analyte_id = ba.id AND r.period_month = $2::date) >= ba.level_count
                                            OR ba.no_data)::int
              AS analytes_complete,
            COUNT(DISTINCT ba.id) FILTER (WHERE ba.no_data)::int AS analytes_no_data,
            (SELECT COUNT(*) FROM analytical.followups f JOIN ba b2 ON b2.id = f.branch_analyte_id
              WHERE b2.area_id = ar.id AND f.period_month = $2::date AND f.status = 'OPEN')::int AS open,
            (SELECT COUNT(*) FROM analytical.followups f JOIN ba b2 ON b2.id = f.branch_analyte_id
              WHERE b2.area_id = ar.id AND f.period_month = $2::date AND f.status = 'SUBMITTED')::int AS submitted,
            (SELECT COUNT(*) FROM analytical.followups f JOIN ba b2 ON b2.id = f.branch_analyte_id
              WHERE b2.area_id = ar.id AND f.period_month = $2::date AND f.status = 'CLOSED')::int AS closed
       FROM ba JOIN analytical.areas ar ON ar.id = ba.area_id
      GROUP BY ar.id, ar.name, ar.sort_order
      ORDER BY ar.sort_order, ar.name`,
    [branchId, monthDate, areaId ?? null],
  );
  return rows;
};

const loadClosures = async (branchId: number, monthDate: string, areaId?: number) => {
  const { rows } = await pool.query<ClosureView & { area_id: number }>(
    `SELECT c.id::int AS id, c.area_id::int AS area_id, c.version::int AS version, c.status, c.closed_at, c.reopened_at,
            u.full_name AS reopened_by_name, c.reopen_reason, (c.pdf_path IS NOT NULL) AS has_pdf,
            COALESCE((SELECT json_agg(json_build_object('slot', s.slot, 'signer_name', s.signer_name, 'signer_title', s.signer_title,
                                                        'signed_at', s.signed_at, 'user_id', s.user_id) ORDER BY s.signed_at)
                        FROM analytical.closure_signatures s WHERE s.closure_id = c.id), '[]') AS signatures
       FROM analytical.monthly_closures c LEFT JOIN public.users u ON u.id = c.reopened_by_user_id
      WHERE c.branch_id = $1 AND c.period_month = $2::date AND ($3::bigint IS NULL OR c.area_id = $3)
      ORDER BY c.version DESC`,
    [branchId, monthDate, areaId ?? null],
  );
  return rows;
};

const nextSlotOf = (live: ClosureView | null): ClosureSlot | null => {
  if (live?.status === 'CLOSED') return null;
  const signed = new Set(live?.signatures.map((s) => s.slot) ?? []);
  return CLOSURE_SLOTS.find((slot) => !signed.has(slot)) ?? null;
};

/** Requisitos de la siguiente firma (texto para la pantalla). */
const blockersFor = (slot: ClosureSlot | null, stats: AreaStats, live: ClosureView | null, userId: string): string[] => {
  if (!slot) return [];
  const blockers: string[] = [];
  if (slot === 'ELABORATED') {
    if (!stats.analytes_total) blockers.push('El área no tiene analitos activos en esta sede.');
    if (stats.analytes_complete < stats.analytes_total) {
      blockers.push(`Faltan capturas: ${stats.analytes_total - stats.analytes_complete} de ${stats.analytes_total} analitos sin completar.`);
    }
    if (stats.open) blockers.push(`Hay ${stats.open} seguimiento(s) pendiente(s) de llenar.`);
  }
  if (slot === 'APPROVED' && stats.open + stats.submitted > 0) {
    blockers.push(`Para aprobar, todos los seguimientos del mes deben estar cerrados (faltan ${stats.open + stats.submitted}).`);
  }
  if (live?.signatures.some((s) => s.user_id === userId)) blockers.push('Ya firmó este registro: cada casilla la firma una persona distinta.');
  return blockers;
};

const suggestedTitle = async (userId: string, slot: ClosureSlot | null) => {
  if (!slot) return '';
  const { rows } = await pool.query<{ signer_title: string }>(
    `SELECT signer_title FROM analytical.closure_signatures WHERE user_id = $1 AND slot = $2 ORDER BY signed_at DESC LIMIT 1`,
    [userId, slot],
  );
  return rows[0]?.signer_title ?? SLOT_SPEC[slot].default_title;
};

/** Estado del cierre de cada area de la sede en el mes. */
export const listClosures = async (userId: string, branchId: number, month: string): Promise<AreaClosure[]> => {
  const monthDate = monthToDate(month);
  const [stats, closures, access] = await Promise.all([
    loadAreaStats(branchId, monthDate),
    loadClosures(branchId, monthDate),
    modulePermissionsOf(userId),
  ]);
  const past = month < new Date().toISOString().slice(0, 7);
  return Promise.all(
    stats.map(async (area) => {
      const own = closures.filter((c) => c.area_id === area.area_id).map(({ area_id: _a, ...view }) => view);
      const live = own.find((c) => c.status !== 'REOPENED') ?? null;
      const slot = past ? nextSlotOf(live) : null;
      const blockers = past ? blockersFor(slot, area, live, userId) : ['El mes aún no termina.'];
      return {
        area_id: area.area_id,
        area_name: area.area_name,
        analytes_total: area.analytes_total,
        analytes_complete: area.analytes_complete,
        analytes_no_data: area.analytes_no_data,
        followups: { open: area.open, submitted: area.submitted, closed: area.closed },
        live,
        history: own.filter((c) => c.status === 'REOPENED'),
        next_slot: slot,
        can_sign: Boolean(slot && access.has(SLOT_SPEC[slot].permission) && !blockers.length),
        can_reopen: Boolean(live && access.has(SLOT_SPEC.APPROVED.permission)),
        blockers,
        suggested_title: await suggestedTitle(userId, slot),
      };
    }),
  );
};

export interface SignInput {
  branch_id: number;
  area_id: number;
  month: string;
  slot: ClosureSlot;
  signer_title: string;
  signature: string;
}

const lockLive = async (client: PoolClient, branchId: number, areaId: number, monthDate: string) => {
  const { rows } = await client.query<{ id: number; version: number; status: ClosureStatus }>(
    `SELECT id::int AS id, version::int AS version, status FROM analytical.monthly_closures
      WHERE branch_id = $1 AND area_id = $2 AND period_month = $3::date AND status <> 'REOPENED' FOR UPDATE`,
    [branchId, areaId, monthDate],
  );
  return rows[0] ?? null;
};

/** Datos del PDF: resultados del area en el mes y firmas vigentes con su imagen. */
const pdfInput = async (closureId: number | null, branchId: number, areaId: number, month: string, client?: PoolClient) => {
  const db = client ?? pool;
  const { rows: names } = await db.query<{ branch_name: string; area_name: string }>(
    `SELECT (SELECT name FROM public.helpdesk_asset_units WHERE id = $1) AS branch_name,
            (SELECT name FROM analytical.areas WHERE id = $2) AS area_name`,
    [branchId, areaId],
  );
  const { branch_name, area_name } = names[0]!;
  if (!branch_name || !area_name) notFound('Sede o área no encontrada.');
  const items: SheetItem[] = (await getMonthResults(branchId, month)).filter((item) => item.area_name === area_name);
  let signatures: ClosurePdfSignature[] = [];
  let version: number | null = null;
  if (closureId) {
    const { rows } = await db.query<ClosurePdfSignature & { signature_path: string; version: number }>(
      `SELECT s.slot, s.signer_name, s.signer_title, s.signed_at::text AS signed_at, s.signature_path, c.version::int AS version
         FROM analytical.closure_signatures s JOIN analytical.monthly_closures c ON c.id = s.closure_id
        WHERE s.closure_id = $1 AND s.invalidated_at IS NULL`,
      [closureId],
    );
    signatures = rows.map(({ signature_path, version: _v, ...s }) => ({ ...s, png: readSignaturePng(signature_path) }));
    version = rows[0]?.version ?? null;
  }
  return { branch_name, area_name, month, version, items, signatures };
};

export const signClosure = async (userId: string, input: SignInput, meta: { ip: string | null; userAgent: string | null }) => {
  assertClosableMonth(input.month);
  const monthDate = monthToDate(input.month);
  const access = await modulePermissionsOf(userId);
  if (!access.has(SLOT_SPEC[input.slot].permission)) {
    forbidden(`Para firmar «${SLOT_SPEC[input.slot].label}» se requiere un rol del módulo con ese permiso.`);
  }
  const png = decodeSignaturePng(input.signature) ?? invalid('Dibuje su firma.');
  const { rows: users } = await pool.query<{ full_name: string }>('SELECT full_name FROM public.users WHERE id = $1', [userId]);

  const client = await pool.connect();
  let closureId = 0;
  let version = 0;
  try {
    await client.query('BEGIN');
    let live = await lockLive(client, input.branch_id, input.area_id, monthDate);
    const [stats] = await loadAreaStats(input.branch_id, monthDate, input.area_id);
    if (!stats) invalid('El área no tiene analitos activos en esta sede.');
    const { rows: sigRows } = live
      ? await client.query<ClosureSignatureView>(
          `SELECT slot, signer_name, signer_title, signed_at, user_id FROM analytical.closure_signatures WHERE closure_id = $1`,
          [live.id],
        )
      : { rows: [] as ClosureSignatureView[] };
    const view = live ? ({ status: live.status, signatures: sigRows } as ClosureView) : null;
    const expected = nextSlotOf(view);
    if (!expected) conflict('Este registro ya está cerrado.');
    if (expected !== input.slot) conflict(`Primero debe firmar «${SLOT_SPEC[expected!].label}».`);
    const blockers = blockersFor(input.slot, stats!, view, userId);
    if (blockers.length) invalid(blockers.join(' '));

    if (!live) {
      const { rows } = await client.query<{ id: number; version: number }>(
        `INSERT INTO analytical.monthly_closures (branch_id, area_id, period_month, version)
         VALUES ($1, $2, $3::date, COALESCE((SELECT MAX(version) FROM analytical.monthly_closures
                                              WHERE branch_id = $1 AND area_id = $2 AND period_month = $3::date), 0) + 1)
         RETURNING id::int AS id, version::int AS version`,
        [input.branch_id, input.area_id, monthDate],
      );
      live = { ...rows[0]!, status: 'SIGNING' };
    }
    closureId = live.id;
    version = live.version;
    const signaturePath = writeSignaturePng(png, 'ANALYTICAL-CLOSURE');
    await client.query(
      `INSERT INTO analytical.closure_signatures
         (closure_id, slot, user_id, signer_name, signer_title, signature_path, signature_sha256, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        closureId,
        input.slot,
        userId,
        users[0]?.full_name ?? 'Usuario',
        input.signer_title,
        signaturePath,
        crypto.createHash('sha256').update(png).digest('hex'),
        meta.ip,
        meta.userAgent,
      ],
    );

    if (input.slot === 'APPROVED') {
      const pdf = await buildClosurePdf({
        ...(await pdfInput(closureId, input.branch_id, input.area_id, input.month, client)),
        draft: false,
        generatedAt: new Date(),
      });
      fs.mkdirSync(PDF_DIR(), { recursive: true });
      const pdfPath = path.join(PDF_DIR(), `ANA-REG-053-${input.branch_id}-${input.area_id}-${input.month}-v${version}-${Date.now()}.pdf`);
      fs.writeFileSync(pdfPath, pdf);
      await client.query(
        `UPDATE analytical.monthly_closures SET status = 'CLOSED', closed_at = NOW(), pdf_path = $2, pdf_sha256 = $3 WHERE id = $1`,
        [closureId, pdfPath, crypto.createHash('sha256').update(pdf).digest('hex')],
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
  await auditAnalytical(userId, 'analytical_closure_signed', 'analytical_monthly_closure', closureId, {
    slot: input.slot,
    branch_id: input.branch_id,
    area_id: input.area_id,
    month: input.month,
    version,
    ip: meta.ip,
  });
  void notifyClosureSigned(closureId, input.slot, userId);
  return listClosures(userId, input.branch_id, input.month);
};

export const reopenClosure = async (userId: string, closureId: number, reason: string) => {
  const access = await modulePermissionsOf(userId);
  if (!access.has(SLOT_SPEC.APPROVED.permission)) forbidden('Para reabrir el registro se requiere un rol del módulo con el permiso de «Aprobó».');
  const { rows } = await pool.query<{ branch_id: number; month: string; status: ClosureStatus }>(
    `UPDATE analytical.monthly_closures
        SET status = 'REOPENED', reopened_at = NOW(), reopened_by_user_id = $2, reopen_reason = $3
      WHERE id = $1 AND status <> 'REOPENED'
      RETURNING branch_id::int AS branch_id, to_char(period_month, 'YYYY-MM') AS month, status`,
    [closureId, userId, reason],
  );
  const closure = rows[0] ?? conflict('El registro no existe o ya fue reabierto.');
  await pool.query('UPDATE analytical.closure_signatures SET invalidated_at = NOW() WHERE closure_id = $1 AND invalidated_at IS NULL', [
    closureId,
  ]);
  await auditAnalytical(userId, 'analytical_closure_reopened', 'analytical_monthly_closure', closureId, { reason });
  void notifyClosureReopened(closureId, reason, userId);
  return listClosures(userId, closure!.branch_id, closure!.month);
};

/** PDF archivado de un cierre (tambien de versiones reabiertas: son evidencia). */
export const getClosurePdf = async (closureId: number) => {
  const { rows } = await pool.query<{ pdf_path: string | null; file_name: string }>(
    `SELECT c.pdf_path, 'ANA-REG-053 ' || u.name || ' ' || a.name || ' ' || to_char(c.period_month, 'YYYY-MM') || ' v' || c.version || '.pdf' AS file_name
       FROM analytical.monthly_closures c
       JOIN public.helpdesk_asset_units u ON u.id = c.branch_id JOIN analytical.areas a ON a.id = c.area_id
      WHERE c.id = $1`,
    [closureId],
  );
  const row = rows[0] ?? notFound('Registro no encontrado.');
  if (!row.pdf_path) notFound('El registro aún no tiene PDF: se genera con la firma de aprobación.');
  const absolute = path.isAbsolute(row.pdf_path!) ? row.pdf_path! : path.resolve(process.cwd(), row.pdf_path!);
  if (!fs.existsSync(absolute)) notFound('El PDF no se encuentra en el servidor.');
  return { absolute, fileName: row.file_name };
};

/** Vista previa (sin validez) con las firmas que ya tenga. */
export const previewClosurePdf = async (branchId: number, areaId: number, month: string): Promise<Buffer> => {
  const { rows } = await pool.query<{ id: number }>(
    `SELECT id::int AS id FROM analytical.monthly_closures
      WHERE branch_id = $1 AND area_id = $2 AND period_month = $3::date AND status <> 'REOPENED'`,
    [branchId, areaId, monthToDate(month)],
  );
  return buildClosurePdf({ ...(await pdfInput(rows[0]?.id ?? null, branchId, areaId, month)), draft: true, generatedAt: new Date() });
};
