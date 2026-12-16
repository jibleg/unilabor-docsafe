import pool from '../config/db';
import { DB_SESSION_TIMEZONE } from '../config/db-timezone';
import { toIsoDateTime } from '../utils/date-serialization';
import { READING_SELECT, mapReading, type ReadingRecord, type ReadingStatus } from './quality-reading.service';

// Tablero de la Sala de Lectura: resume TODAS las lecturas, de lo general
// (totales, áreas, semanas) a lo particular (cada colaborador y cada documento).
// Solo lee; las acciones siguen en quality-reading(-extend).service.

export type ReadingBoardOrigin = 'all' | 'quality' | 'induction';

/** Horas antes del vencimiento en que una lectura activa cuenta como «vence pronto». */
export const DUE_SOON_HOURS = 48;
const BOARD_WEEKS = 12;

export interface ReadingStatusCounts {
  total: number;
  signed: number;
  read: number;
  in_progress: number;
  pending: number;
  expired: number;
  /** Activas (sin firmar ni vencer) cuyo plazo termina dentro de DUE_SOON_HOURS. */
  due_soon: number;
  /** Vencidas que Calidad puede ampliar (sin las de Inducción). */
  extendable_expired: number;
}

export interface BoardCollaborator {
  user_id: string;
  full_name: string;
  email: string;
  area: string | null;
  position: string | null;
  counts: ReadingStatusCounts;
  next_deadline_at: string | null;
  last_signed_at: string | null;
}

export interface BoardDocument {
  publication_id: number;
  document_id: string;
  title: string;
  status: 'open' | 'closed';
  pages_total: number;
  min_seconds_per_page: number;
  published_at: string | null;
  published_by_name: string | null;
  closed_at: string | null;
  counts: ReadingStatusCounts;
}

export interface ReadingBoard {
  generated_at: string;
  origin: ReadingBoardOrigin;
  due_soon_hours: number;
  collaborators: BoardCollaborator[];
  documents: BoardDocument[];
  signed_by_week: Array<{ week_start: string; total: number }>;
}

export interface CollaboratorReading extends ReadingRecord {
  publication_title: string;
  publication_status: 'open' | 'closed';
}

/**
 * Lecturas vigentes: una por (publicación, persona). Si una lectura venció y se
 * reasignó, cuenta la nueva (o la firmada), no las dos. Excluye canceladas y
 * colaboradores dados de baja, igual que el panel de la publicación. `$1` es el origen.
 */
const CURRENT_READINGS_CTE = `
  current_ids AS (
    SELECT DISTINCT ON (a.publication_id, a.user_id) a.id
      FROM public.quality_reading_acknowledgements a
     WHERE a.status <> 'cancelled'
     ORDER BY a.publication_id, a.user_id,
              CASE WHEN a.status = 'signed' THEN 0
                   WHEN a.status IN ('pending', 'in_progress', 'read') THEN 1
                   ELSE 2 END,
              a.id DESC
  ),
  tagged AS (
    SELECT a.id, a.publication_id, a.user_id, a.status, a.deadline_at, a.signed_at,
           EXISTS (
             SELECT 1 FROM public.rh_induction_reading_items ri WHERE ri.acknowledgement_id = a.id
           ) AS induction_linked
      FROM current_ids c
      INNER JOIN public.quality_reading_acknowledgements a ON a.id = c.id
      LEFT JOIN public.employees e ON e.id = a.employee_id
     WHERE COALESCE(e.is_active, TRUE)
  ),
  r AS (
    SELECT * FROM tagged
     WHERE $1::text = 'all' OR ($1::text = 'induction') = induction_linked
  )
`;

