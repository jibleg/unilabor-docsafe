import { createHash } from 'crypto';
import pool from '../../config/db';
import { writeSignaturePng } from '../../utils/signature-image';
import { runAll, type Queryable } from '../../utils/transaction';
import { conflict, notFound } from './attendance-errors';

/**
 * Aviso de privacidad de Control de Asistencias. RH publica versiones que ya no
 * cambian y cada colaborador firma la vigente en Mis vacaciones. Desde la fecha
 * que fija RH (enforced_from), quien no la firmo no puede solicitar vacaciones;
 * sin fecha se pide la firma, pero no bloquea. Sin version vigente no hay nada
 * que firmar ni candado.
 */

export interface PrivacyNotice {
  id: number;
  version: number;
  title: string;
  body: string;
  /** Dia (AAAA-MM-DD) desde el que la falta de firma bloquea las solicitudes; null = no bloquea. */
  enforced_from: string | null;
  /** true si el bloqueo ya aplica hoy. */
  enforced: boolean;
}

export interface PrivacyNoticeVersion {
  id: number;
  version: number;
  title: string;
  published_at: string;
  published_by_name: string | null;
  withdrawn_at: string | null;
  signed_count: number;
}

export interface PrivacyNoticeEmployee {
  employee_id: number;
  full_name: string;
  branch_name: string | null;
  has_user: boolean;
  signed_at: string | null;
}

export interface PrivacyNoticeAdminView {
  current: PrivacyNotice | null;
  versions: PrivacyNoticeVersion[];
  /** Personal activo y su firma de la version vigente (vacio sin version vigente). */
  employees: PrivacyNoticeEmployee[];
}

const sha256 = (value: string | Buffer): string => createHash('sha256').update(value).digest('hex');

const NOTICE_COLUMNS = `n.id::int AS id, n.version, n.title, n.body, n.enforced_from::text AS enforced_from,
  COALESCE(n.enforced_from <= CURRENT_DATE, FALSE) AS enforced`;

const getCurrentNotice = async (db: Queryable): Promise<PrivacyNotice | null> => {
  const { rows } = await db.query<PrivacyNotice>(`SELECT ${NOTICE_COLUMNS} FROM attendance.privacy_notices n WHERE n.withdrawn_at IS NULL`);
  return rows[0] ?? null;
};

/** Aviso vigente que el colaborador aun no firma; null si ya firmo o si no hay aviso vigente. */
export const getPendingNotice = async (employeeId: number, db: Queryable = pool): Promise<PrivacyNotice | null> => {
  const { rows } = await db.query<PrivacyNotice>(
    `SELECT ${NOTICE_COLUMNS}
       FROM attendance.privacy_notices n
      WHERE n.withdrawn_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM attendance.privacy_notice_signatures s WHERE s.notice_id = n.id AND s.employee_id = $1)`,
    [employeeId],
  );
  return rows[0] ?? null;
};

/** Candado de Mis vacaciones: solo desde la fecha de bloqueo. */
export const assertNoticeSigned = async (employeeId: number, db: Queryable): Promise<void> => {
  if ((await getPendingNotice(employeeId, db))?.enforced) {
    conflict('Firma el aviso de privacidad en Mis vacaciones para poder solicitar.', { privacy_notice: 'pending' });
  }
};

/** Condicion SQL: el bloqueo ya aplica y la persona no ha firmado el aviso vigente. */
export const noticeBlocksSql = (employeeId: string): string => `EXISTS (
  SELECT 1 FROM attendance.privacy_notices n
   WHERE n.withdrawn_at IS NULL AND n.enforced_from <= CURRENT_DATE
     AND NOT EXISTS (SELECT 1 FROM attendance.privacy_notice_signatures s WHERE s.notice_id = n.id AND s.employee_id = ${employeeId}))`;

/** Rostro y huella: nunca si retiro su consentimiento; y con el aviso firmado desde la fecha de bloqueo que fija RH. */
export const assertBiometricsAllowed = async (employeeId: number, db: Queryable = pool): Promise<void> => {
  const { rows } = await db.query<{ withdrawn: boolean }>(
    'SELECT (biometrics_withdrawn_at IS NOT NULL) AS withdrawn FROM attendance.employee_profiles WHERE employee_id = $1',
    [employeeId],
  );
  if (rows[0]?.withdrawn) conflict('El colaborador retiró su consentimiento: no se pueden registrar ni enviar sus biométricos.', { consent: 'withdrawn' });
  if ((await getPendingNotice(employeeId, db))?.enforced) {
    conflict('El colaborador aún no firma el aviso de privacidad: no se pueden registrar ni enviar sus biométricos.', { privacy_notice: 'pending' });
  }
};

export interface SignNoticeInput {
  noticeId: number;
  employeeId: number;
  userId: string;
  signaturePng: Buffer;
  ip: string | null;
}

