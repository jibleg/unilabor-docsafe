import api from './axios';
import type { WindowStatus } from './service.api-analytical-windows';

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
  /** Analitos activos: hay algo que capturar. */
  active_analytes: number;
  /** Analitos asignados alguna vez, activos o no: hay historial que consultar. */
  assigned_analytes: number;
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

/** Solo áreas sin analitos ni registros mensuales; el servidor rechaza las demás. */
export const deleteAnalyticalArea = async (id: number): Promise<void> => {
  await api.delete(`${BASE}/areas/${id}`);
};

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

export type AlertCode = 'LEVEL_OUT' | 'SIGMA_BELOW_4' | 'LEVEL_SIGMA_BELOW_4' | 'RULE_CHANGED' | 'TREND';
export type IndexCode = 'ICV' | 'IS' | 'IET';

export interface TrendDetail {
  indices: IndexCode[];
  months: string[];
  values: Partial<Record<IndexCode, number[]>>;
  threshold: number;
}

export interface PerformanceAlert {
  code: AlertCode;
  level: number | null;
  message: string;
  /** Regla que le tocaría al nivel por sí solo (sigma < 4). */
  westgard?: WestgardRule;
  /** Índices y meses que forman la tendencia. */
  trend?: TrendDetail;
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
  followups: FollowupBrief[];
  /** El ANA-REG-053 de su área ese mes está en firma o cerrado: no se captura. */
  locked: boolean;
  /** Periodo de captura del mes; null = sin límite de fechas. */
  window: WindowStatus | null;
  /** Mes registrado sin datos, con su justificación vigente. */
  no_data: NoDataRecord | null;
}

// Mes sin datos con justificación ------------------------------------------------

export type NoDataReason = 'EQUIPMENT_DOWN' | 'NO_CONTROL_MATERIAL' | 'NO_REAGENT' | 'OTHER';

export const NO_DATA_REASON_LABELS: Record<NoDataReason, string> = {
  EQUIPMENT_DOWN: 'Equipo fuera de servicio',
  NO_CONTROL_MATERIAL: 'Sin material de control',
  NO_REAGENT: 'Sin reactivo',
  OTHER: 'Otro motivo',
};

export interface NoDataRecord {
  id: number;
  reason: NoDataReason;
  reason_label: string;
  explanation: string;
  asset_label: string | null;
  recorded_by_name: string | null;
  recorded_at: string;
}

export interface RegisterNoDataPayload {
  branch_id: number;
  month: string;
  branch_analyte_ids: number[];
  reason: NoDataReason;
  explanation: string;
  asset_id: number | null;
}

export const registerNoData = async (payload: RegisterNoDataPayload): Promise<{ registered: number }> =>
  (await api.post(`${BASE}/capture/no-data`, payload)).data;

export const voidNoData = async (id: number, reason: string): Promise<void> => {
  await api.post(`${BASE}/capture/no-data/${id}/void`, { reason });
};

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

// Historial de correcciones de la captura (analito + mes) -----------------------

export type CaptureChangeField = 'cv' | 'mean' | 'group_mean' | 'mean_source' | 'group_n' | 'lot' | 'notes';

export interface CaptureFieldChange {
  field: CaptureChangeField;
  before: string | number | null;
  after: string | number | null;
}

export interface CaptureChange {
  id: number;
  level: number;
  changed_at: string;
  changed_by_name: string | null;
  reason: string | null;
  fields: CaptureFieldChange[];
}

export interface CaptureHistory {
  levels: Array<{ level: number; captured_at: string; captured_by_name: string | null }>;
  changes: CaptureChange[];
}

export const getCaptureHistory = async (branchAnalyteId: number, month: string): Promise<CaptureHistory> =>
  (await api.get(`${BASE}/capture/${branchAnalyteId}/${month}/changes`)).data?.history ?? { levels: [], changes: [] };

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

// Seguimiento de alertas (etapa 4) -------------------------------------------

export type FollowupKind = 'NONCONFORMITY' | 'REVIEW';
export type FollowupStatus = 'OPEN' | 'SUBMITTED' | 'CLOSED' | 'VOIDED';
export type PatientImpact = 'NONE' | 'NOT_SIGNIFICANT' | 'SIGNIFICANT';
export type ActionType = 'CORRECTION' | 'CORRECTIVE' | 'PREVENTIVE';
export type AttachmentCategory = 'ANA_REG_062' | 'SGC_REG_006' | 'OTHER';

export interface FollowupBrief {
  id: number;
  alert_code: AlertCode;
  level: number | null;
  kind: FollowupKind;
  status: Exclude<FollowupStatus, 'VOIDED'>;
}