const COUNT_COLUMNS = `
  COUNT(r.id)::int AS total,
  COUNT(r.id) FILTER (WHERE r.status = 'signed')::int AS signed,
  COUNT(r.id) FILTER (WHERE r.status = 'read')::int AS read,
  COUNT(r.id) FILTER (WHERE r.status = 'in_progress')::int AS in_progress,
  COUNT(r.id) FILTER (WHERE r.status = 'pending')::int AS pending,
  COUNT(r.id) FILTER (WHERE r.status = 'expired')::int AS expired,
  COUNT(r.id) FILTER (WHERE r.status = 'expired' AND NOT r.induction_linked)::int AS extendable_expired,
  COUNT(r.id) FILTER (
    WHERE r.status IN ('pending', 'in_progress', 'read')
      AND r.deadline_at <= NOW() + make_interval(hours => ${DUE_SOON_HOURS})
  )::int AS due_soon
`;

const mapCounts = (row: any): ReadingStatusCounts => ({
  total: Number(row.total ?? 0),
  signed: Number(row.signed ?? 0),
  read: Number(row.read ?? 0),
  in_progress: Number(row.in_progress ?? 0),
  pending: Number(row.pending ?? 0),
  expired: Number(row.expired ?? 0),
  due_soon: Number(row.due_soon ?? 0),
  extendable_expired: Number(row.extendable_expired ?? 0),
});

const optionalStamp = (value: unknown): string | null => (value ? toIsoDateTime(value as Date) : null);

/**
 * Personas del tablero: quien tenga lecturas, más todo colaborador activo con
 * cuenta activa aunque aún no tenga ninguna (para detectar a quién falta asignar).
 * Área y puesto salen del expediente vigente.
 */
const COLLABORATORS_SQL = `
  WITH ${CURRENT_READINGS_CTE},
  people AS (
    SELECT u.id AS user_id,
           COALESCE(pe.full_name, u.full_name) AS full_name,
           u.email,
           pe.area,
           pe.position
      FROM public.users u
      LEFT JOIN LATERAL (
        SELECT e.full_name, e.area, e.position
          FROM public.employees e
         WHERE e.user_id = u.id AND e.is_active = TRUE
         ORDER BY e.id DESC
         LIMIT 1
      ) pe ON TRUE
     WHERE u.id IN (SELECT user_id FROM r)
        OR (u.is_active = TRUE AND pe.full_name IS NOT NULL)
  )
  SELECT p.user_id, p.full_name, p.email, p.area, p.position,
         ${COUNT_COLUMNS},
         MIN(r.deadline_at) FILTER (WHERE r.status IN ('pending', 'in_progress', 'read')) AS next_deadline_at,
         MAX(r.signed_at) AS last_signed_at
    FROM people p
    LEFT JOIN r ON r.user_id = p.user_id
   GROUP BY p.user_id, p.full_name, p.email, p.area, p.position
   ORDER BY p.full_name ASC;
`;

const DOCUMENTS_SQL = `
  WITH ${CURRENT_READINGS_CTE}
  SELECT p.id, p.document_id, p.title_snapshot, p.status, p.pages_total, p.min_seconds_per_page,
         p.published_at, p.closed_at, pu.full_name AS published_by_name,
         ${COUNT_COLUMNS}
    FROM public.quality_reading_publications p
    LEFT JOIN public.users pu ON pu.id = p.published_by_user_id
    LEFT JOIN r ON r.publication_id = p.id
   GROUP BY p.id, pu.full_name
   ORDER BY p.published_at DESC;
`;

// Semanas de lunes a domingo en hora de la Ciudad de México, con ceros.
const SIGNED_BY_WEEK_SQL = `
  WITH ${CURRENT_READINGS_CTE},
  weeks AS (
    SELECT generate_series(
             date_trunc('week', (NOW() AT TIME ZONE '${DB_SESSION_TIMEZONE}')) - make_interval(weeks => ${BOARD_WEEKS - 1}),
             date_trunc('week', (NOW() AT TIME ZONE '${DB_SESSION_TIMEZONE}')),
             interval '1 week'
           ) AS week_start
  )
  SELECT to_char(w.week_start, 'YYYY-MM-DD') AS week_start, COUNT(r.id)::int AS total
    FROM weeks w
    LEFT JOIN r ON r.status = 'signed'
               AND date_trunc('week', r.signed_at AT TIME ZONE '${DB_SESSION_TIMEZONE}') = w.week_start
   GROUP BY w.week_start
   ORDER BY w.week_start ASC;
`;

