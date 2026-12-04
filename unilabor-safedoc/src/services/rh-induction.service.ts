import pool from '../config/db';
import { withTransaction } from '../utils/transaction';
import { assignEvaluation } from './evaluation-assignment.service';
import { assignReaders, getPublicationById, publishReading } from './quality-reading.service';
import {
  inductionPhaseSendsSms,
  queueNotifyInductionReadingsAssigned,
  tryNotifyInductionPhaseReady,
} from './rh-induction-notification.service';
import { syncInductionReadingDeadlines } from './rh-induction-reading-deadline.service';

/**
 * Orquestacion de las Fases 1-4 de induccion (institucionales, iguales para
 * todo colaborador). Reusa integro el motor de Evaluaciones (training_courses
 * -> evaluation_templates -> evaluation_assignments -> certificate_templates,
 * ya con firmas 1..N y archivo automatico en expediente) y el de Sala de
 * Lectura (quality_reading_publications/acknowledgements, con su gate
 * anti-fraude de lectura ya resuelto). Lo unico nuevo aqui es que fase le toca
 * a cada colaborador, que documentos debe leer antes, y el amarre entre ambos
 * motores.
 */

const throwCoded = (code: string, publicMessage?: string): never => {
  const error = new Error(code);
  (error as any).code = code;
  if (publicMessage) {
    (error as any).publicMessage = publicMessage;
  }
  throw error;
};

export interface RhInductionPhase {
  id: number;
  phase_number: number;
  name: string;
  responsible_label: string;
  responsible_name: string | null;
  responsible_phone: string | null;
  scope: 'INSTITUTIONAL' | 'POSITION';
  training_course_id: number | null;
  training_course_title: string | null;
  duration_hours: number | null;
  reading_time_limit_hours: number | null;
  /** NULL = borrador: las inscripciones no asignan lecturas y los documentos no se muestran al colaborador. */
  published_at: string | null;
  /** Interruptor "Completar checklist al aprobar": al acreditar la evaluacion se marcan todos los contenidos. */
  auto_complete_checklist_on_pass: boolean;
  /** Interruptor "Avanzar automaticamente al aprobar": al acreditar esta fase se inscribe en la siguiente (solo 1-3). */
  auto_advance_on_pass: boolean;
  /** Periodo de descanso (horas) antes de iniciar ESTA fase al avanzar desde la anterior; NULL/0 = sin descanso. */
  advance_grace_hours: number | null;
  documents: RhInductionPhaseDocument[];
}

export const listInductionPhases = async (): Promise<RhInductionPhase[]> => {
  const result = await pool.query(`
    SELECT
      p.id, p.phase_number, p.name, p.responsible_label, p.responsible_name, p.responsible_phone,
      p.scope, p.training_course_id, p.duration_hours, p.reading_time_limit_hours, p.published_at,
      p.auto_complete_checklist_on_pass, p.auto_advance_on_pass, p.advance_grace_hours,
      tc.title AS training_course_title
    FROM public.rh_induction_phases p
    LEFT JOIN public.training_courses tc ON tc.id = p.training_course_id
    ORDER BY p.phase_number ASC;
  `);
  return Promise.all(
    result.rows.map(async (row) => ({
      id: Number(row.id),
      phase_number: Number(row.phase_number),
      name: String(row.name),
      responsible_label: String(row.responsible_label),
      responsible_name: row.responsible_name ? String(row.responsible_name) : null,
      responsible_phone: row.responsible_phone ? String(row.responsible_phone) : null,
      scope: row.scope as 'INSTITUTIONAL' | 'POSITION',
      training_course_id: row.training_course_id ? Number(row.training_course_id) : null,
      training_course_title: row.training_course_title ? String(row.training_course_title) : null,
      duration_hours: row.duration_hours !== null && row.duration_hours !== undefined ? Number(row.duration_hours) : null,
      reading_time_limit_hours:
        row.reading_time_limit_hours !== null && row.reading_time_limit_hours !== undefined
          ? Number(row.reading_time_limit_hours)
          : null,
      published_at: row.published_at ? new Date(row.published_at).toISOString() : null,
      auto_complete_checklist_on_pass: Boolean(row.auto_complete_checklist_on_pass),
      auto_advance_on_pass: Boolean(row.auto_advance_on_pass),
      advance_grace_hours: row.advance_grace_hours ? Number(row.advance_grace_hours) : null,
      documents: await listPhaseDocuments(Number(row.id)),
    })),
  );
};

export interface InductionCertificatePhaseContext {
  phaseNumber: number;
  phaseName: string;
  durationHours: number | null;
  /** Fases por puesto (5-6): puesto del curso (null en las institucionales). */
  positionName: string | null;
}

/**
 * Fase de induccion ligada a esta training_course (o null si el curso no es de
 * induccion). Resuelve tanto los cursos institucionales (Fases 1-4, ligados
 * directo en rh_induction_phases) como los cursos por puesto (Fases 5-6, via
 * rh_induction_phase_positions).
 */
export const getInductionPhaseByCourseId = async (
  courseId: number,
): Promise<InductionCertificatePhaseContext | null> => {
  const result = await pool.query(
    `SELECT p.phase_number, p.name, p.duration_hours, NULL::text AS position_name
       FROM public.rh_induction_phases p
      WHERE p.training_course_id = $1
     UNION ALL
     SELECT p.phase_number, p.name, p.duration_hours, rp.name AS position_name
       FROM public.rh_induction_phase_positions pp
       INNER JOIN public.rh_induction_phases p ON p.id = pp.phase_id
       INNER JOIN public.rh_positions rp ON rp.id = pp.position_id
      WHERE pp.training_course_id = $1
      LIMIT 1;`,
    [courseId],
  );
  if (result.rows.length === 0) {
    return null;
  }
  const row = result.rows[0];
  return {
    phaseNumber: Number(row.phase_number),
    phaseName: String(row.name),
    durationHours: row.duration_hours !== null && row.duration_hours !== undefined ? Number(row.duration_hours) : null,
    positionName: row.position_name ? String(row.position_name) : null,
  };
};

export interface RhInductionPhasePosition {
  id: number;
  position_id: number;
  position_name: string;
  position_code: string;
  training_course_id: number;
  course_code: string;
  has_published_template: boolean;
}

/** Puestos habilitados para una fase POSITION (5-6), con el estado de su cuestionario. */
export const listPhasePositions = async (phaseId: number): Promise<RhInductionPhasePosition[]> => {
  const result = await pool.query(
    `SELECT pp.id, pp.position_id, rp.name AS position_name, rp.code AS position_code,
            pp.training_course_id, tc.code AS course_code,
            EXISTS (
              SELECT 1 FROM public.evaluation_templates t
               WHERE t.training_course_id = pp.training_course_id
                 AND t.status = 'published' AND t.is_active = TRUE
            ) AS has_published_template
       FROM public.rh_induction_phase_positions pp
       INNER JOIN public.rh_positions rp ON rp.id = pp.position_id
       INNER JOIN public.training_courses tc ON tc.id = pp.training_course_id
      WHERE pp.phase_id = $1
      ORDER BY rp.name ASC;`,
    [phaseId],
  );
  return result.rows.map((row) => ({
    id: Number(row.id),
    position_id: Number(row.position_id),
    position_name: String(row.position_name),
    position_code: String(row.position_code),
    training_course_id: Number(row.training_course_id),
    course_code: String(row.course_code),
    has_published_template: Boolean(row.has_published_template),
  }));
};

/**
 * Habilita una fase POSITION (5-6) para un puesto: crea (si no existe) la
 * training_course propia de (fase, puesto) — sobre la que RH disena el
 * cuestionario (Fase 5) o la evaluacion practica (Fase 6) con la UI existente
 * de Capacitaciones — y registra el puente. Idempotente.
 */
