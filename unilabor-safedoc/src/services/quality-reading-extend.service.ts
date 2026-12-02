import type { PoolClient } from 'pg';
import { toIsoDateTime } from '../utils/date-serialization';
import { withTransaction } from '../utils/transaction';
import {
  describeSkip,
  planExtension,
  skipOf,
  type ExtendCandidate,
  type ExtendSkip,
  type ExtendSkipCode,
} from './quality-reading-extend.rules';

// Sala de Lectura: "Ampliar plazo" de lecturas que aun no se firman, a un
// lector o a muchos a la vez.
//
// Calidad da N horas a partir de ahora, haya vencido o no el plazo. A
// diferencia de reasignar, se conserva la MISMA lectura: paginas vistas,
// tiempo acumulado y fecha de inicio no se pierden. Si estaba vencida vuelve a
// read / in_progress / pending segun su avance, y se limpia reminder_sent_at
// para que el recordatorio de <=24 h vuelva a enviarse.
//
// Las reglas de elegibilidad viven en quality-reading-extend.rules.ts y son
// las mismas para la ampliacion individual y la masiva. Solo en publicaciones
// abiertas: una cerrada pertenece a una version que ya se reemplazo.

export interface ExtendReadingDeadlineInput {
  publicationId: number;
  readingId: number;
  hours: number;
}

export interface ExtendReadingDeadlineResult {
  reading_id: number;
  publication_id: number;
  user_id: string;
  previous_status: string;
  status: string;
  previous_deadline_at: string | null;
  new_deadline_at: string;
}

export type BulkExtendScope = 'expired' | 'unsigned' | 'selected';

export interface BulkExtendInput {
  publicationId: number;
  scope: BulkExtendScope;
  readingIds?: number[];
  hours: number;
}

export interface BulkExtendedReading {
  reading_id: number;
  user_id: string;
  user_name: string;
  previous_status: string;
  status: string;
  previous_deadline_at: string | null;
  new_deadline_at: string;
}

export interface BulkExtendResult {
  new_deadline_at: string;
  extended: BulkExtendedReading[];
  skipped: ExtendSkip[];
}

type CandidateSelector =
  | { kind: 'one'; readingId: number }
  | { kind: 'selected'; readingIds: number[] }
  | { kind: 'expired' }
  | { kind: 'unsigned' };

const fail = (code: string, message: string): never => {
  const error = new Error(code);
  (error as any).code = code;
  (error as any).publicMessage = message;
  throw error;
};

// Codigo de error de la ampliacion individual para cada motivo de omision.
const SKIP_ERROR_CODE: Record<ExtendSkipCode, string> = {
  NOT_FOUND: 'QUALITY_READING_NOT_FOUND',
  SIGNED: 'QUALITY_READING_ALREADY_SIGNED',
  CANCELLED: 'QUALITY_READING_NOT_EXTENDABLE',
  INDUCTION_LINKED: 'QUALITY_READING_INDUCTION_LINKED',
  HAS_ACTIVE: 'QUALITY_READING_HAS_ACTIVE',
  DUPLICATE_USER: 'QUALITY_READING_HAS_ACTIVE',
  NOT_LATER: 'QUALITY_READING_EXTEND_SHORTER',
  CLOSED: 'QUALITY_READING_CLOSED',
};

/**
 * Bloquea la publicacion (serializa ampliaciones y asignaciones simultaneas) y
 * calcula el nuevo limite con el reloj de la BD.
 */
const lockOpenPublication = async (client: PoolClient, publicationId: number, hours: number): Promise<Date> => {
  const result = await client.query(
    `SELECT status, NOW() + make_interval(hours => $2::int) AS new_deadline_at
       FROM public.quality_reading_publications
      WHERE id = $1
      FOR UPDATE;`,
    [publicationId, hours],
  );
  if (result.rows.length === 0) {
    return fail('QUALITY_READING_NOT_FOUND', 'La publicación no existe.');
  }
  if (String(result.rows[0].status) !== 'open') {
    return fail(
      'QUALITY_READING_CLOSED',
      'La publicación está cerrada (el documento se reemplazó o se dio por concluida): no se puede ampliar el plazo.',
    );
  }
  return new Date(result.rows[0].new_deadline_at);
};

