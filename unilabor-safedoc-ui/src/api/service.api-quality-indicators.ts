import api from './axios';

// Cliente de los indicadores del SGC (SGC-REG-023): tablero, configuración y captura.

const BASE = '/quality/indicators';

export type Direction = 'HIGHER' | 'LOWER';
export type Frequency = 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';
export type IndicatorKind = 'PERCENT' | 'AVERAGE' | 'COUNT';
export type Light = 'GREEN' | 'YELLOW' | 'RED';

export interface IndicatorFields {
  number: number;
  name: string;
  process: string;
  objective: string;
  formula: string;
  direction: Direction;
  frequency: Frequency;
  kind: IndicatorKind;
  unit: string;
  responsible_label: string;
  data_source: string;
  capture_notes: string;
  numerator_label: string;
  denominator_label: string | null;
  default_denominator: number | null;
  /** Cumplimiento (%) desde el que el semáforo es amarillo. */
  yellow_from: number;
  /** Se puede registrar el avance antes de que termine el periodo. */
  allow_progress: boolean;
  is_active: boolean;
}

export interface TargetRow {
  target: number;
  /** AAAA-MM */
  valid_from: string;
  updated_at: string;
  updated_by_name: string | null;
}

export interface CatalogIndicator extends IndicatorFields {
  id: number;
  /** De la más reciente a la más antigua. */
  targets: TargetRow[];
  has_results: boolean;
}

export interface Person {
  user_id: string;
  full_name: string;
}

export interface Candidate extends Person {
  email: string;
}

export interface IndicatorBranch {
  id: number;
  name: string;
}

export interface IndicatorConfiguration {
  indicators: CatalogIndicator[];
  branches: Array<IndicatorBranch & { indicator_count: number }>;
  candidates: Candidate[];
}

export interface BranchSetting {
  indicator_id: number;
  /** null = la unidad todavía no lo mide. */
  branch_indicator_id: number | null;
  is_active: boolean;
  /** Días después del fin del periodo; null = sin límite. */
  due_days: number | null;
  start_month: string | null;
  responsibles: Person[];
}

/** Solo se cambia lo que se envía; `due_days: null` quita el plazo. */
export interface BranchSettingChanges {
  is_active?: boolean;
  due_days?: number | null;
  start_month?: string;
  responsible_ids?: string[];
}

export interface PeriodResult {
  numerator: number;
  denominator: number | null;
  value: number | null;
  notes: string | null;
  version: number;
  updated_at: string;
  updated_by_name: string | null;
}

export interface PeriodItem {
  /** AAAA-MM del primer mes del periodo. */
  period: string;
  state: 'BEFORE_START' | 'FUTURE' | 'OPEN' | 'CLOSED';
  in_progress: boolean;
  /** Último día para capturar (AAAA-MM-DD). */
  due_date: string | null;
  target: number | null;
  light: Light | null;
  compliance: number | null;
  result: PeriodResult | null;
  /** Autorización vigente para capturar fuera de plazo. */
  unlock: { id: number; closes_at: string; reason: string; opened_by_name: string | null } | null;
}

export interface CaptureItem extends IndicatorFields {
  id: number;
  branch_indicator_id: number;
  branch_id: number;
  due_days: number | null;
  start_month: string;
  responsibles: Person[];
  can_capture: boolean;
  periods: PeriodItem[];
  warnings: string[];
}

export interface BoardItem extends CaptureItem {
  /** Suma del año contra la meta más reciente; null si no hay nada capturado. */
  accumulated: {
    numerator: number;
    denominator: number | null;
    value: number | null;
    target: number | null;
    light: Light | null;
    compliance: number | null;
  } | null;
}

export interface ResultChange {
  version: number;
  numerator: number;
  denominator: number | null;
  value: number | null;
  notes: string | null;
  reason: string | null;
  changed_at: string;
  changed_by_name: string | null;
  unlock_reason: string | null;
}

export interface SaveResultPayload {
  branch_indicator_id: number;
  period: string;
  numerator: number;
  denominator: number | null;
  notes: string | null;
  reason: string | null;
  /** Versión que se está viendo; null si aún no hay captura. */
  version: number | null;
}

export const listIndicatorBoardBranches = async (): Promise<IndicatorBranch[]> => (await api.get(`${BASE}/board/branches`)).data.branches;

export const getIndicatorBoard = async (branchId: number, year: number): Promise<BoardItem[]> =>
  (await api.get(`${BASE}/board`, { params: { branch_id: branchId, year } })).data.items;

export const getIndicatorComparison = async (year: number): Promise<{ branches: IndicatorBranch[]; items: BoardItem[] }> =>
  (await api.get(`${BASE}/board/comparison`, { params: { year } })).data;

/** URL local (blob) de la ficha en PDF; sin indicador, las de toda la unidad. */
export const getIndicatorSheetUrl = async (branchId: number, year: number, branchIndicatorId?: number): Promise<string> => {
  const response = await api.get(`${BASE}/board/sheet`, {
    params: { branch_id: branchId, year, branch_indicator_id: branchIndicatorId },
    responseType: 'blob',
  });
  return URL.createObjectURL(response.data as Blob);
};

export const getIndicatorConfiguration = async (): Promise<IndicatorConfiguration> => (await api.get(`${BASE}/configuration`)).data;

export const createIndicator = async (payload: IndicatorFields & { target: number; valid_from: string }): Promise<void> => {
  await api.post(BASE, payload);
};

export const updateIndicator = async (id: number, payload: IndicatorFields): Promise<void> => {
  await api.put(`${BASE}/${id}`, payload);
};

export const setIndicatorTarget = async (id: number, target: number, validFrom: string): Promise<void> => {
  await api.put(`${BASE}/${id}/target`, { target, valid_from: validFrom });
};

export const listBranchSettings = async (branchId: number): Promise<BranchSetting[]> =>
  (await api.get(`${BASE}/branch-settings`, { params: { branch_id: branchId } })).data.items;

export const setBranchSettings = async (branchId: number, indicatorIds: number[], changes: BranchSettingChanges): Promise<void> => {
  await api.put(`${BASE}/branch-settings`, { branch_id: branchId, indicator_ids: indicatorIds, ...changes });
};

export const listIndicatorCaptureBranches = async (): Promise<IndicatorBranch[]> => (await api.get(`${BASE}/capture/branches`)).data.branches;

export const getIndicatorCapture = async (branchId: number, year: number): Promise<CaptureItem[]> =>
  (await api.get(`${BASE}/capture`, { params: { branch_id: branchId, year } })).data.items;

export const saveIndicatorResult = async (payload: SaveResultPayload): Promise<CaptureItem> => (await api.put(`${BASE}/capture`, payload)).data.item;

export const getIndicatorHistory = async (branchIndicatorId: number, period: string): Promise<ResultChange[]> =>
  (await api.get(`${BASE}/capture/${branchIndicatorId}/history`, { params: { period } })).data.changes;

export const openIndicatorUnlock = async (payload: { branch_indicator_id: number; period: string; close_date: string; reason: string }): Promise<void> => {
  await api.post(`${BASE}/unlocks`, payload);
};

export const endIndicatorUnlock = async (id: number): Promise<void> => {
  await api.post(`${BASE}/unlocks/${id}/end`);
};