export const enablePhaseForPosition = async (
  phaseId: number,
  positionId: number,
  userId: string | null,
): Promise<RhInductionPhasePosition> => {
  const phaseResult = await pool.query(
    `SELECT phase_number, name, scope FROM public.rh_induction_phases WHERE id = $1 LIMIT 1;`,
    [phaseId],
  );
  if (phaseResult.rows.length === 0) {
    throwCoded('RH_INDUCTION_PHASE_NOT_FOUND', 'La fase no existe.');
  }
  const phaseNumber = Number(phaseResult.rows[0].phase_number);
  if (String(phaseResult.rows[0].scope) !== 'POSITION' || phaseNumber === 7) {
    throwCoded(
      'RH_INDUCTION_PHASE_NOT_POSITION',
      'Solo las Fases 5 y 6 se habilitan por puesto (la Fase 7 usa el REH-REG-003).',
    );
  }
  const positionResult = await pool.query(
    `SELECT code, name FROM public.rh_positions WHERE id = $1 AND is_active = TRUE LIMIT 1;`,
    [positionId],
  );
  if (positionResult.rows.length === 0) {
    throwCoded('RH_INDUCTION_POSITION_NOT_FOUND', 'El puesto no existe o esta inactivo.');
  }
  const positionCode = String(positionResult.rows[0].code);
  const positionName = String(positionResult.rows[0].name);

  const existing = await pool.query(
    `SELECT id FROM public.rh_induction_phase_positions WHERE phase_id = $1 AND position_id = $2 LIMIT 1;`,
    [phaseId, positionId],
  );
  if (existing.rows.length === 0) {
    await withTransaction(async (client) => {
      const courseCode = `INDUCCION-FASE-${phaseNumber}-${positionCode.toUpperCase()}`;
      const courseResult = await client.query(
        `INSERT INTO public.training_courses (code, title, description, certificate_validity_months)
         VALUES ($1, $2, $3, 0)
         ON CONFLICT DO NOTHING
         RETURNING id;`,
        [
          courseCode,
          `Fase ${phaseNumber} - ${String(phaseResult.rows[0].name)} — ${positionName}`,
          phaseNumber === 5
            ? `Induccion tecnica del puesto ${positionName}: lectura de sus documentos obligatorios + cuestionario.`
            : `Capacitacion practica supervisada del puesto ${positionName}: RH captura la calificacion (0-10).`,
        ],
      );
      let courseId: number;
      if (courseResult.rows.length > 0) {
        courseId = Number(courseResult.rows[0].id);
      } else {
        const found = await client.query(`SELECT id FROM public.training_courses WHERE code = $1 LIMIT 1;`, [courseCode]);
        courseId = Number(found.rows[0].id);
      }
      await client.query(
        `INSERT INTO public.rh_induction_phase_positions (phase_id, position_id, training_course_id, created_by_user_id)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (phase_id, position_id) DO NOTHING;`,
        [phaseId, positionId, courseId, userId],
      );
    });
  }

  const positions = await listPhasePositions(phaseId);
  const enabled = positions.find((entry) => entry.position_id === positionId);
  if (!enabled) {
    return throwCoded('RH_INDUCTION_PHASE_POSITION_ENABLE_FAILED');
  }
  return enabled;
};

/** Puesto (catalogo rh_positions) mas reciente y activo del colaborador, para la constancia. */
export const getEmployeeActivePositionName = async (employeeId: number): Promise<string | null> => {
  const result = await pool.query(
    `SELECT rp.name
       FROM public.rh_employee_positions rep
       INNER JOIN public.rh_positions rp ON rp.id = rep.position_id
      WHERE rep.employee_id = $1 AND rep.is_active = TRUE
      ORDER BY rep.assigned_at DESC
      LIMIT 1;`,
    [employeeId],
  );
  return result.rows.length > 0 ? String(result.rows[0].name) : null;
};

export interface PhaseDocumentRow {
  document_id: string;
  title: string;
}

export const getPhaseDocuments = async (phaseId: number): Promise<PhaseDocumentRow[]> => {
  const result = await pool.query(
    `SELECT pd.document_id, d.title
       FROM public.rh_induction_phase_documents pd
       INNER JOIN public.documents d ON d.id = pd.document_id
      WHERE pd.phase_id = $1
      ORDER BY pd.sort_order ASC, pd.id ASC;`,
    [phaseId],
  );
  return result.rows.map((row) => ({ document_id: String(row.document_id), title: String(row.title) }));
};

export interface RhInductionPhaseDocument {
  id: number;
  document_id: string;
  title: string;
  code: string | null;
  sort_order: number;
  /** Tipo del expediente donde se archiva la copia firmada (null = no se archiva). */
  expedient_document_type_id: number | null;
  expedient_document_type_code: string | null;
  expedient_document_type_name: string | null;
  expedient_section_name: string | null;
}

const PHASE_DOCUMENT_SELECT = `
  SELECT pd.id, pd.document_id, pd.sort_order, d.title, d.code,
         pd.expedient_document_type_id, dt.code AS expedient_document_type_code,
         dt.name AS expedient_document_type_name, ds.name AS expedient_section_name
    FROM public.rh_induction_phase_documents pd
   INNER JOIN public.documents d ON d.id = pd.document_id
    LEFT JOIN public.document_types dt ON dt.id = pd.expedient_document_type_id
    LEFT JOIN public.document_sections ds ON ds.id = dt.section_id`;

const mapPhaseDocumentRow = (row: any): RhInductionPhaseDocument => ({
  id: Number(row.id),
  document_id: String(row.document_id),
  title: String(row.title),
  code: row.code ? String(row.code) : null,
  sort_order: Number(row.sort_order ?? 0),
  expedient_document_type_id: row.expedient_document_type_id === null ? null : Number(row.expedient_document_type_id),
  expedient_document_type_code: row.expedient_document_type_code ? String(row.expedient_document_type_code) : null,
  expedient_document_type_name: row.expedient_document_type_name ? String(row.expedient_document_type_name) : null,
  expedient_section_name: row.expedient_section_name ? String(row.expedient_section_name) : null,
});

export const listPhaseDocuments = async (phaseId: number): Promise<RhInductionPhaseDocument[]> => {
  const result = await pool.query(`${PHASE_DOCUMENT_SELECT} WHERE pd.phase_id = $1 ORDER BY pd.sort_order ASC, pd.id ASC;`, [phaseId]);
  return result.rows.map(mapPhaseDocumentRow);
};

/**
 * Configura (o quita, con null) el tipo del expediente donde se archivara la
 * copia firmada de este documento de fase. Configurable por RH: no hay mapeo
 * fijo en codigo. Devuelve null si el registro no existe.
 */
export const setPhaseDocumentExpedientType = async (
  phaseDocumentId: number,
  documentTypeId: number | null,
): Promise<RhInductionPhaseDocument | null> => {
  if (documentTypeId !== null) {
    const type = await pool.query(`SELECT id FROM public.document_types WHERE id = $1 AND is_active = TRUE;`, [documentTypeId]);
    if (type.rows.length === 0) {
      throwCoded('RH_INDUCTION_EXPEDIENT_TYPE_NOT_FOUND', 'El tipo documental del expediente no existe o esta inactivo.');
    }
  }
  const updated = await pool.query(
    `UPDATE public.rh_induction_phase_documents SET expedient_document_type_id = $2 WHERE id = $1 RETURNING id;`,
    [phaseDocumentId, documentTypeId],
  );
  if (updated.rows.length === 0) return null;
  const result = await pool.query(`${PHASE_DOCUMENT_SELECT} WHERE pd.id = $1;`, [phaseDocumentId]);
  return result.rows[0] ? mapPhaseDocumentRow(result.rows[0]) : null;
};

export const addPhaseDocument = async (
  phaseId: number,
  documentId: string,
  sortOrder = 0,
): Promise<RhInductionPhaseDocument> => {
  try {
    const result = await pool.query(
      `INSERT INTO public.rh_induction_phase_documents (phase_id, document_id, sort_order)
       VALUES ($1, $2, $3) RETURNING id;`,
      [phaseId, documentId, sortOrder],
    );
    const documents = await listPhaseDocuments(phaseId);
    const created = documents.find((doc) => doc.id === Number(result.rows[0].id));
    if (!created) {
      return throwCoded('RH_INDUCTION_PHASE_DOCUMENT_CREATION_FAILED');
    }
    return created;
  } catch (error: any) {
    if (error?.code === '23505') {
      return throwCoded('RH_INDUCTION_PHASE_DOCUMENT_DUPLICATE', 'Ese documento ya esta asignado a esta fase.');
    }
    if (error?.code === '23503') {
      return throwCoded('RH_INDUCTION_PHASE_DOCUMENT_NOT_FOUND', 'La fase o el documento no existen.');
    }
    throw error;
  }
};

export const removePhaseDocument = async (phaseDocumentId: number): Promise<boolean> => {
  const result = await pool.query(`DELETE FROM public.rh_induction_phase_documents WHERE id = $1;`, [phaseDocumentId]);
  return (result.rowCount ?? 0) > 0;
};

/**
 * Asigna en Sala de Lectura los documentos de una inscripcion y los liga como
 * reading_items. Se usa al inscribir (fase publicada) y al publicar la fase
 * (inscritos que quedaron en espera). Idempotente por acuse: si el colaborador
 * ya tenia una lectura vigente/firmada del documento, se reusa.
 */