const selectorFilter = (selector: CandidateSelector): { sql: string; values: unknown[] } => {
  switch (selector.kind) {
    case 'one':
      return { sql: 'a.id = $2', values: [selector.readingId] };
    case 'selected':
      return { sql: 'a.id = ANY($2::bigint[])', values: [selector.readingIds] };
    // Como el panel: los colaboradores dados de baja no se listan ni se amplian.
    case 'expired':
      return { sql: `a.status = 'expired' AND COALESCE(e.is_active, TRUE)`, values: [] };
    case 'unsigned':
      return {
        sql: `a.status IN ('pending', 'in_progress', 'read', 'expired') AND COALESCE(e.is_active, TRUE)`,
        values: [],
      };
    default:
      return fail('QUALITY_READING_NOT_FOUND', 'Seleccion invalida.');
  }
};

/**
 * Lecturas candidatas, bloqueadas: si el colaborador firma en este instante,
 * se evalua con el estado ya comprometido y no se "amplia" una firmada.
 */
const loadCandidates = async (
  client: PoolClient,
  anchor: { column: 'publication_id' | 'user_id'; value: number | string },
  selector: CandidateSelector,
  filter: { sql: string; values: unknown[] } = selectorFilter(selector),
): Promise<ExtendCandidate[]> => {
  const result = await client.query(
    `SELECT a.id, a.publication_id, a.user_id, u.full_name AS user_name, a.status, a.deadline_at,
            EXISTS (
              SELECT 1 FROM public.rh_induction_reading_items ri
               WHERE ri.acknowledgement_id = a.id
            ) AS induction_linked,
            other.id AS other_active_id,
            other.deadline_at AS other_active_deadline_at
       FROM public.quality_reading_acknowledgements a
       INNER JOIN public.users u ON u.id = a.user_id
       LEFT JOIN public.employees e ON e.id = a.employee_id
       LEFT JOIN LATERAL (
         SELECT o.id, o.deadline_at
           FROM public.quality_reading_acknowledgements o
          WHERE o.publication_id = a.publication_id
            AND o.user_id = a.user_id
            AND o.id <> a.id
            AND o.status IN ('pending', 'in_progress', 'read')
          ORDER BY o.id DESC
          LIMIT 1
       ) other ON TRUE
      WHERE a.${anchor.column} = $1 AND ${filter.sql}
      ORDER BY a.id
      FOR UPDATE OF a;`,
    [anchor.value, ...filter.values],
  );

  return result.rows.map((row) => ({
    reading_id: Number(row.id),
    publication_id: Number(row.publication_id),
    user_id: String(row.user_id),
    user_name: String(row.user_name ?? ''),
    status: String(row.status),
    deadline_at: row.deadline_at ? new Date(row.deadline_at) : null,
    induction_linked: Boolean(row.induction_linked),
    has_other_active: row.other_active_id !== null,
    other_active_deadline_at: row.other_active_deadline_at ? new Date(row.other_active_deadline_at) : null,
  }));
};

/** Aplica el nuevo limite a las lecturas elegibles; devuelve estado y limite por id. */
const applyExtension = async (
  client: PoolClient,
  readingIds: number[],
  newDeadline: Date,
): Promise<Map<number, { status: string; deadline_at: unknown }>> => {
  const updated = new Map<number, { status: string; deadline_at: unknown }>();
  if (readingIds.length === 0) {
    return updated;
  }
  const result = await client.query(
    `UPDATE public.quality_reading_acknowledgements
        SET deadline_at = $2::timestamptz,
            status = CASE
                       WHEN status = 'expired' AND read_completed_at IS NOT NULL THEN 'read'
                       WHEN status = 'expired' AND started_at IS NOT NULL THEN 'in_progress'
                       WHEN status = 'expired' THEN 'pending'
                       ELSE status
                     END,
            reminder_sent_at = NULL,
            updated_at = NOW()
      WHERE id = ANY($1::bigint[])
      RETURNING id, status, deadline_at;`,
    [readingIds, newDeadline.toISOString()],
  );
  for (const row of result.rows) {
    updated.set(Number(row.id), { status: String(row.status), deadline_at: row.deadline_at });
  }
  return updated;
};

