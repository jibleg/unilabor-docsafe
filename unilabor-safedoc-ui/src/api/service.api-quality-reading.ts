import api from './axios';
import { getArrayFromPayload } from './service.shared';
import type {
  AssignableArea,
  AssignableUser,
  BulkExtendResult,
  BulkExtendScope,
  CollaboratorReading,
  ExtendReadingDeadlineResult,
  MyReading,
  ReadingAssignment,
  RepublishCandidate,
  ReadingPublication,
  ReadingBoard,
  ReadingBoardOrigin,
} from '../types/models';

// Sala de Lectura (Calidad). La fuente es un documento vigente del SGC: aqui no
// se sube ni se copia nada, solo se publica a lectura lo que ya esta controlado.

/** Tablero: totales por colaborador y por documento, y firmas por semana. */
export const getReadingBoard = async (origin: ReadingBoardOrigin): Promise<ReadingBoard> => {
  const response = await api.get('/quality/readings/board', { params: { origin } });
  return response.data as ReadingBoard;
};

/** Lecturas vigentes de un colaborador en todos los documentos. */
export const listCollaboratorReadings = async (
  userId: string,
  origin: ReadingBoardOrigin,
): Promise<CollaboratorReading[]> => {
  const response = await api.get(`/quality/readings/board/users/${userId}`, { params: { origin } });
  return getArrayFromPayload(response.data, ['readings', 'items', 'results']) as CollaboratorReading[];
};

export const publishReading = async (payload: {
  document_id: string;
  deadline_hours?: number;
  min_seconds_per_page?: number;
  instructions?: string | null;
}): Promise<ReadingPublication> => {
  const response = await api.post('/quality/readings', payload);
  return response.data as ReadingPublication;
};

export const getReadingPublication = async (
  publicationId: number,
): Promise<{ publication: ReadingPublication; readers: ReadingAssignment[] }> => {
  const response = await api.get(`/quality/readings/${publicationId}`);
  return response.data as { publication: ReadingPublication; readers: ReadingAssignment[] };
};

export const listAssignableAreas = async (): Promise<AssignableArea[]> => {
  const response = await api.get('/quality/readings/areas');
  return getArrayFromPayload(response.data, ['areas', 'items', 'results']) as AssignableArea[];
};

export const listAssignableUsers = async (): Promise<AssignableUser[]> => {
  const response = await api.get('/quality/readings/assignable-users');
  return getArrayFromPayload(response.data, ['users', 'items', 'results']) as AssignableUser[];
};

/** Las tres formas de asignar: individual, por area, o a todos. */
export type AssignReadersPayload =
  | { mode: 'users'; user_ids: string[]; deadline_hours?: number }
  | { mode: 'area'; area: string; deadline_hours?: number }
  | { mode: 'all'; deadline_hours?: number };

export const assignReaders = async (
  publicationId: number,
  payload: AssignReadersPayload,
): Promise<{ created: ReadingAssignment[]; skipped_user_ids: string[] }> => {
  const response = await api.post(`/quality/readings/${publicationId}/readers`, payload);
  return response.data as { created: ReadingAssignment[]; skipped_user_ids: string[] };
};

export const closeReadingPublication = async (
  publicationId: number,
): Promise<ReadingPublication> => {
  const response = await api.post(`/quality/readings/${publicationId}/close`);
  return response.data as ReadingPublication;
};

export const cancelReadingAssignment = async (
  publicationId: number,
  readingId: number,
): Promise<void> => {
  await api.delete(`/quality/readings/${publicationId}/readers/${readingId}`);
};

/** Amplía el plazo de una lectura sin firmar: N horas a partir de ahora, conserva el avance. */
export const extendReadingDeadline = async (
  publicationId: number,
  readingId: number,
  hours: number,
  note?: string,
): Promise<ExtendReadingDeadlineResult> => {
  const response = await api.post(`/quality/readings/${publicationId}/readers/${readingId}/extend`, {
    hours,
    ...(note ? { note } : {}),
  });
  return response.data as ExtendReadingDeadlineResult;
};

/**
 * Amplía el plazo de varias lecturas de una publicación: todas las vencidas,
 * todas las sin firmar o una selección. Las que no se pueden ampliar se omiten
 * con su motivo (no hacen fallar el lote).
 */