export const assignEnrollmentReadings = async (
  enrollmentId: number,
  employeeUserId: string,
  documents: PhaseDocumentRow[],
  actorUserId: string,
): Promise<void> => {
  // Idempotente: si una asignacion previa se corto a la mitad, solo completa lo que falta.
  const existing = await pool.query(
    `SELECT document_id FROM public.rh_induction_reading_items WHERE enrollment_id = $1;`,
    [enrollmentId],
  );
  const alreadyAssigned = new Set(existing.rows.map((row) => String(row.document_id)));
  for (const document of documents) {
    if (alreadyAssigned.has(document.document_id)) {
      continue;
    }
    const publicationId = await getOrOpenPublication(document.document_id, actorUserId);
    const { created, skipped_user_ids: skipped } = await assignReaders(
      publicationId,
      { mode: 'users', user_ids: [employeeUserId] },
      actorUserId,
    );
    const acknowledgementId = created[0]?.id ?? null;
    if (!acknowledgementId && skipped.length > 0) {
      const publication = await getPublicationById(publicationId);
      const reused = await pool.query(
        `SELECT id FROM public.quality_reading_acknowledgements
          WHERE publication_id = $1 AND user_id = $2
          ORDER BY created_at DESC LIMIT 1;`,
        [publication?.id ?? publicationId, employeeUserId],
      );
      await pool.query(
        `INSERT INTO public.rh_induction_reading_items (enrollment_id, document_id, acknowledgement_id)
         VALUES ($1, $2, $3);`,
        [enrollmentId, document.document_id, reused.rows[0]?.id ?? null],
      );
      continue;
    }
    await pool.query(
      `INSERT INTO public.rh_induction_reading_items (enrollment_id, document_id, acknowledgement_id)
       VALUES ($1, $2, $3);`,
      [enrollmentId, document.document_id, acknowledgementId],
    );
  }
};

/** Documentos obligatorios VIGENTES de un puesto (lectura de su Fase 5). */
export const getPositionDocuments = async (positionId: number): Promise<PhaseDocumentRow[]> => {
  const result = await pool.query(
    `SELECT pd.document_id, d.title
       FROM public.rh_position_documents pd
       INNER JOIN public.documents d ON d.id = pd.document_id
      WHERE pd.position_id = $1 AND d.status = 'active' -- un documento reemplazado no se puede publicar
      ORDER BY pd.sort_order ASC, pd.id ASC;`,
    [positionId],
  );
  return result.rows.map((row) => ({ document_id: String(row.document_id), title: String(row.title) }));
};

// --- Publicar / despublicar la fase -----------------------------------------

export interface RhInductionPhasePublishResult {
  published_at: string;
  /** Inscritos que estaban en espera y recibieron sus lecturas al publicar. */
  readings_assigned: number;
  /** Inscritos sin lectura terminada cuya fecha limite se fijo desde la publicacion. */
  deadlines_updated: number;
  /** Fecha limite resultante (ISO); null si la fase no tiene limite de lectura. */
  reading_deadline_at: string | null;
  /** Colaboradores a los que se encolo el aviso por SMS (solo Fase 1). */
  notified: number;
}

/**
 * "Publicar fase": a partir de aqui las inscripciones asignan lecturas y los
 * documentos se muestran en Sala de Lectura. Requisitos: documentos (fases
 * institucionales) o puestos habilitados (fases por puesto) y, cuando la fase
 * se evalua con cuestionario, que este ya este publicado. Los inscritos que
 * quedaron en espera reciben sus lecturas y su limite de lectura arranca ahora.
 */
export const publishInductionPhase = async (phaseId: number, userId: string): Promise<RhInductionPhasePublishResult> => {
  const phaseResult = await pool.query(
    `SELECT id, phase_number, scope, training_course_id, reading_time_limit_hours, published_at, advance_grace_hours
       FROM public.rh_induction_phases WHERE id = $1 LIMIT 1;`,
    [phaseId],
  );
  if (phaseResult.rows.length === 0) {
    throwCoded('RH_INDUCTION_PHASE_NOT_FOUND', 'La fase no existe.');
  }
  const phase = phaseResult.rows[0];
  const phaseNumber = Number(phase.phase_number);
  const phaseScope = String(phase.scope);
  if (phase.published_at) {
    throwCoded('RH_INDUCTION_PHASE_ALREADY_PUBLISHED', 'La fase ya esta publicada.');
  }
  if (phaseNumber === 7) {
    throwCoded(
      'RH_INDUCTION_PHASE_NOT_INSTITUTIONAL',
      'La Fase 7 se resuelve con la Evaluacion de competencia (REH-REG-003); no se publica.',
    );
  }

  if (phaseScope === 'INSTITUTIONAL') {
    const documents = await getPhaseDocuments(phaseId);
    if (documents.length === 0) {
      throwCoded(
        'RH_INDUCTION_PHASE_WITHOUT_DOCUMENTS',
        'Agrega los documentos obligatorios de la fase antes de publicarla.',
      );
    }
    const quiz = await pool.query(
      `SELECT id FROM public.evaluation_templates
        WHERE training_course_id = $1 AND status = 'published' AND is_active = TRUE AND evaluation_type = 'quiz'
        LIMIT 1;`,
      [phase.training_course_id],
    );
    if (quiz.rows.length === 0) {
      throwCoded(
        'RH_INDUCTION_PHASE_WITHOUT_PUBLISHED_EVALUATION',
        'Publica primero el cuestionario de la fase en Capacitaciones (hoy sigue en borrador).',
      );
    }
  } else {
    const positions = await pool.query(
      `SELECT 1 FROM public.rh_induction_phase_positions WHERE phase_id = $1 LIMIT 1;`,
      [phaseId],
    );
    if (positions.rows.length === 0) {
      throwCoded(
        'RH_INDUCTION_PHASE_WITHOUT_POSITIONS',
        'Habilita al menos un puesto en la fase antes de publicarla.',
      );
    }
  }

  const updated = await pool.query(
    `UPDATE public.rh_induction_phases
        SET published_at = NOW(), published_by_user_id = $2, updated_at = NOW()
      WHERE id = $1
      RETURNING published_at;`,
    [phaseId, userId],
  );

  // Inscritos sin examen abierto: a los que estaban en espera se les asignan
  // sus lecturas; a TODOS los que aun no terminan de leer (incluidos los que ya
  // traian lecturas de antes) se les fija la fecha limite desde este momento;
  // solo en la Fase 1 se les avisa por SMS. La Fase 6 no lleva lectura.
  let readingsAssigned = 0;
  let deadlinesUpdated = 0;
  let notified = 0;
  let readingDeadlineAt: string | null = null;
  if (phaseNumber !== 6) {
    const readingLimitHours = phase.reading_time_limit_hours ? Number(phase.reading_time_limit_hours) : null;
    const phaseDocuments = phaseScope === 'INSTITUTIONAL' ? await getPhaseDocuments(phaseId) : [];
    // Descanso entre fases: quienes llegaron por avance (y siguen sin lecturas)
    // empiezan su descanso ahora que la fase se publica; el cron los activa.
    const graceHours = phase.advance_grace_hours ? Number(phase.advance_grace_hours) : 0;
    if (graceHours > 0 && phaseScope === 'INSTITUTIONAL') {
      await pool.query(
        `UPDATE public.rh_induction_enrollments e
            SET readings_start_at = NOW() + make_interval(hours => $2::int), updated_at = NOW()
          WHERE e.phase_id = $1 AND e.evaluation_assignment_id IS NULL AND e.reading_completed_at IS NULL
            AND e.origin IN ('AUTO_ADVANCE', 'RECONCILE', 'ADVANCE')
            AND NOT EXISTS (SELECT 1 FROM public.rh_induction_reading_items ri WHERE ri.enrollment_id = e.id);`,
        [phaseId, graceHours],
      );
    }
    const pending = await pool.query(
      `SELECT e.id, e.employee_id, e.position_id, emp.user_id, e.reading_completed_at,
              EXISTS (SELECT 1 FROM public.rh_induction_reading_items ri WHERE ri.enrollment_id = e.id) AS has_readings
         FROM public.rh_induction_enrollments e
         INNER JOIN public.employees emp ON emp.id = e.employee_id
        WHERE e.phase_id = $1 AND e.evaluation_assignment_id IS NULL AND e.queue_status = 'ACTIVE'
          AND (e.readings_start_at IS NULL OR e.readings_start_at <= NOW()
               OR EXISTS (SELECT 1 FROM public.rh_induction_reading_items ri WHERE ri.enrollment_id = e.id))
        ORDER BY e.id ASC;`,
      [phaseId],
    );
    for (const row of pending.rows) {
      const enrollmentId = Number(row.id);
      if (!row.has_readings) {
        if (!row.user_id) {
          continue;
        }
        const documents =
          phaseScope === 'INSTITUTIONAL'
            ? phaseDocuments
            : row.position_id
              ? await getPositionDocuments(Number(row.position_id))
              : [];
        if (documents.length === 0) {
          continue;
        }
        await assignEnrollmentReadings(enrollmentId, String(row.user_id), documents, userId);
        readingsAssigned += 1;
      }
      if (!row.reading_completed_at) {
        const deadlineResult = await pool.query(
          `UPDATE public.rh_induction_enrollments
              SET reading_deadline_at = CASE WHEN $2::int IS NULL THEN NULL ELSE NOW() + make_interval(hours => $2::int) END,
                  updated_at = NOW()
            WHERE id = $1
            RETURNING reading_deadline_at;`,
          [enrollmentId, readingLimitHours],
        );
        deadlinesUpdated += 1;
        const deadline = deadlineResult.rows[0]?.reading_deadline_at;
        if (deadline && !readingDeadlineAt) {
          readingDeadlineAt = new Date(deadline).toISOString();
        }
        if (inductionPhaseSendsSms(phaseNumber)) {
          queueNotifyInductionReadingsAssigned(enrollmentId);
          notified += 1;
        }
      }
      // Los acuses de Sala de Lectura deben vencer junto con la inscripcion,
      // no con el plazo por defecto de su publicacion.
      await syncInductionReadingDeadlines({ enrollmentId });
      await refreshEnrollmentReadingStatus(enrollmentId);
    }
  }

  return {
    published_at: new Date(updated.rows[0].published_at).toISOString(),
    readings_assigned: readingsAssigned,
    deadlines_updated: deadlinesUpdated,
    reading_deadline_at: readingDeadlineAt,
    notified,
  };
};

