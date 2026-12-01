import pool from '../config/db';
import { resyncDraftSignersQuietly } from './rh-supervision-signers.service';

/**
 * Catalogo minimo de puesto/categoria (REH-MAN-001) para el modulo de
 * induccion: nombre + competencias tecnicas + documentos obligatorios. NO
 * replica la ficha completa del manual (mision, autoridades, requisitos...),
 * a proposito (decision de alcance del usuario).
 */

const throwCoded = (code: string, publicMessage?: string): never => {
  const error = new Error(code);
  (error as any).code = code;
  if (publicMessage) {
    (error as any).publicMessage = publicMessage;
  }
  throw error;
};

export interface RhPositionCompetency {
  id: number;
  competency_text: string;
  /** A=5 / M=3 / B=1: pondera el item en el REH-REG-003 (Fase 7 / reevaluacion). */
  criticality: 'A' | 'M' | 'B';
  /** Metodo que el REH-REG-003 fija para la competencia (OD, RR, ES, EP, SI). */
  method: string | null;
  /** Que se observa al evaluarla; se precarga en Observaciones / evidencia. */
  evidence_guide: string | null;
  sort_order: number;
}

export interface RhPositionDocument {
  id: number;
  document_id: string;
  title: string;
  code: string | null;
  sort_order: number;
}

export interface RhPositionRecord {
  id: number;
  code: string;
  name: string;
  description: string | null;
  is_active: boolean;
  sort_order: number;
  /** Area del proceso que rige el puesto (Preanalitica, Analitica, Posanalitica, Administracion). */
  process_area_id: number | null;
  process_area_code: string | null;
  process_area_name: string | null;
  /** Nivel organizacional del puesto (Gerencial, Supervision, Operativo): columna NIVEL ORG. del REH-REG-026. */
  organizational_level_id: number | null;
  organizational_level_code: string | null;
  organizational_level_name: string | null;
  competencies: RhPositionCompetency[];
  documents: RhPositionDocument[];
  created_at: string;
  updated_at: string;
}

export interface RhPositionPayload {
  code: string;
  name: string;
  description?: string | null;
  sort_order?: number | null;
  process_area_id?: number | null;
  organizational_level_id?: number | null;
}

export interface RhProcessArea {
  id: number;
  code: string;
  name: string;
}

/** Catalogo de las 4 areas del proceso. */
export const listProcessAreas = async (): Promise<RhProcessArea[]> => {
  const result = await pool.query(`SELECT id, code, name FROM public.rh_process_areas WHERE is_active = TRUE ORDER BY sort_order ASC, name ASC;`);
  return result.rows.map((row) => ({ id: Number(row.id), code: String(row.code), name: String(row.name) }));
};

const POSITION_SELECT = `SELECT p.*, pa.code AS process_area_code, pa.name AS process_area_name,
         ol.code AS organizational_level_code, ol.name AS organizational_level_name
  FROM public.rh_positions p
  LEFT JOIN public.rh_process_areas pa ON pa.id = p.process_area_id
  LEFT JOIN public.rh_organizational_levels ol ON ol.id = p.organizational_level_id`;

const mapPosition = (row: any): Omit<RhPositionRecord, 'competencies' | 'documents'> => ({
  id: Number(row.id),
  code: String(row.code),
  name: String(row.name),
  description: row.description ? String(row.description) : null,
  is_active: Boolean(row.is_active),
  process_area_id: row.process_area_id ? Number(row.process_area_id) : null,
  process_area_code: row.process_area_code ? String(row.process_area_code) : null,
  process_area_name: row.process_area_name ? String(row.process_area_name) : null,
  organizational_level_id: row.organizational_level_id ? Number(row.organizational_level_id) : null,
  organizational_level_code: row.organizational_level_code ? String(row.organizational_level_code) : null,
  organizational_level_name: row.organizational_level_name ? String(row.organizational_level_name) : null,
  sort_order: Number(row.sort_order ?? 0),
  created_at: String(row.created_at),
  updated_at: String(row.updated_at),
});

