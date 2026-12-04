import { API_BASE_URL } from '../../../api/axios';
import type { Document, DocumentStatus } from '../../../types/models';

// Presentación de un documento del SGC en el repositorio (puro, sin React).

export const STATUS_DISPLAY: Record<DocumentStatus, { label: string; chip: string; dot: string }> = {
  active: { label: 'Vigente', chip: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/15', dot: 'bg-emerald-500' },
  inactive: { label: 'Inactivo', chip: 'bg-slate-100 text-slate-600 ring-1 ring-slate-500/15', dot: 'bg-slate-400' },
  superseded: { label: 'Derogado', chip: 'bg-amber-50 text-amber-700 ring-1 ring-amber-600/15', dot: 'bg-amber-500' },
};

export const formatDocDate = (value?: string | null): string => {
  if (!value) return 'Sin fecha';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' }).replace('.', '');
};

export const isDocExpired = (document: Document, now = Date.now()): boolean =>
  Boolean(document.expiry_date && new Date(document.expiry_date).getTime() < now);

export const byLastUpdate = (left: Document, right: Document): number =>
  new Date(right.updated_at ?? right.created_at).getTime() - new Date(left.updated_at ?? left.created_at).getTime();

/** Nota de versión: a qué documento sustituye o por cuál fue derogado. */
export const versionNote = (document: Document): string | null => {
  if (document.status === 'superseded' && document.replaced_by_document_id) {
    return `Derogado por la versión ${document.replaced_by_document_id}`;
  }
  if (document.replaces_document_id) return `Sustituye al documento ${document.replaces_document_id}`;
  return null;
};

/** URL del visor seguro para el archivo de un documento (solo el nombre, sin rutas). */
export const viewerUrlFor = (filename: string): string | null => {
  const safeName = filename.split(/[\\/]/).pop();
  return safeName ? `${API_BASE_URL}/documents/view/${encodeURIComponent(safeName)}` : null;
};