/**
 * Regresa la fase a borrador. Solo si nadie ha empezado a leer ni tiene
 * evaluacion: se retiran las lecturas pendientes (sin evidencia que perder) y
 * el limite de lectura se reinicia; al volver a publicar se reasignan.
 */
export const unpublishInductionPhase = async (phaseId: number): Promise<void> => {
  const phaseResult = await pool.query(
    `SELECT id, published_at FROM public.rh_induction_phases WHERE id = $1 LIMIT 1;`,
    [phaseId],
  );
  if (phaseResult.rows.length === 0) {
    throwCoded('RH_INDUCTION_PHASE_NOT_FOUND', 'La fase no existe.');
  }
  if (!phaseResult.rows[0].published_at) {
    throwCoded('RH_INDUCTION_PHASE_NOT_PUBLISHED', 'La fase ya esta en borrador.');
  }

  const started = await pool.query(
    `SELECT COUNT(*)::int AS total
       FROM public.rh_induction_enrollments e
       LEFT JOIN public.rh_induction_reading_items ri ON ri.enrollment_id = e.id
       LEFT JOIN public.quality_reading_acknowledgements a ON a.id = ri.acknowledgement_id
      WHERE e.phase_id = $1
        AND (e.evaluation_assignment_id IS NOT NULL OR (a.id IS NOT NULL AND a.status <> 'pending'));`,
    [phaseId],
  );
  if (Number(started.rows[0].total) > 0) {
    throwCoded(
      'RH_INDUCTION_PHASE_READING_STARTED',
      'No se puede regresar a borrador: hay colaboradores que ya empezaron a leer o ya tienen evaluacion.',
    );
  }

  const pendingAcks = await pool.query(
    `SELECT DISTINCT ri.acknowledgement_id
       FROM public.rh_induction_reading_items ri
       INNER JOIN public.rh_induction_enrollments e ON e.id = ri.enrollment_id
      WHERE e.phase_id = $1 AND ri.acknowledgement_id IS NOT NULL;`,
    [phaseId],
  );
  const pendingAckIds = pendingAcks.rows.map((row) => Number(row.acknowledgement_id));

  await withTransaction(async (client) => {
    await client.query(
      `DELETE FROM public.rh_induction_reading_items ri
        USING public.rh_induction_enrollments e
       WHERE e.id = ri.enrollment_id AND e.phase_id = $1;`,
      [phaseId],
    );
    if (pendingAckIds.length > 0) {
      await client.query(
        `DELETE FROM public.quality_reading_acknowledgements ack
          WHERE ack.id = ANY($1::bigint[]) AND ack.status = 'pending'
            AND NOT EXISTS (SELECT 1 FROM public.rh_induction_reading_items ri WHERE ri.acknowledgement_id = ack.id);`,
        [pendingAckIds],
      );
    }
    await client.query(
      `UPDATE public.rh_induction_enrollments SET reading_deadline_at = NULL, updated_at = NOW() WHERE phase_id = $1;`,
      [phaseId],
    );
    await client.query(
      `UPDATE public.rh_induction_phases
          SET published_at = NULL, published_by_user_id = NULL, updated_at = NOW()
        WHERE id = $1;`,
      [phaseId],
    );
  });
};

const getOrOpenPublication = async (documentId: string, userId: string): Promise<number> => {
  const existing = await pool.query(
    `SELECT id FROM public.quality_reading_publications WHERE document_id = $1 AND status = 'open' LIMIT 1;`,
    [documentId],
  );
  if (existing.rows.length > 0) {
    return Number(existing.rows[0].id);
  }
  try {
    const publication = await publishReading({ document_id: documentId }, userId);
    return publication.id;
  } catch (error) {
    // Otra inscripcion en paralelo pudo abrirla primero: se reusa esa.
    const raced = await pool.query(
      `SELECT id FROM public.quality_reading_publications WHERE document_id = $1 AND status = 'open' LIMIT 1;`,
      [documentId],
    );
    if (raced.rows.length > 0) {
      return Number(raced.rows[0].id);
    }
    throw error;
  }
};

export interface RhInductionEnrollment {
  id: number;
  employee_id: number;
  phase_id: number;
  reading_completed_at: string | null;
  evaluation_assignment_id: number | null;
  supervisor_employee_id: number | null;
}

/**
 * Inscribe a un colaborador en una fase. Institucionales (1-4): documentos de
 * la fase + cuestionario del curso de la fase. POSITION (5-6): el curso y (en
 * Fase 5) los documentos se resuelven del PUESTO activo del colaborador —
 * Fase 6 es practica supervisada, sin lectura (RH captura la calificacion).
 * La Fase 7 no se inscribe aqui: su instrumento es el REH-REG-003.
 */
export type RhInductionEnrollmentOrigin = 'MANUAL' | 'BULK' | 'AUTO_ADVANCE' | 'RECONCILE' | 'ADVANCE';

export interface EnrollEmployeeOptions {
  /** Como se creo la inscripcion (trazabilidad REH-REG-005). Default MANUAL. */
  origin?: RhInductionEnrollmentOrigin;
  /** Inscripcion aprobada de la fase anterior que origino este avance automatico. */
  advancedFromEnrollmentId?: number | null;
  /**
   * Periodo de descanso (horas) antes de activar lecturas/plazo. Solo lo
   * pasan los avances entre fases; 0/undefined = arranque inmediato.
   */
  graceHours?: number | null;
}