const loadCompetencies = async (positionId: number): Promise<RhPositionCompetency[]> => {
  const result = await pool.query(
    `SELECT id, competency_text, criticality, method, evidence_guide, sort_order FROM public.rh_position_competencies
      WHERE position_id = $1 ORDER BY sort_order ASC, id ASC;`,
    [positionId],
  );
  return result.rows.map((row) => ({
    id: Number(row.id),
    competency_text: String(row.competency_text),
    criticality: (String(row.criticality || 'M') as 'A' | 'M' | 'B'),
    method: row.method ? String(row.method) : null,
    evidence_guide: row.evidence_guide ? String(row.evidence_guide) : null,
    sort_order: Number(row.sort_order ?? 0),
  }));
};

const loadDocuments = async (positionId: number): Promise<RhPositionDocument[]> => {
  const result = await pool.query(
    `SELECT pd.id, pd.document_id, pd.sort_order, d.title, d.code
       FROM public.rh_position_documents pd
       INNER JOIN public.documents d ON d.id = pd.document_id
      WHERE pd.position_id = $1
      ORDER BY pd.sort_order ASC, pd.id ASC;`,
    [positionId],
  );
  return result.rows.map((row) => ({
    id: Number(row.id),
    document_id: String(row.document_id),
    title: String(row.title),
    code: row.code ? String(row.code) : null,
    sort_order: Number(row.sort_order ?? 0),
  }));
};

const hydrate = async (row: any): Promise<RhPositionRecord> => {
  const base = mapPosition(row);
  const [competencies, documents] = await Promise.all([
    loadCompetencies(base.id),
    loadDocuments(base.id),
  ]);
  return { ...base, competencies, documents };
};

export const listPositions = async (includeInactive = false): Promise<RhPositionRecord[]> => {
  const whereClause = includeInactive ? '' : 'WHERE p.is_active = TRUE';
  const result = await pool.query(`${POSITION_SELECT} ${whereClause} ORDER BY p.sort_order ASC, p.name ASC;`);
  return Promise.all(result.rows.map(hydrate));
};

export const getPositionById = async (id: number): Promise<RhPositionRecord | null> => {
  const result = await pool.query(`${POSITION_SELECT} WHERE p.id = $1 LIMIT 1;`, [id]);
  if (result.rows.length === 0) {
    return null;
  }
  return hydrate(result.rows[0]);
};

export const createPosition = async (payload: RhPositionPayload): Promise<RhPositionRecord> => {
  const code = payload.code.trim();
  const name = payload.name.trim();
  if (!code || !name) {
    throwCoded('RH_POSITION_INVALID', 'Codigo y nombre del puesto son obligatorios.');
  }
  try {
    const result = await pool.query(
      // Sin nivel organizacional indicado, el puesto nace en OPERATIVO (regla de RH).
      `INSERT INTO public.rh_positions (code, name, description, sort_order, process_area_id, organizational_level_id)
       VALUES ($1, $2, $3, $4, $5,
               COALESCE($6::bigint, (SELECT id FROM public.rh_organizational_levels WHERE UPPER(code) = 'O' LIMIT 1)))
       RETURNING id;`,
      [
        code,
        name,
        payload.description?.trim() || null,
        payload.sort_order ?? 0,
        payload.process_area_id ?? null,
        payload.organizational_level_id ?? null,
      ],
    );
    return (await getPositionById(Number(result.rows[0].id)))!;
  } catch (error: any) {
    if (error?.code === '23505') {
      throwCoded('RH_POSITION_CODE_TAKEN', 'Ya existe un puesto con ese codigo.');
    }
    throw error;
  }
};