const runExtension = async (
  client: PoolClient,
  publicationId: number,
  selector: CandidateSelector,
  hours: number,
): Promise<BulkExtendResult> => {
  const newDeadline = await lockOpenPublication(client, publicationId, hours);
  const candidates = await loadCandidates(client, { column: 'publication_id', value: publicationId }, selector);
  const plan = planExtension(candidates, newDeadline, selector.kind === 'selected' ? selector.readingIds : undefined);
  const updated = await applyExtension(
    client,
    plan.eligible.map((candidate) => candidate.reading_id),
    newDeadline,
  );

  return {
    new_deadline_at: toIsoDateTime(newDeadline),
    extended: plan.eligible.map((candidate) => {
      const row = updated.get(candidate.reading_id);
      return {
        reading_id: candidate.reading_id,
        user_id: candidate.user_id,
        user_name: candidate.user_name,
        previous_status: candidate.status,
        status: row ? row.status : candidate.status,
        previous_deadline_at: candidate.deadline_at ? toIsoDateTime(candidate.deadline_at) : null,
        new_deadline_at: toIsoDateTime(row ? row.deadline_at : newDeadline),
      };
    }),
    skipped: plan.skipped,
  };
};

/** Amplia el plazo de UNA lectura; si no se puede, responde el motivo como error. */
export const extendReadingDeadline = async (
  input: ExtendReadingDeadlineInput,
): Promise<ExtendReadingDeadlineResult> =>
  withTransaction(async (client) => {
    const result = await runExtension(
      client,
      input.publicationId,
      { kind: 'one', readingId: input.readingId },
      input.hours,
    );

    const extended = result.extended[0];
    if (!extended) {
      const skip = result.skipped[0];
      const code: ExtendSkipCode = skip?.reason_code ?? 'NOT_FOUND';
      const message = code === 'NOT_LATER' ? `${skip!.reason} Indica más horas.` : skip?.reason ?? describeSkip(code);
      return fail(SKIP_ERROR_CODE[code], message);
    }

    return {
      reading_id: extended.reading_id,
      publication_id: input.publicationId,
      user_id: extended.user_id,
      previous_status: extended.previous_status,
      status: extended.status,
      previous_deadline_at: extended.previous_deadline_at,
      new_deadline_at: extended.new_deadline_at,
    };
  });

/**
 * Amplia el plazo de varias lecturas de una publicacion en una sola
 * transaccion: todas las vencidas, todas las sin firmar o una seleccion. Las
 * no elegibles no hacen fallar el lote: se omiten con su motivo.
 */
export const extendReadingDeadlinesBulk = async (input: BulkExtendInput): Promise<BulkExtendResult> =>
  withTransaction(async (client) => {
    const selector: CandidateSelector =
      input.scope === 'selected'
        ? { kind: 'selected', readingIds: [...new Set(input.readingIds ?? [])] }
        : { kind: input.scope };
    return runExtension(client, input.publicationId, selector, input.hours);
  });

// ---------------------------------------------------------------------------
// Por colaborador: sus lecturas en TODAS las publicaciones (panel del
// colaborador del tablero). Mismas reglas, aplicadas por publicacion.
// ---------------------------------------------------------------------------

export interface CollaboratorExtendInput {
  userId: string;
  scope: BulkExtendScope;
  readingIds?: number[];
  hours: number;
}

export interface CollaboratorExtendedReading extends BulkExtendedReading {
  publication_id: number;
  publication_title: string;
}

export interface CollaboratorExtendSkip extends ExtendSkip {
  publication_title: string;
}

export interface CollaboratorExtendResult {
  new_deadline_at: string;
  extended: CollaboratorExtendedReading[];
  skipped: CollaboratorExtendSkip[];
}

/**
 * En «vencidas» y «sin firmar» solo entra lo que Calidad gestiona y sigue
 * vigente: publicaciones abiertas, sin Induccion y la lectura mas reciente
 * del colaborador en cada publicacion (una vencida reasignada no cuenta).
 * Asi el lote coincide con lo que el panel ofrece; en una seleccion explicita
 * cualquier excepcion se reporta con su motivo.
 */