export const enrollEmployeeInPhase = async (
  employeeId: number,
  phaseId: number,
  userId: string,
  supervisorEmployeeId?: number | null,
  options: EnrollEmployeeOptions = {},
): Promise<RhInductionEnrollment> => {
  const phaseResult = await pool.query(
    `SELECT id, phase_number, scope, reading_time_limit_hours, published_at
       FROM public.rh_induction_phases WHERE id = $1 LIMIT 1;`,
    [phaseId],
  );
  if (phaseResult.rows.length === 0) {
    throwCoded('RH_INDUCTION_PHASE_NOT_FOUND', 'La fase no existe.');
  }
  const phaseScope = String(phaseResult.rows[0].scope);
  const phaseNumber = Number(phaseResult.rows[0].phase_number);
  // Fase en borrador: se inscribe, pero las lecturas se asignan hasta "Publicar fase".
  const phasePublished = Boolean(phaseResult.rows[0].published_at);
  const readingLimitHours = phaseResult.rows[0].reading_time_limit_hours
    ? Number(phaseResult.rows[0].reading_time_limit_hours)
    : null;
  if (phaseScope !== 'INSTITUTIONAL' && phaseNumber === 7) {
    throwCoded(
      'RH_INDUCTION_PHASE_NOT_INSTITUTIONAL',
      'La Fase 7 se resuelve con la Evaluacion de competencia (REH-REG-003), no por inscripcion.',
    );
  }

  // Fases POSITION (5-6): una inscripcion por CADA puesto activo, un puesto
  // tras otro (ruta por puesto). La primera se activa y las demas quedan en cola.
  if (phaseScope === 'POSITION') {
    const { startEmployeePositionTrack } = await import('./rh-induction-position-track.service');
    const track = await startEmployeePositionTrack(employeeId, phaseNumber as 5 | 6, userId, {
      origin: options.origin ?? 'MANUAL',
      advancedFromEnrollmentId: options.advancedFromEnrollmentId ?? null,
    });
    const firstId = track.activated_enrollment_id ?? track.enrollment_ids[0]!;
    if (supervisorEmployeeId) {
      await pool.query(
        `UPDATE public.rh_induction_enrollments SET supervisor_employee_id = $2, updated_at = NOW() WHERE id = ANY($1::bigint[]);`,
        [track.enrollment_ids, supervisorEmployeeId],
      );
    }
    const created = await pool.query(
      `SELECT id, employee_id, phase_id, reading_completed_at, evaluation_assignment_id, supervisor_employee_id
         FROM public.rh_induction_enrollments WHERE id = $1;`,
      [firstId],
    );
    const row = created.rows[0];
    return {
      id: Number(row.id),
      employee_id: Number(row.employee_id),
      phase_id: Number(row.phase_id),
      reading_completed_at: row.reading_completed_at ? String(row.reading_completed_at) : null,
      evaluation_assignment_id: row.evaluation_assignment_id ? Number(row.evaluation_assignment_id) : null,
      supervisor_employee_id: row.supervisor_employee_id ? Number(row.supervisor_employee_id) : null,
    };
  }

  const existing = await pool.query(
    `SELECT id FROM public.rh_induction_enrollments
      WHERE employee_id = $1 AND phase_id = $2 AND queue_status <> 'CANCELLED' LIMIT 1;`,
    [employeeId, phaseId],
  );
  if (existing.rows.length > 0) {
    throwCoded('RH_INDUCTION_ALREADY_ENROLLED', 'El colaborador ya esta inscrito en esta fase.');
  }

  // "NO SE AVANZA a la siguiente fase sin aprobar la anterior" (REH-REG-005,
  // hoja INSTRUCCIONES paso 4). Solo aplica entre fases institucionales
  // consecutivas (1-4); las fases POSITION (5-7) no se resuelven aqui todavia.
  if (phaseNumber > 1) {
    const previousPassed = await pool.query(
      `SELECT 1
         FROM public.rh_induction_enrollments e
         INNER JOIN public.rh_induction_phases p ON p.id = e.phase_id
         INNER JOIN public.evaluation_assignments ea ON ea.id = e.evaluation_assignment_id
        WHERE e.employee_id = $1 AND p.phase_number = $2 AND ea.status = 'passed'
        LIMIT 1;`,
      [employeeId, phaseNumber - 1],
    );
    if (previousPassed.rows.length === 0) {
      return throwCoded(
        'RH_INDUCTION_PREVIOUS_PHASE_NOT_APPROVED',
        `El colaborador debe aprobar la Fase ${phaseNumber - 1} antes de avanzar a la Fase ${phaseNumber}.`,
      );
    }
  }

  const employeeResult = await pool.query(`SELECT user_id FROM public.employees WHERE id = $1 LIMIT 1;`, [employeeId]);
  const rawEmployeeUserId = employeeResult.rows[0]?.user_id ? String(employeeResult.rows[0].user_id) : null;
  if (!rawEmployeeUserId) {
    return throwCoded(
      'RH_INDUCTION_EMPLOYEE_WITHOUT_USER',
      'El colaborador no tiene un usuario de sistema vinculado; no puede leer ni firmar en Sala de Lectura.',
    );
  }
  const employeeUserId = rawEmployeeUserId;

  // Documentos a leer: los de la fase (institucionales) o los del puesto
  // (Fase 5). La Fase 6 no lleva lectura: es practica supervisada.
  const documents = await getPhaseDocuments(phaseId);
  if (documents.length === 0 && phasePublished) {
    throwCoded('RH_INDUCTION_PHASE_WITHOUT_DOCUMENTS', 'Esta fase todavia no tiene documentos configurados.');
  }

  // Fecha limite de lectura: se congela al inscribir (cambios posteriores en la
  // config de la fase no mueven inscripciones existentes). Solo aplica cuando
  // la fase lleva lectura y ya esta publicada (en borrador arranca al publicar).
  // Descanso entre fases: la inscripcion existe desde ya, pero lecturas, plazo
  // se activan cuando termina (cron de induccion / auto-sanado).
  const deferredHours =
    phasePublished && documents.length > 0 && options.graceHours && options.graceHours > 0 ? Math.floor(options.graceHours) : null;
  const readingDeadlineHours =
    phasePublished && documents.length > 0 && readingLimitHours && deferredHours === null ? readingLimitHours : null;

  const enrollmentId = await withTransaction(async (client) => {
    const inserted = await client.query(
      `INSERT INTO public.rh_induction_enrollments
         (employee_id, phase_id, enrolled_by_user_id, supervisor_employee_id, training_course_id, reading_deadline_at,
          origin, advanced_from_enrollment_id, readings_start_at)
       VALUES ($1, $2, $3, $4, $5, CASE WHEN $6::int IS NULL THEN NULL ELSE NOW() + make_interval(hours => $6::int) END,
               $7, $8, CASE WHEN $9::int IS NULL THEN NULL ELSE NOW() + make_interval(hours => $9::int) END)
       RETURNING id;`,
      [
        employeeId,
        phaseId,
        userId,
        supervisorEmployeeId ?? null,
        null,
        readingDeadlineHours,
        options.origin ?? 'MANUAL',
        options.advancedFromEnrollmentId ?? null,
        deferredHours,
      ],
    );
    return Number(inserted.rows[0].id);
  });

  if (phasePublished && deferredHours === null) {
    await assignEnrollmentReadings(enrollmentId, employeeUserId, documents, userId);
    await syncInductionReadingDeadlines({ enrollmentId });
    if (documents.length > 0) {
      // Aviso al colaborador por SMS (solo Fase 1; la cola lo filtra) con sus documentos y fecha limite.
      queueNotifyInductionReadingsAssigned(enrollmentId);
    }
  }

  if (deferredHours === null) {
    await refreshEnrollmentReadingStatus(enrollmentId);
  }

  const result = await pool.query(
    `SELECT id, employee_id, phase_id, reading_completed_at, evaluation_assignment_id, supervisor_employee_id
       FROM public.rh_induction_enrollments WHERE id = $1;`,
    [enrollmentId],
  );
  const row = result.rows[0];
  return {
    id: Number(row.id),
    employee_id: Number(row.employee_id),
    phase_id: Number(row.phase_id),
    reading_completed_at: row.reading_completed_at ? String(row.reading_completed_at) : null,
    evaluation_assignment_id: row.evaluation_assignment_id ? Number(row.evaluation_assignment_id) : null,
    supervisor_employee_id: row.supervisor_employee_id ? Number(row.supervisor_employee_id) : null,
  };
};

/**
 * Elimina una inscripcion que aun no genera evidencia aprobatoria: borra el
 * enrollment (sus reading items y checklist caen en cascada), retira de la
 * Sala de Lectura los acuses PENDIENTES sin firma que solo esta inscripcion
 * habia asignado, y cancela la asignacion de evaluacion si nadie la ha
 * contestado. Los acuses firmados y las evaluaciones presentadas NUNCA se
 * tocan (evidencia ISO): con fase aprobada o evaluacion en revision, la baja
 * se rechaza.
 */
export const unenrollEmployeeFromPhase = async (enrollmentId: number): Promise<void> => {
  const enrollmentResult = await pool.query(
    `SELECT e.id, e.evaluation_assignment_id, e.position_id, ea.status AS assignment_status
       FROM public.rh_induction_enrollments e
       LEFT JOIN public.evaluation_assignments ea ON ea.id = e.evaluation_assignment_id
      WHERE e.id = $1 LIMIT 1;`,
    [enrollmentId],
  );
  if (enrollmentResult.rows.length === 0) {
    throwCoded('RH_INDUCTION_ENROLLMENT_NOT_FOUND', 'La inscripcion no existe.');
  }
  const row = enrollmentResult.rows[0];
  // Ruta por puesto (Fases 5-6): la inscripcion de un puesto activo es obligatoria
  // y no se borra; un puesto se retira de la ruta dandolo de baja en Puestos.
  if (row.position_id) {
    throwCoded(
      'RH_INDUCTION_POSITION_ENROLLMENT_LOCKED',
      'Esta inscripcion es parte de la ruta por puesto. Para retirarla, da de baja el puesto del colaborador en Puestos (induccion): su inscripcion pasara a baja logica conservando la evidencia.',
    );
  }
  const assignmentStatus = row.assignment_status ? String(row.assignment_status) : null;
  if (assignmentStatus === 'passed') {
    throwCoded(
      'RH_INDUCTION_ENROLLMENT_ALREADY_PASSED',
      'La fase ya fue aprobada por el colaborador; la inscripcion es evidencia del programa y no puede eliminarse.',
    );
  }
  if (assignmentStatus === 'submitted' || assignmentStatus === 'grading') {
    throwCoded(
      'RH_INDUCTION_ENROLLMENT_EVALUATION_IN_REVIEW',
      'El colaborador ya presento la evaluacion y esta en revision; califica o descarta esa evaluacion antes de eliminar la inscripcion.',
    );
  }

  const pendingAcks = await pool.query(
    `SELECT ri.acknowledgement_id
       FROM public.rh_induction_reading_items ri
       INNER JOIN public.quality_reading_acknowledgements ack ON ack.id = ri.acknowledgement_id
      WHERE ri.enrollment_id = $1 AND ack.signed_at IS NULL;`,
    [enrollmentId],
  );
  const pendingAckIds = pendingAcks.rows.map((ackRow) => Number(ackRow.acknowledgement_id));

  await withTransaction(async (client) => {
    await client.query(`DELETE FROM public.rh_induction_enrollments WHERE id = $1;`, [enrollmentId]);
    if (pendingAckIds.length > 0) {
      // Solo los acuses que ninguna otra inscripcion sigue usando.
      await client.query(
        `DELETE FROM public.quality_reading_acknowledgements ack
          WHERE ack.id = ANY($1::bigint[]) AND ack.signed_at IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM public.rh_induction_reading_items ri WHERE ri.acknowledgement_id = ack.id
            );`,
        [pendingAckIds],
      );
    }
    if (row.evaluation_assignment_id && assignmentStatus === 'pending') {
      await client.query(`DELETE FROM public.evaluation_assignments WHERE id = $1 AND status = 'pending';`, [
        Number(row.evaluation_assignment_id),
      ]);
    }
  });
};