export const updatePosition = async (
  id: number,
  payload: Partial<RhPositionPayload> & { is_active?: boolean },
): Promise<RhPositionRecord | null> => {
  const existing = await getPositionById(id);
  if (!existing) {
    return null;
  }
  try {
    await pool.query(
      `UPDATE public.rh_positions
          SET code = $1, name = $2, description = $3, sort_order = $4,
              is_active = $5, process_area_id = $6, organizational_level_id = $7, updated_at = NOW()
        WHERE id = $8;`,
      [
        (payload.code ?? existing.code).trim(),
        (payload.name ?? existing.name).trim(),
        payload.description !== undefined ? payload.description?.trim() || null : existing.description,
        payload.sort_order ?? existing.sort_order,
        payload.is_active ?? existing.is_active,
        payload.process_area_id !== undefined ? payload.process_area_id : existing.process_area_id,
        // El nivel organizacional no se puede dejar vacio: null conserva el actual.
        payload.organizational_level_id ?? existing.organizational_level_id,
        id,
      ],
    );
    // El area del proceso del puesto decide el Responsable del Area de sus listas ANA-REG-060 en borrador.
    if (payload.process_area_id !== undefined && payload.process_area_id !== existing.process_area_id) {
      await resyncDraftSignersQuietly();
    }
    return getPositionById(id);
  } catch (error: any) {
    if (error?.code === '23505') {
      throwCoded('RH_POSITION_CODE_TAKEN', 'Ya existe un puesto con ese codigo.');
    }
    throw error;
  }
};

export const deletePosition = async (id: number): Promise<boolean> => {
  try {
    const result = await pool.query(`DELETE FROM public.rh_positions WHERE id = $1;`, [id]);
    return (result.rowCount ?? 0) > 0;
  } catch (error: any) {
    if (error?.code === '23503') {
      throwCoded(
        'RH_POSITION_IN_USE',
        'No se puede eliminar: el puesto tiene colaboradores asignados o esta ligado a una fase de induccion.',
      );
    }
    throw error;
  }
};

export const addPositionCompetency = async (
  positionId: number,
  competencyText: string,
  sortOrder = 0,
  criticality: 'A' | 'M' | 'B' = 'M',
): Promise<RhPositionCompetency> => {
  const text = competencyText.trim();
  if (!text) {
    throwCoded('RH_POSITION_COMPETENCY_INVALID', 'La competencia no puede estar vacia.');
  }
  const result = await pool.query(
    `INSERT INTO public.rh_position_competencies (position_id, competency_text, sort_order, criticality)
     VALUES ($1, $2, $3, $4) RETURNING id, competency_text, criticality, method, evidence_guide, sort_order;`,
    [positionId, text, sortOrder, criticality],
  );
  const row = result.rows[0];
  return {
    id: Number(row.id),
    competency_text: String(row.competency_text),
    criticality: String(row.criticality) as 'A' | 'M' | 'B',
    method: row.method ? String(row.method) : null,
    evidence_guide: row.evidence_guide ? String(row.evidence_guide) : null,
    sort_order: Number(row.sort_order ?? 0),
  };
};

/** Actualiza texto y/o criticidad de una competencia; null si no existe. */
export const updatePositionCompetency = async (
  competencyId: number,
  changes: { competency_text?: string; criticality?: 'A' | 'M' | 'B' },
): Promise<RhPositionCompetency | null> => {
  const text = changes.competency_text?.trim();
  if (changes.competency_text !== undefined && !text) {
    throwCoded('RH_POSITION_COMPETENCY_INVALID', 'La competencia no puede estar vacia.');
  }
  const result = await pool.query(
    `UPDATE public.rh_position_competencies
        SET competency_text = COALESCE($2, competency_text),
            criticality = COALESCE($3, criticality)
      WHERE id = $1
      RETURNING id, competency_text, criticality, method, evidence_guide, sort_order;`,
    [competencyId, text ?? null, changes.criticality ?? null],
  );
  const row = result.rows[0];
  if (!row) {
    return null;
  }
  return {
    id: Number(row.id),
    competency_text: String(row.competency_text),
    criticality: String(row.criticality) as 'A' | 'M' | 'B',
    method: row.method ? String(row.method) : null,
    evidence_guide: row.evidence_guide ? String(row.evidence_guide) : null,
    sort_order: Number(row.sort_order ?? 0),
  };
};