export interface FollowupListItem {
  id: number;
  branch_analyte_id: number;
  branch_id: number;
  branch_name: string;
  analyte_name: string;
  area_name: string;
  period_month: string;
  alert_code: AlertCode;
  level: number | null;
  kind: FollowupKind;
  status: FollowupStatus;
  alert_message: string;
  open_actions: number;
  updated_at: string;
}

export interface FollowupAction {
  id: number;
  action_type: ActionType;
  description: string;
  responsible: string;
  due_date: string;
  done_on: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_by_name: string | null;
}

export interface FollowupAttachment {
  id: number;
  category: AttachmentCategory;
  title: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  uploaded_by_name: string | null;
  uploaded_at: string;
  voided_at: string | null;
  void_reason: string | null;
}

export interface FollowupEvent {
  id: number;
  event: string;
  note: string | null;
  user_name: string | null;
  created_at: string;
}

export interface FollowupDetail extends FollowupListItem {
  alert_detail: { westgard?: WestgardRule; trend?: TrendDetail } | null;
  analyst_comment: string | null;
  patient_impact: PatientImpact | null;
  impact_assessment: string | null;
  cause: string | null;
  reg062_folio: string | null;
  reg006_folio: string | null;
  submitted_by_name: string | null;
  submitted_at: string | null;
  review_note: string | null;
  effective: boolean | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  void_reason: string | null;
  analysts: string[];
  actions: FollowupAction[];
  attachments: FollowupAttachment[];
  events: FollowupEvent[];
  can_edit: boolean;
  can_review: boolean;
}

export interface FollowupFilters {
  branch_id?: number;
  status?: FollowupStatus;
  kind?: FollowupKind;
  month_from?: string;
  month_to?: string;
}

export interface FollowupPayload {
  analyst_comment?: string | null;
  patient_impact?: PatientImpact | null;
  impact_assessment?: string | null;
  cause?: string | null;
  reg062_folio?: string | null;
  reg006_folio?: string | null;
}

export interface ActionPayload {
  action_type: ActionType;
  description: string;
  responsible: string;
  due_date: string;
}

export interface TrendSettings {
  index_threshold: number;
  consecutive_months: number;
  updated_at?: string;
  updated_by_name?: string | null;
}

export const FOLLOWUP_STATUS_LABELS: Record<FollowupStatus, string> = {
  OPEN: 'Pendiente',
  SUBMITTED: 'En revisión',
  CLOSED: 'Cerrado',
  VOIDED: 'Anulado',
};

export const FOLLOWUP_KIND_LABELS: Record<FollowupKind, string> = {
  NONCONFORMITY: 'Incumplimiento',
  REVIEW: 'Revisión',
};

export const ALERT_CODE_LABELS: Record<AlertCode, string> = {
  LEVEL_OUT: 'Nivel fuera de criterio',
  LEVEL_SIGMA_BELOW_4: 'Nivel con sigma < 4',
  SIGMA_BELOW_4: 'Sigma < 4',
  RULE_CHANGED: 'Cambio de regla',
  TREND: 'Tendencia',
};

export const PATIENT_IMPACT_LABELS: Record<PatientImpact, string> = {
  NONE: 'Sin impacto',
  NOT_SIGNIFICANT: 'Impacto no significativo',
  SIGNIFICANT: 'Impacto clínicamente significativo',
};

export const ACTION_TYPE_LABELS: Record<ActionType, string> = {
  CORRECTION: 'Corrección',
  CORRECTIVE: 'Acción correctiva',
  PREVENTIVE: 'Acción preventiva',
};

export const ATTACHMENT_CATEGORY_LABELS: Record<AttachmentCategory, string> = {
  ANA_REG_062: 'ANA-REG-062 · Impacto clínico',
  SGC_REG_006: 'SGC-REG-006 · No conformidad',
  OTHER: 'Otra evidencia',
};

const followupOf = (data: unknown) => (data as { followup: FollowupDetail }).followup;

export const listFollowups = async (filters: FollowupFilters): Promise<FollowupListItem[]> =>
  (await api.get(`${BASE}/followups`, { params: filters })).data?.followups ?? [];

export const getFollowup = async (id: number): Promise<FollowupDetail> =>
  followupOf((await api.get(`${BASE}/followups/${id}`)).data);

export const updateFollowup = async (id: number, payload: FollowupPayload): Promise<FollowupDetail> =>
  followupOf((await api.patch(`${BASE}/followups/${id}`, payload)).data);

export const submitFollowup = async (id: number): Promise<FollowupDetail> =>
  followupOf((await api.post(`${BASE}/followups/${id}/submit`)).data);