export interface RhInductionBulkEnrollmentResult {
  total: number;
  enrolled: number;
  skipped: Array<{ employee_id: number; full_name: string; reason: string }>;
}

const BULK_SKIP_MESSAGES: Record<string, string> = {
  RH_INDUCTION_ALREADY_ENROLLED: 'Ya estaba inscrito en la fase',
  RH_INDUCTION_PREVIOUS_PHASE_NOT_APPROVED: 'No ha aprobado la fase anterior',
  RH_INDUCTION_EMPLOYEE_WITHOUT_USER: 'Sin usuario de sistema vinculado',
};

/**
 * Inscribe a todos los colaboradores activos en una fase INSTITUCIONAL (1-4)
 * de una sola vez, reutilizando la inscripcion individual colaborador por
 * colaborador para conservar todas sus reglas (gate secuencial, asignacion de
 * lecturas, reuso de acuses previos). Los no elegibles quedan reportados como
 * omitidos con su motivo, sin frenar al resto.
 */
export const enrollAllEmployeesInPhase = async (
  phaseId: number,
  userId: string,
): Promise<RhInductionBulkEnrollmentResult> => {
  const phaseResult = await pool.query(
    `SELECT scope FROM public.rh_induction_phases WHERE id = $1 LIMIT 1;`,
    [phaseId],
  );
  if (phaseResult.rows.length === 0) {
    throwCoded('RH_INDUCTION_PHASE_NOT_FOUND', 'La fase no existe.');
  }
  if (String(phaseResult.rows[0].scope) !== 'INSTITUTIONAL') {
    throwCoded(
      'RH_INDUCTION_BULK_ONLY_INSTITUTIONAL',
      'La inscripcion masiva solo aplica a las fases institucionales (1 a 4); las fases por puesto se inscriben individualmente.',
    );
  }
  const documents = await getPhaseDocuments(phaseId);
  if (documents.length === 0) {
    throwCoded('RH_INDUCTION_PHASE_WITHOUT_DOCUMENTS', 'Esta fase todavia no tiene documentos configurados.');
  }

  const employees = await pool.query(
    `SELECT id, full_name FROM public.employees WHERE is_active = TRUE ORDER BY full_name ASC;`,
  );
  const result: RhInductionBulkEnrollmentResult = { total: employees.rows.length, enrolled: 0, skipped: [] };
  for (const row of employees.rows) {
    const employeeId = Number(row.id);
    try {
      await enrollEmployeeInPhase(employeeId, phaseId, userId, null, { origin: 'BULK' });
      result.enrolled += 1;
    } catch (error: any) {
      result.skipped.push({
        employee_id: employeeId,
        full_name: String(row.full_name),
        reason: BULK_SKIP_MESSAGES[error?.code] ?? String(error?.publicMessage ?? 'No se pudo inscribir'),
      });
    }
  }
  return result;
};

/** Asigna o cambia el supervisor de una inscripcion ya creada. */
export const setEnrollmentSupervisor = async (
  enrollmentId: number,
  supervisorEmployeeId: number | null,
): Promise<boolean> => {
  const result = await pool.query(
    `UPDATE public.rh_induction_enrollments
        SET supervisor_employee_id = $1, updated_at = NOW()
      WHERE id = $2
      RETURNING id;`,
    [supervisorEmployeeId, enrollmentId],
  );
  return result.rows.length > 0;
};

/**
 * Revisa si todos los documentos de la inscripcion ya estan firmados; si es
 * asi, marca la lectura completa y crea la evaluacion de la fase (si el
 * responsable ya publico su cuestionario). Se puede llamar varias veces sin
 * riesgo (idempotente): si ya estaba completa o la evaluacion ya existe, no
 * hace nada de nuevo.
 */
export const refreshEnrollmentReadingStatus = async (enrollmentId: number): Promise<void> => {
  const enrollmentResult = await pool.query(
    `SELECT e.id, e.employee_id, e.phase_id, e.reading_completed_at, e.evaluation_assignment_id,
            e.enrolled_by_user_id, e.reading_deadline_at,
            COALESCE(e.training_course_id, p.training_course_id) AS training_course_id,
            p.name AS phase_name, p.responsible_label
       FROM public.rh_induction_enrollments e
       INNER JOIN public.rh_induction_phases p ON p.id = e.phase_id
      WHERE e.id = $1 AND e.queue_status = 'ACTIVE' LIMIT 1;`,
    [enrollmentId],
  );
  if (enrollmentResult.rows.length === 0) {
    // En cola o dada de baja: no se abre evaluacion.
    return;
  }
  const enrollment = enrollmentResult.rows[0];

  const itemsResult = await pool.query(
    `SELECT ri.acknowledgement_id, a.status
       FROM public.rh_induction_reading_items ri
       LEFT JOIN public.quality_reading_acknowledgements a ON a.id = ri.acknowledgement_id
      WHERE ri.enrollment_id = $1;`,
    [enrollmentId],
  );
  const allSigned =
    itemsResult.rows.length > 0 &&
    itemsResult.rows.every((row) => row.acknowledgement_id && row.status === 'signed');

  // Limite de lectura vencido: la evaluacion se abre aunque la lectura siga
  // incompleta (reading_completed_at se conserva fiel: solo se marca al firmar
  // todo).
  const readingWindowExpired =
    Boolean(enrollment.reading_deadline_at) && new Date(String(enrollment.reading_deadline_at)).getTime() <= Date.now();

  // Sin items solo procede si la lectura ya quedo marcada al inscribir
  // (Fase 6, practica supervisada: no lleva lectura).
  if (!allSigned && !readingWindowExpired && !(itemsResult.rows.length === 0 && enrollment.reading_completed_at)) {
    return;
  }

  if (allSigned && !enrollment.reading_completed_at) {
    await pool.query(
      `UPDATE public.rh_induction_enrollments SET reading_completed_at = NOW(), updated_at = NOW() WHERE id = $1;`,
      [enrollmentId],
    );
  }

  if (enrollment.evaluation_assignment_id || !enrollment.training_course_id) {
    return;
  }

  // Auto-vinculo: si ya existe una asignacion del colaborador para el curso de
  // la fase (p. ej. la calificacion practica de Fase 6 capturada por RH, o una
  // evaluacion asignada por fuera), se liga en vez de crear otra.
  const existingAssignment = await pool.query(
    `SELECT a.id FROM public.evaluation_assignments a
       INNER JOIN public.evaluation_templates t ON t.id = a.template_id
      WHERE t.training_course_id = $1 AND a.employee_id = $2
      ORDER BY a.created_at DESC LIMIT 1;`,
    [enrollment.training_course_id, enrollment.employee_id],
  );
  if (existingAssignment.rows.length > 0) {
    await pool.query(
      `UPDATE public.rh_induction_enrollments SET evaluation_assignment_id = $1, updated_at = NOW() WHERE id = $2;`,
      [Number(existingAssignment.rows[0].id), enrollmentId],
    );
    return;
  }

  const templateResult = await pool.query(
    `SELECT id FROM public.evaluation_templates
      WHERE training_course_id = $1 AND status = 'published' AND is_active = TRUE
        AND evaluation_type = 'quiz'
      ORDER BY created_at DESC LIMIT 1;`,
    [enrollment.training_course_id],
  );
  if (templateResult.rows.length === 0) {
    // El responsable de la fase todavia no publica el cuestionario (o la fase
    // es practica y RH aun no captura la calificacion): se reintenta en la
    // proxima llamada.
    return;
  }
  const templateId = Number(templateResult.rows[0].id);

  try {
    // Induccion solo avisa al colaborador al inicio de la fase (SMS): el examen
    // se abre sin correo/SMS para no saturarlo (decision RH 2026-09-04).
    const summary = await assignEvaluation(templateId, [Number(enrollment.employee_id)], enrollment.enrolled_by_user_id, {
      notify: false,
    });
    if (summary.created > 0) {
      const assignmentResult = await pool.query(
        `SELECT id FROM public.evaluation_assignments
          WHERE template_id = $1 AND employee_id = $2
          ORDER BY created_at DESC LIMIT 1;`,
        [templateId, enrollment.employee_id],
      );
      const assignmentId = assignmentResult.rows[0]?.id ? Number(assignmentResult.rows[0].id) : null;
      if (assignmentId) {
        await pool.query(
          `UPDATE public.rh_induction_enrollments SET evaluation_assignment_id = $1, updated_at = NOW() WHERE id = $2;`,
          [assignmentId, enrollmentId],
        );
        void tryNotifyInductionPhaseReady(enrollmentId, String(enrollment.phase_name), String(enrollment.responsible_label));
      }
    }
  } catch (error) {
    console.error(`No se pudo crear la evaluacion de la fase para la inscripcion ${enrollmentId}:`, error);
  }
};