const MANAGEABLE_CURRENT = `
  AND NOT EXISTS (SELECT 1 FROM public.rh_induction_reading_items ri WHERE ri.acknowledgement_id = a.id)
  AND NOT EXISTS (
    SELECT 1 FROM public.quality_reading_acknowledgements n
     WHERE n.publication_id = a.publication_id AND n.user_id = a.user_id
       AND n.id > a.id AND n.status <> 'cancelled'
  )
  AND EXISTS (SELECT 1 FROM public.quality_reading_publications p WHERE p.id = a.publication_id AND p.status = 'open')
`;

const collaboratorSelectorFilter = (selector: CandidateSelector): { sql: string; values: unknown[] } => {
  const base = selectorFilter(selector);
  return selector.kind === 'expired' || selector.kind === 'unsigned'
    ? { sql: `${base.sql} ${MANAGEABLE_CURRENT}`, values: base.values }
    : base;
};

/** Amplia en una transaccion las lecturas de un colaborador: vencidas, sin firmar o una seleccion. */
export const extendCollaboratorReadings = async (input: CollaboratorExtendInput): Promise<CollaboratorExtendResult> =>
  withTransaction(async (client) => {
    const selector: CandidateSelector =
      input.scope === 'selected'
        ? { kind: 'selected', readingIds: [...new Set(input.readingIds ?? [])] }
        : { kind: input.scope };
    const filter = collaboratorSelectorFilter(selector);

    // 1) Publicaciones involucradas, bloqueadas en orden (como la masiva por publicacion).
    const involved = await client.query(
      `SELECT DISTINCT a.publication_id
         FROM public.quality_reading_acknowledgements a
         LEFT JOIN public.employees e ON e.id = a.employee_id
        WHERE a.user_id = $1 AND ${filter.sql};`,
      [input.userId, ...filter.values],
    );
    const publicationIds = involved.rows.map((row) => Number(row.publication_id));
    const locked = await client.query(
      `SELECT id, status, title_snapshot
         FROM public.quality_reading_publications
        WHERE id = ANY($1::bigint[])
        ORDER BY id
        FOR UPDATE;`,
      [publicationIds],
    );
    const clock = await client.query(`SELECT NOW() + make_interval(hours => $1::int) AS new_deadline_at;`, [input.hours]);
    const newDeadline = new Date(clock.rows[0].new_deadline_at);
    const publications = new Map(
      locked.rows.map((row) => [Number(row.id), { open: String(row.status) === 'open', title: String(row.title_snapshot) }]),
    );

    // 2) Candidatas del colaborador, bloqueadas, y plan por publicacion.
    const found = await loadCandidates(client, { column: 'user_id', value: input.userId }, selector, filter);

    const titleOf = (publicationId?: number) => publications.get(publicationId ?? 0)?.title ?? '';
    const skipped: CollaboratorExtendSkip[] = [];
    if (selector.kind === 'selected') {
      const foundIds = new Set(found.map((candidate) => candidate.reading_id));
      for (const id of selector.readingIds) {
        if (!foundIds.has(id)) {
          skipped.push({
            reading_id: id,
            user_id: null,
            user_name: '',
            reason_code: 'NOT_FOUND',
            reason: 'La lectura no es de este colaborador.',
            publication_title: '',
          });
        }
      }
    }

    const byPublication = new Map<number, ExtendCandidate[]>();
    for (const candidate of found) {
      const key = candidate.publication_id ?? 0;
      byPublication.set(key, [...(byPublication.get(key) ?? []), candidate]);
    }
    const eligible: ExtendCandidate[] = [];
    for (const [publicationId, group] of byPublication) {
      if (!publications.get(publicationId)?.open) {
        group.forEach((candidate) => skipped.push({ ...skipOf(candidate, 'CLOSED'), publication_title: titleOf(publicationId) }));
        continue;
      }
      const plan = planExtension(group, newDeadline);
      eligible.push(...plan.eligible);
      plan.skipped.forEach((skip) => skipped.push({ ...skip, publication_title: titleOf(publicationId) }));
    }

    const updated = await applyExtension(
      client,
      eligible.map((candidate) => candidate.reading_id),
      newDeadline,
    );

    return {
      new_deadline_at: toIsoDateTime(newDeadline),
      extended: eligible.map((candidate) => {
        const row = updated.get(candidate.reading_id);
        return {
          reading_id: candidate.reading_id,
          publication_id: candidate.publication_id ?? 0,
          publication_title: titleOf(candidate.publication_id),
          user_id: candidate.user_id,
          user_name: candidate.user_name,
          previous_status: candidate.status,
          status: row ? row.status : candidate.status,
          previous_deadline_at: candidate.deadline_at ? toIsoDateTime(candidate.deadline_at) : null,
          new_deadline_at: toIsoDateTime(row ? row.deadline_at : newDeadline),
        };
      }),
      skipped,
    };
  });

