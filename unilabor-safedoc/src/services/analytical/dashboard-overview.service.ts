import pool from '../../config/db';
import { getAnnualDashboard, type AnnualDashboard, type DashboardCell } from './dashboard.service';

/**
 * Panorama general del año para Direccion: todas las sedes con analitos del
 * ANA-REG-053, cada una con su resumen mensual y una version compacta de sus
 * analitos (sin niveles ni textos de alertas) para que el tablero calcule el
 * mes de corte, la tabla por sede y los analitos que requieren atencion. El
 * detalle completo de una sede sigue saliendo de getAnnualDashboard.
 */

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
  /** AAAA-MM -> mes registrado sin datos. */
  no_data_months: AnnualDashboard['analytes'][number]['no_data_months'];
}

export interface OverviewBranch extends Pick<AnnualDashboard, 'branch' | 'by_month' | 'totals'> {
  analytes: OverviewAnalyte[];
}

export interface AnalyticalOverview {
  year: number;
  months: string[];
  branches: OverviewBranch[];
}

const compactCell = (cell: DashboardCell): OverviewCell => ({
  verdict: cell.verdict,
  sigma: cell.sigma,
  sigma_label: cell.sigma_label,
  te_index: cell.te_index,
  bias_index: cell.bias_index,
  cv_index: cell.cv_index,
  alert_codes: cell.alert_codes,
  followups: cell.followups,
});

export const compactDashboard = (data: AnnualDashboard): OverviewBranch => ({
  branch: data.branch,
  by_month: data.by_month,
  totals: data.totals,
  analytes: data.analytes.map((a) => ({
    branch_analyte_id: a.branch_analyte_id,
    analyte_name: a.analyte_name,
    area_name: a.area_name,
    is_active: a.is_active,
    months: Object.fromEntries(Object.entries(a.months).map(([month, cell]) => [month, compactCell(cell)])),
    no_data_months: a.no_data_months,
  })),
});

/** Sedes con al menos un analito asignado (activo o con historia). */
const branchesWithAnalytes = async (): Promise<number[]> => {
  const { rows } = await pool.query<{ id: number }>(
    `SELECT DISTINCT ba.branch_id::int AS id FROM analytical.branch_analytes ba ORDER BY 1`,
  );
  return rows.map((r) => r.id);
};

export const getAnalyticalOverview = async (year: number): Promise<AnalyticalOverview> => {
  const ids = await branchesWithAnalytes();
  // Cada sede corre sus meses en paralelo; las sedes tambien (la BD esta en otro servidor).
  const dashboards = await Promise.all(ids.map((id) => getAnnualDashboard(id, year)));
  return {
    year,
    months: dashboards[0]?.months ?? [],
    branches: dashboards
      .map(compactDashboard)
      .sort((a, b) => a.branch.name.localeCompare(b.branch.name, 'es')),
  };
};