/** Hook best-effort desde la firma de Sala de Lectura: refresca cualquier inscripcion de induccion ligada a este acuse. */
export const refreshInductionForAcknowledgement = async (acknowledgementId: number): Promise<void> => {
  try {
    const result = await pool.query(
      `SELECT DISTINCT enrollment_id FROM public.rh_induction_reading_items WHERE acknowledgement_id = $1;`,
      [acknowledgementId],
    );
    for (const row of result.rows) {
      await refreshEnrollmentReadingStatus(Number(row.enrollment_id));
    }
  } catch (error) {
    console.error(`No se pudo refrescar la induccion para el acuse ${acknowledgementId}:`, error);
  }
};

export interface RhInductionProgressItem {
  enrollment_id: number;
  phase_id: number;
  phase_number: number;
  phase_name: string;
  responsible_label: string;
  reading_total: number;
  reading_signed: number;
  /**
   * Acuses vigentes sin firmar (pending/in_progress/read con plazo abierto). En
   * una fase aprobada solo existen si RH uso "Reabrir firmas pendientes": es lo
   * que permite llevar al colaborador a firmarlos desde "Mi induccion".
   */
  reading_to_sign: number;
  reading_to_sign_deadline_at: string | null;
  reading_completed_at: string | null;
  reading_deadline_at: string | null;
  evaluation_assignment_id: number | null;
  evaluation_status: string | null;
  evaluation_percentage: number | null;
  supervisor_employee_id: number | null;
  supervisor_name: string | null;
  checklist_total: number;
  checklist_completed: number;
  /** false = la fase sigue en borrador: aun no hay lecturas ni evaluacion disponibles. */
  phase_published: boolean;
  /** Descanso entre fases: fecha en que se activan las lecturas (null si ya arranco o no aplica). */
  readings_start_at: string | null;
  /** Fases por puesto (5-6): puesto de esta inscripcion, su orden en la ruta y si esta en cola. */
  position_id: number | null;
  position_code: string | null;
  position_name: string | null;
  position_sequence: number | null;
  queue_status: 'QUEUED' | 'ACTIVE' | 'CANCELLED';
}

export const getEmployeeInductionProgress = async (employeeId: number): Promise<RhInductionProgressItem[]> => {
  // Auto-sana: si la lectura ya se completo pero todavia no habia cuestionario
  // publicado, reintenta crear la evaluacion cada vez que se consulta el
  // progreso (el responsable pudo publicar el cuestionario despues).
  const pendingResult = await pool.query(
    `SELECT id FROM public.rh_induction_enrollments
      WHERE employee_id = $1 AND evaluation_assignment_id IS NULL AND queue_status = 'ACTIVE'
        AND (reading_completed_at IS NOT NULL
             OR (reading_deadline_at IS NOT NULL AND reading_deadline_at <= NOW()));`,
    [employeeId],
  );
  for (const row of pendingResult.rows) {
    await refreshEnrollmentReadingStatus(Number(row.id));
  }

  const result = await pool.query(
    `SELECT
        e.id AS enrollment_id, p.id AS phase_id, p.phase_number, p.name AS phase_name, p.responsible_label,
        e.position_id, rp.code AS position_code, rp.name AS position_name, e.position_sequence, e.queue_status,
        p.published_at, e.readings_start_at,
        e.reading_completed_at, e.reading_deadline_at, e.evaluation_assignment_id,
        e.supervisor_employee_id, sup.full_name AS supervisor_name,
        ea.status AS evaluation_status, ea.percentage AS evaluation_percentage,
        (SELECT COUNT(*)::int FROM public.rh_induction_reading_items ri WHERE ri.enrollment_id = e.id) AS reading_total,
        (SELECT COUNT(*)::int FROM public.rh_induction_reading_items ri
           INNER JOIN public.quality_reading_acknowledgements a ON a.id = ri.acknowledgement_id
          WHERE ri.enrollment_id = e.id AND a.status = 'signed') AS reading_signed,
        to_sign.total AS reading_to_sign, to_sign.deadline_at AS reading_to_sign_deadline_at,
        (SELECT COUNT(*)::int FROM public.rh_induction_phase_checklist_items ci WHERE ci.phase_id = p.id) AS checklist_total,
        (SELECT COUNT(*)::int FROM public.rh_induction_checklist_progress cp WHERE cp.enrollment_id = e.id) AS checklist_completed
      FROM public.rh_induction_enrollments e
      INNER JOIN public.rh_induction_phases p ON p.id = e.phase_id
      LEFT JOIN public.evaluation_assignments ea ON ea.id = e.evaluation_assignment_id
      LEFT JOIN public.employees sup ON sup.id = e.supervisor_employee_id
      LEFT JOIN public.rh_positions rp ON rp.id = e.position_id
      CROSS JOIN LATERAL (
        SELECT COUNT(*)::int AS total, MIN(a.deadline_at) AS deadline_at
          FROM public.rh_induction_reading_items ri
          INNER JOIN public.quality_reading_acknowledgements a ON a.id = ri.acknowledgement_id
         WHERE ri.enrollment_id = e.id
           AND a.status IN ('pending', 'in_progress', 'read')
           AND a.deadline_at > NOW()
      ) to_sign
     WHERE e.employee_id = $1 AND e.queue_status <> 'CANCELLED'
     ORDER BY p.phase_number ASC, e.position_sequence ASC NULLS FIRST, e.id ASC;`,
    [employeeId],
  );
  return result.rows.map((row) => ({
    enrollment_id: Number(row.enrollment_id),
    phase_id: Number(row.phase_id),
    phase_number: Number(row.phase_number),
    phase_name: String(row.phase_name),
    responsible_label: String(row.responsible_label),
    reading_total: Number(row.reading_total ?? 0),
    reading_signed: Number(row.reading_signed ?? 0),
    reading_to_sign: Number(row.reading_to_sign ?? 0),
    reading_to_sign_deadline_at: row.reading_to_sign_deadline_at
      ? new Date(row.reading_to_sign_deadline_at).toISOString()
      : null,
    reading_completed_at: row.reading_completed_at ? String(row.reading_completed_at) : null,
    reading_deadline_at: row.reading_deadline_at ? String(row.reading_deadline_at) : null,
    evaluation_assignment_id: row.evaluation_assignment_id ? Number(row.evaluation_assignment_id) : null,
    evaluation_status: row.evaluation_status ? String(row.evaluation_status) : null,
    evaluation_percentage: row.evaluation_percentage !== null && row.evaluation_percentage !== undefined ? Number(row.evaluation_percentage) : null,
    supervisor_employee_id: row.supervisor_employee_id ? Number(row.supervisor_employee_id) : null,
    supervisor_name: row.supervisor_name ? String(row.supervisor_name) : null,
    checklist_total: Number(row.checklist_total ?? 0),
    checklist_completed: Number(row.checklist_completed ?? 0),
    phase_published: Boolean(row.published_at),
    position_id: row.position_id ? Number(row.position_id) : null,
    position_code: row.position_code ? String(row.position_code) : null,
    position_name: row.position_name ? String(row.position_name) : null,
    position_sequence: row.position_sequence ? Number(row.position_sequence) : null,
    queue_status: String(row.queue_status ?? 'ACTIVE') as 'QUEUED' | 'ACTIVE' | 'CANCELLED',
    readings_start_at:
      row.readings_start_at && !row.reading_completed_at && !row.evaluation_assignment_id && Number(row.reading_total ?? 0) === 0
        ? new Date(row.readings_start_at).toISOString()
        : null,
  }));
};

export interface RhInductionPhaseEnrollmentSummary {
  enrollment_id: number;
  employee_id: number;
  employee_name: string;
  employee_code: string;
  reading_total: number;
  reading_signed: number;
  reading_completed_at: string | null;
  reading_deadline_at: string | null;
  evaluation_status: string | null;
  evaluation_percentage: number | null;
  /** Numero de intento del cuestionario vigente (>1 cuando RH autorizo reintentos). */
  evaluation_attempt_no: number | null;
  supervisor_employee_id: number | null;
  supervisor_name: string | null;
  checklist_total: number;
  checklist_completed: number;
  /** Datos de la constancia pendientes de capturar para este colaborador. */
  missing_branch: boolean;
  missing_position: boolean;
  /** Fases por puesto (5-6): puesto de esta inscripcion, su orden en la ruta y si esta en cola. */
  position_id: number | null;
  position_code: string | null;
  position_name: string | null;
  position_sequence: number | null;
  queue_status: 'QUEUED' | 'ACTIVE' | 'CANCELLED';
}