export const deletePositionCompetency = async (competencyId: number): Promise<boolean> => {
  const result = await pool.query(`DELETE FROM public.rh_position_competencies WHERE id = $1;`, [competencyId]);
  return (result.rowCount ?? 0) > 0;
};

/** Busca un documento vigente por su codigo SGC (ej. "REH-INS-001"), sin distinguir mayusculas. */
export const findDocumentByCode = async (
  code: string,
): Promise<{ id: string; title: string; code: string } | null> => {
  // Respaldo: si el documento aun no tiene `code` capturado, se reconoce por el
  // prefijo literal del titulo ("REH-INS-001 Reglamento..."), que es la
  // convencion real del SGC (ver migracion 20260903_01).
  const result = await pool.query(
    `SELECT id, title, COALESCE(code, $1) AS code FROM public.documents
      WHERE status = 'active'
        AND (UPPER(code) = UPPER($1)
             OR (code IS NULL AND UPPER(title) LIKE UPPER($1) || ' %'))
      ORDER BY code NULLS LAST
      LIMIT 1;`,
    [code.trim()],
  );
  if (result.rows.length === 0) {
    return null;
  }
  const row = result.rows[0];
  return { id: String(row.id), title: String(row.title), code: String(row.code) };
};

/**
 * Lista documentos vigentes cuyo codigo o titulo contengan el texto buscado
 * (sin distinguir mayusculas). Con query vacia devuelve el inicio del catalogo
 * ordenado por codigo, para poder explorar sin conocer los codigos SGC.
 */
export const searchDocuments = async (
  query: string,
  limit = 20,
): Promise<Array<{ id: string; title: string; code: string | null }>> => {
  const term = query.trim();
  const result = await pool.query(
    `SELECT id, title, code FROM public.documents
      WHERE status = 'active'
        AND ($1 = '' OR public.f_unaccent(code) LIKE public.f_unaccent('%' || $1 || '%') OR public.f_unaccent(title) LIKE public.f_unaccent('%' || $1 || '%'))
      ORDER BY COALESCE(code, title), title
      LIMIT $2;`,
    [term, limit],
  );
  return result.rows.map((row) => ({
    id: String(row.id),
    title: String(row.title),
    code: row.code === null ? null : String(row.code),
  }));
};

export const addPositionDocument = async (
  positionId: number,
  documentId: string,
  sortOrder = 0,
): Promise<RhPositionDocument> => {
  try {
    const result = await pool.query(
      `INSERT INTO public.rh_position_documents (position_id, document_id, sort_order)
       VALUES ($1, $2, $3) RETURNING id;`,
      [positionId, documentId, sortOrder],
    );
    const documents = await loadDocuments(positionId);
    const created = documents.find((doc) => doc.id === Number(result.rows[0].id));
    if (!created) {
      return throwCoded('RH_POSITION_DOCUMENT_CREATION_FAILED');
    }
    return created;
  } catch (error: any) {
    if (error?.code === '23505') {
      throwCoded('RH_POSITION_DOCUMENT_DUPLICATE', 'Ese documento ya esta asignado a este puesto.');
    }
    if (error?.code === '23503') {
      throwCoded('RH_POSITION_DOCUMENT_NOT_FOUND', 'El puesto o el documento no existen.');
    }
    throw error;
  }
};

export const removePositionDocument = async (positionDocumentId: number): Promise<boolean> => {
  const result = await pool.query(`DELETE FROM public.rh_position_documents WHERE id = $1;`, [positionDocumentId]);
  return (result.rowCount ?? 0) > 0;
};