export const returnFollowup = async (id: number, note: string): Promise<FollowupDetail> =>
  followupOf((await api.post(`${BASE}/followups/${id}/return`, { note })).data);

export const closeFollowup = async (id: number, note: string, effective: boolean | null): Promise<FollowupDetail> =>
  followupOf((await api.post(`${BASE}/followups/${id}/close`, { note, effective })).data);

export const addFollowupAction = async (id: number, payload: ActionPayload): Promise<FollowupDetail> =>
  followupOf((await api.post(`${BASE}/followups/${id}/actions`, payload)).data);

export const updateFollowupAction = async (
  id: number,
  actionId: number,
  payload: Partial<ActionPayload> & { done_on?: string | null; cancel_reason?: string | null },
): Promise<FollowupDetail> => followupOf((await api.patch(`${BASE}/followups/${id}/actions/${actionId}`, payload)).data);

export const uploadFollowupAttachment = async (
  id: number,
  file: File,
  category: AttachmentCategory,
  title: string,
): Promise<FollowupDetail> => {
  const form = new FormData();
  form.append('category', category);
  form.append('title', title);
  form.append('file', file);
  return followupOf((await api.post(`${BASE}/followups/${id}/attachments`, form)).data);
};

export const voidFollowupAttachment = async (id: number, attachmentId: number, reason: string): Promise<FollowupDetail> =>
  followupOf((await api.post(`${BASE}/followups/${id}/attachments/${attachmentId}/void`, { reason })).data);

/** URL local (blob) del adjunto para verlo en otra pestaña. */
export const getFollowupAttachmentUrl = async (id: number, attachmentId: number): Promise<string> => {
  const response = await api.get(`${BASE}/followups/${id}/attachments/${attachmentId}`, { responseType: 'blob' });
  return URL.createObjectURL(response.data as Blob);
};

export const getTrendSettings = async (): Promise<TrendSettings> =>
  (await api.get(`${BASE}/trend-settings`)).data?.settings;

export const updateTrendSettings = async (payload: TrendSettings): Promise<TrendSettings> =>
  (await api.put(`${BASE}/trend-settings`, payload)).data?.settings;

// ── Cierre mensual del ANA-REG-053 (etapa 5) ─────────────────────────────────

export type ClosureSlot = 'ELABORATED' | 'REVIEWED' | 'APPROVED';
export type ClosureStatus = 'SIGNING' | 'CLOSED' | 'REOPENED';

export const CLOSURE_SLOTS: ClosureSlot[] = ['ELABORATED', 'REVIEWED', 'APPROVED'];
export const CLOSURE_SLOT_LABELS: Record<ClosureSlot, string> = {
  ELABORATED: 'Elaboró',
  REVIEWED: 'Revisó',
  APPROVED: 'Aprobó',
};

export interface ClosureSignature {
  slot: ClosureSlot;
  signer_name: string;
  signer_title: string;
  signed_at: string;
  user_id: string;
}

export interface ClosureVersion {
  id: number;
  version: number;
  status: ClosureStatus;
  closed_at: string | null;
  reopened_at: string | null;
  reopened_by_name: string | null;
  reopen_reason: string | null;
  has_pdf: boolean;
  signatures: ClosureSignature[];
}

export interface AreaClosure {
  area_id: number;
  area_name: string;
  analytes_total: number;
  /** Capturados completos o registrados sin datos. */
  analytes_complete: number;
  /** De los anteriores, los registrados sin datos. */
  analytes_no_data: number;
  followups: { open: number; submitted: number; closed: number };
  live: ClosureVersion | null;
  history: ClosureVersion[];
  next_slot: ClosureSlot | null;
  can_sign: boolean;
  can_reopen: boolean;
  blockers: string[];
  suggested_title: string;
}

export interface SignClosurePayload {
  branch_id: number;
  area_id: number;
  month: string;
  slot: ClosureSlot;
  signer_title: string;
  signature: string;
}

export const listClosures = async (branchId: number, month: string): Promise<AreaClosure[]> =>
  (await api.get(`${BASE}/closures`, { params: { branch_id: branchId, month } })).data?.areas ?? [];

export const signClosure = async (payload: SignClosurePayload): Promise<AreaClosure[]> =>
  (await api.post(`${BASE}/closures/sign`, payload)).data?.areas ?? [];

export const reopenClosure = async (id: number, reason: string): Promise<AreaClosure[]> =>
  (await api.post(`${BASE}/closures/${id}/reopen`, { reason })).data?.areas ?? [];

const pdfUrl = async (url: string, params?: Record<string, string | number>) => {
  const response = await api.get(url, { params, responseType: 'blob' });
  return URL.createObjectURL(response.data as Blob);
};

