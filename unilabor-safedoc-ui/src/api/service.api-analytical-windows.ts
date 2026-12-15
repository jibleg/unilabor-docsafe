import api from './axios';

// Periodo de captura por analito y sucursal, y aperturas extraordinarias.

const BASE = '/analytical';

/** Continuo: sin interrupción, noches incluidas. Diario: cada día, solo entre las dos horas. */
export type ScheduleMode = 'CONTINUOUS' | 'DAILY';

export interface WindowRule {
  schedule_mode: ScheduleMode;
  /** Día (1–28) del mes siguiente al evaluado. */
  open_day: number;
  /** HH:MM, hora del centro de México. */
  open_time: string;
  close_day: number;
  close_time: string;
}

export interface WindowStatus {
  state: 'OPEN' | 'UPCOMING' | 'CLOSED';
  /** Tramo vigente o el siguiente (en horario diario, un tramo por día). */
  opens_at: string;
  closes_at: string;
  /** Cierre definitivo del periodo. */
  period_closes_at: string;
  /** Apertura extraordinaria vigente; manda sobre el periodo. */
  extension: { id: number; closes_at: string; reason: string; opened_by_name: string | null } | null;
}

export interface CaptureWindowItem {
  branch_analyte_id: number;
  analyte_name: string;
  area_name: string;
  asset_label: string | null;
  rule: WindowRule | null;
  /** null = sin periodo: la captura no tiene límite de fechas. */
  status: WindowStatus | null;
  locked: boolean;
}

export interface OpenExtensionPayload {
  branch_analyte_ids: number[];
  month: string;
  close_date: string;
  close_time: string;
  reason: string;
}

export const listCaptureWindows = async (branchId: number, month: string): Promise<CaptureWindowItem[]> =>
  (await api.get(`${BASE}/capture-windows`, { params: { branch_id: branchId, month } })).data?.items ?? [];

/** `window: null` quita el límite. */
export const setCaptureWindows = async (branchAnalyteIds: number[], window: WindowRule | null): Promise<{ updated: number }> =>
  (await api.put(`${BASE}/capture-windows`, { branch_analyte_ids: branchAnalyteIds, window })).data;

export const openCaptureExtension = async (payload: OpenExtensionPayload): Promise<{ opened: number }> =>
  (await api.post(`${BASE}/capture-extensions`, payload)).data;

export const endCaptureExtension = async (id: number): Promise<void> => {
  await api.post(`${BASE}/capture-extensions/${id}/end`);
};