export const listPhaseEnrollments = async (phaseId: number): Promise<RhInductionPhaseEnrollmentSummary[]> => {
  // Mismo auto-sanado que getEmployeeInductionProgress: reintenta crear la
  // evaluacion de quien ya termino de leer pero se quedo esperando el
  // cuestionario.
  const pendingResult = await pool.query(
    `SELECT id FROM public.rh_induction_enrollments
      WHERE phase_id = $1 AND evaluation_assignment_id IS NULL AND queue_status = 'ACTIVE'
        AND (reading_completed_at IS NOT NULL
             OR (reading_deadline_at IS NOT NULL AND reading_deadline_at <= NOW()));`,
    [phaseId],
  );
  for (const row of pendingResult.rows) {
    await refreshEnrollmentReadingStatus(Number(row.id));
  }

  const result = await pool.query(
    `SELECT
        e.id AS enrollment_id, emp.id AS employee_id, emp.full_name AS employee_name, emp.employee_code,
        emp.branch_id IS NULL AS missing_branch,
        NOT EXISTS (
          SELECT 1 FROM public.rh_employee_positions ep
           WHERE ep.employee_id = emp.id AND ep.is_active = TRUE
        ) AS missing_position,
        e.reading_completed_at, e.reading_deadline_at,
        e.supervisor_employee_id, sup.full_name AS supervisor_name,
        e.position_id, rp.code AS position_code, rp.name AS position_name, e.position_sequence, e.queue_status,
        ea.status AS evaluation_status, ea.percentage AS evaluation_percentage, ea.attempt_no AS evaluation_attempt_no,
        (SELECT COUNT(*)::int FROM public.rh_induction_reading_items ri WHERE ri.enrollment_id = e.id) AS reading_total,
        (SELECT COUNT(*)::int FROM public.rh_induction_reading_items ri
           INNER JOIN public.quality_reading_acknowledgements a ON a.id = ri.acknowledgement_id
          WHERE ri.enrollment_id = e.id AND a.status = 'signed') AS reading_signed,
        (SELECT COUNT(*)::int FROM public.rh_induction_phase_checklist_items ci WHERE ci.phase_id = e.phase_id) AS checklist_total,
        (SELECT COUNT(*)::int FROM public.rh_induction_checklist_progress cp WHERE cp.enrollment_id = e.id) AS checklist_completed
      FROM public.rh_induction_enrollments e
      INNER JOIN public.employees emp ON emp.id = e.employee_id
      LEFT JOIN public.evaluation_assignments ea ON ea.id = e.evaluation_assignment_id
      LEFT JOIN public.employees sup ON sup.id = e.supervisor_employee_id
      LEFT JOIN public.rh_positions rp ON rp.id = e.position_id
     WHERE e.phase_id = $1 AND e.queue_status <> 'CANCELLED' AND emp.is_active = TRUE
     ORDER BY emp.full_name ASC, e.position_sequence ASC NULLS FIRST;`,
    [phaseId],
  );
  return result.rows.map((row) => ({
    enrollment_id: Number(row.enrollment_id),
    employee_id: Number(row.employee_id),
    employee_name: String(row.employee_name),
    employee_code: String(row.employee_code),
    reading_total: Number(row.reading_total ?? 0),
    reading_signed: Number(row.reading_signed ?? 0),
    reading_completed_at: row.reading_completed_at ? String(row.reading_completed_at) : null,
    reading_deadline_at: row.reading_deadline_at ? String(row.reading_deadline_at) : null,
    evaluation_status: row.evaluation_status ? String(row.evaluation_status) : null,
    evaluation_percentage: row.evaluation_percentage !== null && row.evaluation_percentage !== undefined ? Number(row.evaluation_percentage) : null,
    evaluation_attempt_no: row.evaluation_attempt_no ? Number(row.evaluation_attempt_no) : null,
    supervisor_employee_id: row.supervisor_employee_id ? Number(row.supervisor_employee_id) : null,
    supervisor_name: row.supervisor_name ? String(row.supervisor_name) : null,
    checklist_total: Number(row.checklist_total ?? 0),
    checklist_completed: Number(row.checklist_completed ?? 0),
    missing_branch: Boolean(row.missing_branch),
    missing_position: Boolean(row.missing_position),
    position_id: row.position_id ? Number(row.position_id) : null,
    position_code: row.position_code ? String(row.position_code) : null,
    position_name: row.position_name ? String(row.position_name) : null,
    position_sequence: row.position_sequence ? Number(row.position_sequence) : null,
    queue_status: String(row.queue_status ?? 'ACTIVE') as 'QUEUED' | 'ACTIVE' | 'CANCELLED',
  }));
};

// --- Preparacion de la constancia (control preventivo) -----------------------

export interface RhInductionCertificateReadiness {
  duration_ok: boolean;
  /** Cursos cuya plantilla de constancia emitiria para esta fase, con sus firmas configuradas. */
  courses: Array<{ course_id: number; label: string; signatures_count: number }>;
  employees_missing_branch: Array<{ employee_id: number; full_name: string }>;
  employees_missing_position: Array<{ employee_id: number; full_name: string }>;
  pending_enrollments: number;
}

/**
 * Radiografia de los datos que alimentan la constancia oficial de la fase
 * (PUESTO, SUCURSAL, DURACION y las 3 firmas de la plantilla): permite a RH
 * detectar ANTES de que alguien apruebe que la constancia saldria incompleta.
 * Solo revisa inscripciones cuya constancia aun no se emite (no aprobadas).
 */
export const getPhaseCertificateReadiness = async (
  phaseId: number,
): Promise<RhInductionCertificateReadiness> => {
  const phaseResult = await pool.query(
    `SELECT id, scope, duration_hours, training_course_id FROM public.rh_induction_phases WHERE id = $1 LIMIT 1;`,
    [phaseId],
  );
  if (phaseResult.rows.length === 0) {
    throwCoded('RH_INDUCTION_PHASE_NOT_FOUND', 'La fase no existe.');
  }
  const phase = phaseResult.rows[0];

  // Cursos cuya constancia emite esta fase: el propio (institucional) o el de
  // cada puesto habilitado (fases POSITION).
  const coursesResult =
    String(phase.scope) === 'INSTITUTIONAL'
      ? await pool.query(
          `SELECT tc.id AS course_id, 'Constancia de la fase' AS label
             FROM public.training_courses tc WHERE tc.id = $1;`,
          [phase.training_course_id],
        )
      : await pool.query(
          `SELECT pp.training_course_id AS course_id, 'Puesto: ' || rp.name AS label
             FROM public.rh_induction_phase_positions pp
             INNER JOIN public.rh_positions rp ON rp.id = pp.position_id
            WHERE pp.phase_id = $1
            ORDER BY rp.name;`,
          [phaseId],
        );

  const courses = await Promise.all(
    coursesResult.rows.map(async (row) => {
      const signatures = await pool.query(
        `SELECT COUNT(s.id)::int AS total
           FROM public.certificate_templates ct
           LEFT JOIN public.certificate_template_signatures s ON s.certificate_template_id = ct.id
          WHERE ct.training_course_id = $1
          GROUP BY ct.id;`,
        [Number(row.course_id)],
      );
      return {
        course_id: Number(row.course_id),
        label: String(row.label),
        signatures_count: signatures.rows.length > 0 ? Number(signatures.rows[0].total) : 0,
      };
    }),
  );

  const employeesResult = await pool.query(
    `SELECT emp.id, emp.full_name,
            emp.branch_id IS NULL AS missing_branch,
            NOT EXISTS (
              SELECT 1 FROM public.rh_employee_positions ep
               WHERE ep.employee_id = emp.id AND ep.is_active = TRUE
            ) AS missing_position
       FROM public.rh_induction_enrollments e
       INNER JOIN public.employees emp ON emp.id = e.employee_id
       LEFT JOIN public.evaluation_assignments ea ON ea.id = e.evaluation_assignment_id
      WHERE e.phase_id = $1 AND (ea.status IS DISTINCT FROM 'passed') AND e.queue_status = 'ACTIVE'
      ORDER BY emp.full_name;`,
    [phaseId],
  );

  return {
    duration_ok: phase.duration_hours !== null && phase.duration_hours !== undefined,
    courses,
    employees_missing_branch: employeesResult.rows
      .filter((row) => row.missing_branch)
      .map((row) => ({ employee_id: Number(row.id), full_name: String(row.full_name) })),
    employees_missing_position: employeesResult.rows
      .filter((row) => row.missing_position)
      .map((row) => ({ employee_id: Number(row.id), full_name: String(row.full_name) })),
    pending_enrollments: employeesResult.rows.length,
  };
};

/**
 * Barrido periodico (cron): abre la evaluacion de las inscripciones cuyo
 * limite de lectura ya vencio sin completarse (reutiliza el refresh, que ya
 * contempla el vencimiento). Complementa los refrescos lazy al consultar el
 * progreso, para que el examen se abra aunque nadie visite la pagina.
 */
export const sweepExpiredInductionReadings = async (): Promise<number> => {
  const result = await pool.query(
    `SELECT id FROM public.rh_induction_enrollments
      WHERE reading_deadline_at IS NOT NULL AND reading_deadline_at <= NOW() AND queue_status = 'ACTIVE'
        AND evaluation_assignment_id IS NULL AND reading_completed_at IS NULL;`,
  );
  for (const row of result.rows) {
    await refreshEnrollmentReadingStatus(Number(row.id));
  }
  return result.rows.length;
};