export const getReadingBoard = async (origin: ReadingBoardOrigin): Promise<ReadingBoard> => {
  const [collaborators, documents, weeks] = await Promise.all([
    pool.query(COLLABORATORS_SQL, [origin]),
    pool.query(DOCUMENTS_SQL, [origin]),
    pool.query(SIGNED_BY_WEEK_SQL, [origin]),
  ]);

  return {
    generated_at: new Date().toISOString(),
    origin,
    due_soon_hours: DUE_SOON_HOURS,
    collaborators: collaborators.rows.map((row) => ({
      user_id: String(row.user_id),
      full_name: String(row.full_name ?? ''),
      email: String(row.email ?? ''),
      area: row.area ? String(row.area) : null,
      position: row.position ? String(row.position) : null,
      counts: mapCounts(row),
      next_deadline_at: optionalStamp(row.next_deadline_at),
      last_signed_at: optionalStamp(row.last_signed_at),
    })),
    documents: documents.rows.map((row) => ({
      publication_id: Number(row.id),
      document_id: String(row.document_id),
      title: String(row.title_snapshot),
      status: String(row.status) === 'closed' ? 'closed' : 'open',
      pages_total: Number(row.pages_total),
      min_seconds_per_page: Number(row.min_seconds_per_page),
      published_at: optionalStamp(row.published_at),
      published_by_name: row.published_by_name ? String(row.published_by_name) : null,
      closed_at: optionalStamp(row.closed_at),
      counts: mapCounts(row),
    })),
    signed_by_week: weeks.rows.map((row) => ({ week_start: String(row.week_start), total: Number(row.total) })),
  };
};

const STATUS_ORDER: Record<ReadingStatus, number> = {
  expired: 0,
  read: 1,
  in_progress: 2,
  pending: 3,
  signed: 4,
  cancelled: 5,
};

/**
 * Lecturas vigentes de un colaborador en todos los documentos, con el título y
 * estado de cada publicación. Primero lo que requiere acción (vencidas, falta firmar…).
 */
export const listCollaboratorReadings = async (
  userId: string,
  origin: ReadingBoardOrigin,
): Promise<CollaboratorReading[]> => {
  const ids = await pool.query(`WITH ${CURRENT_READINGS_CTE} SELECT id FROM r WHERE user_id = $2;`, [origin, userId]);
  const readingIds = ids.rows.map((row) => Number(row.id));
  if (readingIds.length === 0) {
    return [];
  }

  const [readings, publications] = await Promise.all([
    pool.query(`${READING_SELECT} WHERE a.id = ANY($1::bigint[]);`, [readingIds]),
    pool.query(
      `SELECT p.id, p.title_snapshot, p.status
         FROM public.quality_reading_publications p
        WHERE p.id IN (SELECT publication_id FROM public.quality_reading_acknowledgements WHERE id = ANY($1::bigint[]));`,
      [readingIds],
    ),
  ]);

  const publicationById = new Map(publications.rows.map((row) => [Number(row.id), row]));
  return readings.rows
    .map((row): CollaboratorReading => {
      const reading = mapReading(row);
      const publication = publicationById.get(reading.publication_id);
      return {
        ...reading,
        publication_title: String(publication?.title_snapshot ?? ''),
        publication_status: String(publication?.status) === 'closed' ? 'closed' : 'open',
      };
    })
    .sort(
      (left, right) =>
        STATUS_ORDER[left.status] - STATUS_ORDER[right.status] ||
        (left.deadline_at ?? '').localeCompare(right.deadline_at ?? '') ||
        left.publication_title.localeCompare(right.publication_title, 'es'),
    );
};
