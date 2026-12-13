import api from './axios';

// Cliente del módulo Desempeño analítico (ANA-REG-053), etapa 1: catálogo.

export interface AnalyticalCatalogItem {
  id: number;
  name: string;
  sort_order: number;
  is_active: boolean;
}

export interface AnalyticalBranch {
  id: number;
  code: string;
  name: string;
}

export interface AnalyticalCatalogs {
  areas: AnalyticalCatalogItem[];
  sources: AnalyticalCatalogItem[];
  branches: AnalyticalBranch[];
}

export interface Analyte {
  id: number;
  name: string;
  area_id: number;
  area_name: string;
  measurement_unit: string | null;
  level_count: 2 | 3;
  notes: string | null;
  is_active: boolean;
  branch_count: number;
}

export interface AnalytePayload {
  name?: string;
  area_id?: number;
  measurement_unit?: string | null;
  level_count?: 2 | 3;
  notes?: string | null;
  is_active?: boolean;
}

export interface AnalyticalLimit {
  id: number;
  branch_analyte_id: number;
  source_id: number;
  source_name: string;
  /** AAAA-MM */
  valid_from: string;
  allowable_cv: number | null;
  allowable_bias: number | null;
  allowable_te: number;
  notes: string | null;
  created_at: string;
}

export interface LimitPayload {
  source_id: number;
  valid_from?: string;
  allowable_cv: number | null;
  allowable_bias: number | null;
  allowable_te: number;
  notes?: string | null;
}

export interface AnalystRef {
  user_id: string;
  full_name: string;
}

export interface BranchAnalyte {
  id: number;
  analyte_id: number;
  analyte_name: string;
  area_id: number;
  area_name: string;
  measurement_unit: string | null;
  level_count: number;
  branch_id: number;
  branch_name: string;
  asset_id: number | null;
  asset_label: string | null;
  is_active: boolean;
  current_limit: AnalyticalLimit | null;
  limit_count: number;
  analysts: AnalystRef[];
}

export interface AssetOption {
  id: number;
  label: string;
}

export interface AnalystCandidate {
  user_id: string;
  full_name: string;
  email: string;
  assignment_count: number;
}

const BASE = '/analytical';

export const getAnalyticalCatalogs = async (includeInactive = false): Promise<AnalyticalCatalogs> => {
  const { data } = await api.get(`${BASE}/catalogs`, { params: { include_inactive: String(includeInactive) } });
  return { areas: data?.areas ?? [], sources: data?.sources ?? [], branches: data?.branches ?? [] };
};

export type SimpleCatalogKind = 'areas' | 'sources';

export const createAnalyticalCatalogItem = async (kind: SimpleCatalogKind, name: string) =>
  (await api.post(`${BASE}/${kind}`, { name })).data?.item as AnalyticalCatalogItem;

export const updateAnalyticalCatalogItem = async (
  kind: SimpleCatalogKind,
  id: number,
  payload: Partial<Pick<AnalyticalCatalogItem, 'name' | 'is_active' | 'sort_order'>>,
) => (await api.patch(`${BASE}/${kind}/${id}`, payload)).data?.item as AnalyticalCatalogItem;

export const listAnalytes = async (includeInactive = false): Promise<Analyte[]> =>
  (await api.get(`${BASE}/analytes`, { params: { include_inactive: String(includeInactive) } })).data?.analytes ?? [];

export const createAnalyte = async (payload: AnalytePayload): Promise<Analyte> =>
  (await api.post(`${BASE}/analytes`, payload)).data?.analyte;

export const updateAnalyte = async (id: number, payload: AnalytePayload): Promise<Analyte> =>
  (await api.patch(`${BASE}/analytes/${id}`, payload)).data?.analyte;

export const listBranchAnalytes = async (branchId?: number, includeInactive = false): Promise<BranchAnalyte[]> =>
  (
    await api.get(`${BASE}/branch-analytes`, {
      params: { ...(branchId ? { branch_id: branchId } : {}), include_inactive: String(includeInactive) },
    })
  ).data?.branch_analytes ?? [];