export const extendReadingDeadlinesBulk = async (
  publicationId: number,
  scope: BulkExtendScope,
  hours: number,
  note?: string,
  readingIds?: number[],
): Promise<BulkExtendResult> => {
  const response = await api.post(`/quality/readings/${publicationId}/readers/extend`, {
    scope,
    hours,
    ...(note ? { note } : {}),
    ...(scope === 'selected' ? { reading_ids: readingIds ?? [] } : {}),
  });
  return response.data as BulkExtendResult;
};

/**
 * Amplía el plazo de varias lecturas de UN colaborador en distintos documentos:
 * sus vencidas, todas las sin firmar o una selección. Las que no se pueden
 * ampliar se omiten con su motivo.
 */
export const extendCollaboratorReadings = async (
  userId: string,
  scope: BulkExtendScope,
  hours: number,
  note?: string,
  readingIds?: number[],
): Promise<BulkExtendResult> => {
  const response = await api.post(`/quality/readings/board/users/${userId}/extend`, {
    scope,
    hours,
    ...(note ? { note } : {}),
    ...(scope === 'selected' ? { reading_ids: readingIds ?? [] } : {}),
  });
  return response.data as BulkExtendResult;
};

/** Amplía todas las lecturas vencidas (que gestiona Calidad) de varios documentos. */
export const extendExpiredInDocuments = async (
  publicationIds: number[],
  hours: number,
  note?: string,
): Promise<BulkExtendResult> => {
  const response = await api.post('/quality/readings/board/documents/extend-expired', {
    publication_ids: publicationIds,
    hours,
    ...(note ? { note } : {}),
  });
  return response.data as BulkExtendResult;
};

// --- Sala de lectura del colaborador ----------------------------------------

export const listMyReadings = async (): Promise<MyReading[]> => {
  const response = await api.get('/quality/me/readings');
  return getArrayFromPayload(response.data, ['readings', 'items', 'results']) as MyReading[];
};

/**
 * Latido del visor. Solo reporta la pagina: el tiempo lo mide el servidor, asi
 * que aqui no hay nada que "ayudar" a acumular.
 */
export const reportReadingProgress = async (
  readingId: number,
  page: number,
): Promise<MyReading> => {
  const response = await api.post(`/quality/me/readings/${readingId}/progress`, { page });
  return response.data as MyReading;
};

export const signMyReading = async (
  readingId: number,
  signature: string,
): Promise<MyReading> => {
  const response = await api.post(`/quality/me/readings/${readingId}/sign`, { signature });
  return response.data as MyReading;
};

/** Evidencia firmada completa de un lector, para el gestor de la Sala. Devuelve un object URL. */
export const getReaderSignedCopyUrl = async (
  publicationId: number,
  readingId: number,
): Promise<string> => {
  const response = await api.get(
    `/quality/readings/${publicationId}/readers/${readingId}/signed`,
    { responseType: 'blob' },
  );
  return URL.createObjectURL(response.data as Blob);
};

/** Descarga la constancia (copia firmada) de una lectura propia como blob y devuelve un object URL. */
export const getMySignedReadingUrl = async (readingId: number): Promise<string> => {
  const response = await api.get(`/quality/me/readings/${readingId}/signed`, { responseType: 'blob' });
  return URL.createObjectURL(response.data as Blob);
};

// --- Re-lectura por version nueva (SL-06) -----------------------------------

export const listRepublishCandidates = async (): Promise<RepublishCandidate[]> => {
  const response = await api.get('/quality/readings/republish-candidates');
  return getArrayFromPayload(response.data, ['candidates', 'items', 'results']) as
    RepublishCandidate[];
};

export const republishForNewVersion = async (
  previousPublicationId: number,
  payload: { deadline_hours?: number; include_unsigned?: boolean } = {},
): Promise<{ publication: ReadingPublication; created: ReadingAssignment[] }> => {
  const response = await api.post(
    `/quality/readings/${previousPublicationId}/republish`,
    payload,
  );
  return response.data as { publication: ReadingPublication; created: ReadingAssignment[] };
};