/** Firma la version que el colaborador leyo. Repetir el envio no duplica ni cambia la firma. */
export const signNotice = async (input: SignNoticeInput, db: Queryable = pool): Promise<{ version: number; created: boolean }> => {
  const current = await getCurrentNotice(db);
  if (!current || current.id !== input.noticeId) return conflict('El aviso cambió. Actualiza la página y lee la versión vigente.');
  const pending = await getPendingNotice(input.employeeId, db);
  if (!pending) return { version: current.version, created: false };
  const { rowCount } = await db.query(
    `INSERT INTO attendance.privacy_notice_signatures
       (notice_id, employee_id, user_id, content_sha256, signature_path, signature_sha256, ip_address)
     SELECT n.id, $2, $3, n.content_sha256, $4, $5, $6 FROM attendance.privacy_notices n WHERE n.id = $1
     ON CONFLICT (notice_id, employee_id) DO NOTHING`,
    [input.noticeId, input.employeeId, input.userId, writeSignaturePng(input.signaturePng, 'PRIV'), sha256(input.signaturePng), input.ip],
  );
  return { version: current.version, created: Boolean(rowCount) };
};

const withdrawCurrent = (db: Queryable, userId: string) =>
  db.query(
    'UPDATE attendance.privacy_notices SET withdrawn_at = NOW(), withdrawn_by_user_id = $1 WHERE withdrawn_at IS NULL RETURNING id::int AS id, version',
    [userId],
  );

/** Publica una version nueva y retira la anterior: todos vuelven a firmar. Correr dentro de una transaccion. */
export const publishNotice = async (input: { title: string; body: string; enforcedFrom: string | null; userId: string }, db: Queryable): Promise<PrivacyNotice> => {
  await db.query('SELECT pg_advisory_xact_lock(7103, 1)');
  const current = await getCurrentNotice(db);
  if (current && current.title === input.title && current.body === input.body) conflict('El texto es igual al de la versión vigente.');
  await withdrawCurrent(db, input.userId);
  const { rows } = await db.query<PrivacyNotice>(
    `INSERT INTO attendance.privacy_notices AS n (version, title, body, content_sha256, published_by_user_id, enforced_from)
     SELECT COALESCE(MAX(p.version), 0) + 1, $1, $2, $3, $4, $5::date FROM attendance.privacy_notices p
     RETURNING ${NOTICE_COLUMNS}`,
    [input.title, input.body, sha256(`${input.title}\n${input.body}`), input.userId, input.enforcedFrom],
  );
  return rows[0]!;
};

/** Cambia desde cuando bloquea el aviso vigente (null = no bloquea). */
export const setNoticeEnforcement = async (enforcedFrom: string | null, db: Queryable = pool): Promise<{ id: number; version: number }> => {
  const { rows } = await db.query<{ id: number; version: number }>(
    'UPDATE attendance.privacy_notices SET enforced_from = $1::date WHERE withdrawn_at IS NULL RETURNING id::int AS id, version',
    [enforcedFrom],
  );
  return rows[0] ?? notFound('No hay un aviso vigente.');
};

/** Retira el aviso vigente: se quita el candado. Las firmas se conservan. */
export const withdrawNotice = async (userId: string, db: Queryable = pool): Promise<{ id: number; version: number }> => {
  const { rows } = await withdrawCurrent(db, userId);
  return (rows[0] as { id: number; version: number } | undefined) ?? notFound('No hay un aviso vigente.');
};

export const getNoticeAdminView = async (db: Queryable = pool): Promise<PrivacyNoticeAdminView> => {
  const [current, versions, employees] = (await runAll<unknown>(db, [
    () => getCurrentNotice(db),
    async () =>
      (
        await db.query(
          `SELECT n.id::int AS id, n.version, n.title, n.published_at, u.full_name AS published_by_name, n.withdrawn_at,
                  (SELECT COUNT(*)::int FROM attendance.privacy_notice_signatures s WHERE s.notice_id = n.id) AS signed_count
             FROM attendance.privacy_notices n
             LEFT JOIN public.users u ON u.id = n.published_by_user_id
            ORDER BY n.version DESC`,
        )
      ).rows,
    async () =>
      (
        await db.query(
          `SELECT e.id::int AS employee_id, e.full_name, b.name AS branch_name, (e.user_id IS NOT NULL) AS has_user, s.signed_at
             FROM public.employees e
             JOIN attendance.privacy_notices n ON n.withdrawn_at IS NULL
             LEFT JOIN attendance.privacy_notice_signatures s ON s.notice_id = n.id AND s.employee_id = e.id
             LEFT JOIN public.helpdesk_asset_units b ON b.id = e.branch_id
            WHERE e.is_active = TRUE
            ORDER BY (s.signed_at IS NOT NULL), e.full_name`,
        )
      ).rows,
  ])) as [PrivacyNotice | null, PrivacyNoticeVersion[], PrivacyNoticeEmployee[]];
  return { current, versions, employees };
};