export const assignAnalytesToBranch = async (payload: {
  branch_id: number;
  analyte_ids: number[];
  asset_id?: number | null;
}): Promise<BranchAnalyte[]> => (await api.post(`${BASE}/branch-analytes`, payload)).data?.branch_analytes ?? [];

export const updateBranchAnalyte = async (
  id: number,
  payload: { asset_id?: number | null; is_active?: boolean },
): Promise<BranchAnalyte> => (await api.patch(`${BASE}/branch-analytes/${id}`, payload)).data?.branch_analyte;

export const listBranchAssets = async (branchId: number): Promise<AssetOption[]> =>
  (await api.get(`${BASE}/assets`, { params: { branch_id: branchId } })).data?.assets ?? [];

export const listLimits = async (branchAnalyteId: number): Promise<AnalyticalLimit[]> =>
  (await api.get(`${BASE}/branch-analytes/${branchAnalyteId}/limits`)).data?.limits ?? [];

export const createLimit = async (branchAnalyteId: number, payload: LimitPayload): Promise<AnalyticalLimit> =>
  (await api.post(`${BASE}/branch-analytes/${branchAnalyteId}/limits`, payload)).data?.limit;

export const updateLimit = async (id: number, payload: Partial<LimitPayload>): Promise<AnalyticalLimit> =>
  (await api.patch(`${BASE}/limits/${id}`, payload)).data?.limit;

export const setBranchAnalyteAnalysts = async (branchAnalyteId: number, userIds: string[]): Promise<BranchAnalyte> =>
  (await api.put(`${BASE}/branch-analytes/${branchAnalyteId}/analysts`, { user_ids: userIds })).data?.branch_analyte;

export const listAnalystCandidates = async (): Promise<AnalystCandidate[]> =>
  (await api.get(`${BASE}/analysts`)).data?.analysts ?? [];

export const getAnalystAssignments = async (userId: string): Promise<number[]> =>
  (await api.get(`${BASE}/analysts/${userId}/assignments`)).data?.branch_analyte_ids ?? [];

export const setAnalystAssignments = async (userId: string, branchAnalyteIds: number[]): Promise<number[]> =>
  (await api.put(`${BASE}/analysts/${userId}/assignments`, { branch_analyte_ids: branchAnalyteIds })).data
    ?.branch_analyte_ids ?? [];

// Captura mensual y resultados (etapa 2) -------------------------------------

export type MeanSource = 'PEER_MONTH' | 'PEER_CUMULATIVE' | 'METHOD_MONTH' | 'METHOD_CUMULATIVE' | 'PEER_UNRECORDED';
export type Conclusion = 'A' | 'R';

export const MEAN_SOURCE_LABELS: Record<MeanSource, string> = {
  PEER_MONTH: 'Grupo par mensual',
  PEER_CUMULATIVE: 'Grupo par acumulada (6 meses)',
  METHOD_MONTH: 'Método mensual',
  METHOD_CUMULATIVE: 'Método acumulada',
  PEER_UNRECORDED: 'Grupo par (mes o acum. 6 m), no registrado',
};

/** Orígenes que se pueden elegir al capturar (el «no registrado» solo viene del histórico importado). */
export const CAPTURE_MEAN_SOURCES: MeanSource[] = ['PEER_MONTH', 'PEER_CUMULATIVE', 'METHOD_MONTH', 'METHOD_CUMULATIVE'];

export interface Indicators {
  cv: number;
  bias: number;
  te: number;
  sigma: number;
  esc: number;
  cv_index: number | null;
  bias_index: number | null;
  te_index: number;
  cv_conclusion: Conclusion | null;
  bias_conclusion: Conclusion | null;
  te_conclusion: Conclusion;
}

export interface LevelPerformance extends Indicators {
  level: number;
}

export interface WestgardRule {
  rules: string;
  n: number;
  r: number;
}

export interface PerformanceAlert {
  code: 'LEVEL_OUT' | 'SIGMA_BELOW_4' | 'LEVEL_SIGMA_BELOW_4' | 'RULE_CHANGED';
  level: number | null;
  message: string;
  /** Regla que le tocaría al nivel por sí solo (sigma < 4). */
  westgard?: WestgardRule;
}