// ---------------------------------------------------------------------------
// Vencidas de varios documentos (pestaña Documentos del tablero): cada
// publicacion con sus reglas, todo en una sola transaccion.
// ---------------------------------------------------------------------------

export interface DocumentsExtendInput {
  publicationIds: number[];
  hours: number;
}

export interface DocumentsExtendResult {
  new_deadline_at: string;
  documents: number;
  extended: CollaboratorExtendedReading[];
  skipped: CollaboratorExtendSkip[];
}

/**
 * Amplia todas las lecturas vencidas que Calidad gestiona en los documentos
 * indicados. Una publicacion cerrada o inexistente se reporta como omitida y
 * no hace fallar al resto.
 */
export const extendExpiredInPublications = async (input: DocumentsExtendInput): Promise<DocumentsExtendResult> =>
  withTransaction(async (client) => {
    const ids = [...new Set(input.publicationIds)].sort((left, right) => left - right);
    const locked = await client.query(
      `SELECT id, status, title_snapshot
         FROM public.quality_reading_publications
        WHERE id = ANY($1::bigint[])
        ORDER BY id
        FOR UPDATE;`,
      [ids],
    );
    const clock = await client.query(`SELECT NOW() + make_interval(hours => $1::int) AS new_deadline_at;`, [input.hours]);
    const newDeadline = new Date(clock.rows[0].new_deadline_at);
    const publications = new Map(
      locked.rows.map((row) => [Number(row.id), { open: String(row.status) === 'open', title: String(row.title_snapshot) }]),
    );

    const eligible: ExtendCandidate[] = [];
    const skipped: CollaboratorExtendSkip[] = [];
    const filter = collaboratorSelectorFilter({ kind: 'expired' });
    for (const publicationId of ids) {
      const publication = publications.get(publicationId);
      if (!publication || !publication.open) {
        skipped.push({
          reading_id: 0,
          user_id: null,
          user_name: '',
          publication_title: publication?.title ?? `Publicación ${publicationId}`,
          reason_code: publication ? 'CLOSED' : 'NOT_FOUND',
          reason: publication ? describeSkip('CLOSED') : 'La publicación no existe.',
        });
        continue;
      }
      const candidates = await loadCandidates(client, { column: 'publication_id', value: publicationId }, { kind: 'expired' }, filter);
      const plan = planExtension(candidates, newDeadline);
      eligible.push(...plan.eligible);
      plan.skipped.forEach((skip) => skipped.push({ ...skip, publication_title: publication.title }));
    }

    const updated = await applyExtension(
      client,
      eligible.map((candidate) => candidate.reading_id),
      newDeadline,
    );

    return {
      new_deadline_at: toIsoDateTime(newDeadline),
      documents: ids.length,
      extended: eligible.map((candidate) => {
        const row = updated.get(candidate.reading_id);
        return {
          reading_id: candidate.reading_id,
          publication_id: candidate.publication_id ?? 0,
          publication_title: publications.get(candidate.publication_id ?? 0)?.title ?? '',
          user_id: candidate.user_id,
          user_name: candidate.user_name,
          previous_status: candidate.status,
          status: row ? row.status : candidate.status,
          previous_deadline_at: candidate.deadline_at ? toIsoDateTime(candidate.deadline_at) : null,
          new_deadline_at: toIsoDateTime(row ? row.deadline_at : newDeadline),
        };
      }),
      skipped,
    };
  });