/** PDF archivado (con firmas) de una version cerrada. */
export const getClosurePdfUrl = (id: number) => pdfUrl(`${BASE}/closures/${id}/pdf`);

/** Vista previa sin validez, con las firmas que ya tenga. */
export const getClosurePreviewUrl = (branchId: number, areaId: number, month: string) =>
  pdfUrl(`${BASE}/closures/preview`, { branch_id: branchId, area_id: areaId, month });

// ── Tablero anual (etapa 6) ──────────────────────────────────────────────────

export type SigmaLabelText = 'Excelente' | 'Muy bueno' | 'Bueno' | 'Pobre' | 'Inaceptable';

export interface DashboardLevel {
  level: number;
  sigma: number;
  bias: number;
  cv: number;
  te_index: number;
  conclusion: 'A' | 'R';
  mean: number;
  group_mean: number;
  /** DE del laboratorio = CV × media / 100 (unidades del analito). */
  sd: number;
  mean_source: MeanSource;
  group_n: number | null;
  lot: string | null;
}

export interface DashboardCell {
  verdict: 'A' | 'R';
  sigma: number;
  sigma_label: SigmaLabelText;
  bias: number;
  cv: number;
  te: number;
  cv_index: number | null;
  bias_index: number | null;
  te_index: number;
  allowable_te: number;
  allowable_bias: number | null;
  allowable_cv: number | null;
  westgard: string;
  levels: DashboardLevel[];
  alerts: string[];
  alert_codes: AlertCode[];
  followups: { open: number; closed: number; nonconformities: number; nonconformities_open: number };
}

export interface DashboardAnalyte {
  branch_analyte_id: number;
  analyte_name: string;
  area_name: string;
  measurement_unit: string | null;
  level_count: number;
  is_active: boolean;
  months: Record<string, DashboardCell>;
  partial_months: string[];
  /** AAAA-MM -> mes registrado sin datos. */
  no_data_months: Record<string, DashboardNoData>;
}

export interface DashboardNoData {
  reason_label: string;
  explanation: string;
}

export interface DashboardMonth {
  month: string;
  analytes: number;
  captured: boolean;
  /** Analitos registrados sin datos ese mes. */
  no_data: number;
  evaluated: number;
  acceptable: number;
  rejected: number;
  sigma_below_4: number;
  sigma_bands: Record<SigmaLabelText, number>;
  closures: { area_name: string; status: 'NONE' | 'SIGNING' | 'CLOSED' }[];
}

export interface AnnualDashboard {
  branch: { id: number; name: string };
  year: number;
  months: string[];
  analytes: DashboardAnalyte[];
  by_month: DashboardMonth[];
  totals: {
    evaluated: number;
    acceptable: number;
    rejected: number;
    sigma_below_4: number;
    followups_open: number;
    followups_closed: number;
    nonconformities: number;
    closed_records: number;
    expected_records: number;
  };
}

// Panorama de todas las sedes (Dirección) --------------------------------------

export type OverviewCell = Pick<
  DashboardCell,
  'verdict' | 'sigma' | 'sigma_label' | 'te_index' | 'bias_index' | 'cv_index' | 'alert_codes' | 'followups'
>;

export interface OverviewAnalyte {
  branch_analyte_id: number;
  analyte_name: string;
  area_name: string;
  is_active: boolean;
  months: Record<string, OverviewCell>;
  no_data_months: Record<string, DashboardNoData>;
}

export interface OverviewBranch extends Pick<AnnualDashboard, 'branch' | 'by_month' | 'totals'> {
  analytes: OverviewAnalyte[];
}

export interface AnalyticalOverview {
  year: number;
  months: string[];
  branches: OverviewBranch[];
}

export const getAnalyticalOverview = async (year: number): Promise<AnalyticalOverview> =>
  (await api.get(`${BASE}/dashboard/overview`, { params: { year } })).data?.overview;

export const getAnnualDashboard = async (branchId: number, year: number): Promise<AnnualDashboard> =>
  (await api.get(`${BASE}/dashboard`, { params: { branch_id: branchId, year } })).data?.dashboard;

/** Descarga el Excel del tablero (resumen, sigma, sesgo e IET por mes). */
export const downloadDashboardExcel = async (branchId: number, year: number): Promise<void> => {
  const response = await api.get(`${BASE}/dashboard/export`, { params: { branch_id: branchId, year }, responseType: 'blob' });
  const disposition = String(response.headers['content-disposition'] ?? '');
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const url = URL.createObjectURL(response.data as Blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = match?.[1] ? decodeURIComponent(match[1]) : `ANA-REG-053 ${year}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};