/** Regla del mes: se configura en el control diario desde `applies_from`. */
export interface ControlRuleContext {
  policy_id: number;
  policy_label: string;
  applies_from: string;
  previous: (WestgardRule & { month: string }) | null;
  changed: boolean;
}

export interface AnalytePerformance {
  levels: LevelPerformance[];
  unified: Indicators;
  verdict: Conclusion;
  sigma_label: string;
  westgard: WestgardRule;
  alerts: PerformanceAlert[];
}

export interface SavedLevel {
  level: number;
  cv: number;
  mean: number;
  group_mean: number;
  mean_source: MeanSource;
  group_n: number | null;
  lot: string | null;
  notes: string | null;
  captured_by_name: string | null;
  updated_at: string;
  change_count: number;
}

export interface SheetItem {
  branch_analyte_id: number;
  analyte_name: string;
  area_name: string;
  measurement_unit: string | null;
  level_count: number;
  asset_label: string | null;
  is_active: boolean;
  analysts: string[];
  limit: {
    limit_id: number;
    source_name: string;
    valid_from: string;
    allowable_cv: number | null;
    allowable_bias: number | null;
    allowable_te: number;
  } | null;
  levels: SavedLevel[];
  status: 'missing' | 'partial' | 'complete';
  performance: AnalytePerformance | null;
  control: ControlRuleContext | null;
  warnings: string[];
}

export interface LevelCapturePayload {
  level: number;
  cv: number;
  mean: number;
  group_mean: number;
  mean_source: MeanSource;
  group_n: number | null;
  lot: string | null;
  notes: string | null;
}

export interface CaptureBranch {
  id: number;
  name: string;
  analyte_count: number;
}

export const listCaptureBranches = async (): Promise<CaptureBranch[]> =>
  (await api.get(`${BASE}/capture/branches`)).data?.branches ?? [];

export const getCaptureSheet = async (branchId: number, month: string): Promise<SheetItem[]> =>
  (await api.get(`${BASE}/capture`, { params: { branch_id: branchId, month } })).data?.items ?? [];

export const saveCapture = async (
  branchAnalyteId: number,
  month: string,
  levels: LevelCapturePayload[],
  reason: string | null,
): Promise<SheetItem> => (await api.put(`${BASE}/capture/${branchAnalyteId}/${month}`, { levels, reason })).data?.item;

export const getMonthResults = async (branchId: number, month: string): Promise<SheetItem[]> =>
  (await api.get(`${BASE}/results`, { params: { branch_id: branchId, month } })).data?.items ?? [];

// Reglas de control versionadas (tabla sigma -> Westgard del ANA-PRC-003) ------

export interface WestgardTier extends WestgardRule {
  level_count: 2 | 3;
  /** null = sigma menor a todos los umbrales */
  min_sigma: number | null;
}

export interface WestgardPolicy {
  id: number;
  document_code: string;
  document_version: string;
  /** AAAA-MM */
  valid_from: string;
  notes: string | null;
  created_by_name: string | null;
  created_at: string;
  usage_count: number;
  tiers: WestgardTier[];
}

export interface WestgardPolicyPayload {
  document_code: string;
  document_version: string;
  valid_from: string;
  notes: string | null;
  tiers: WestgardTier[];
}

export const listWestgardPolicies = async (): Promise<WestgardPolicy[]> =>
  (await api.get(`${BASE}/westgard-policies`)).data?.policies ?? [];

export const createWestgardPolicy = async (payload: WestgardPolicyPayload): Promise<WestgardPolicy> =>
  (await api.post(`${BASE}/westgard-policies`, payload)).data?.policy;

export const updateWestgardPolicy = async (
  id: number,
  payload: Partial<Pick<WestgardPolicyPayload, 'document_code' | 'document_version' | 'notes'>>,
): Promise<WestgardPolicy> => (await api.patch(`${BASE}/westgard-policies/${id}`, payload)).data?.policy;
