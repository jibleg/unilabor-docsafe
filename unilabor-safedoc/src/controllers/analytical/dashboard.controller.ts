import type { Response } from 'express';
import { dashboardQuerySchema, overviewQuerySchema } from '../../schemas/analytical/dashboard.schema';
import { auditAnalytical } from '../../services/analytical/analytical-shared';
import { buildDashboardWorkbook } from '../../services/analytical/dashboard-excel';
import { getAnalyticalOverview } from '../../services/analytical/dashboard-overview.service';
import { getAnnualDashboard } from '../../services/analytical/dashboard.service';
import type { AuthRequest } from '../../types';
import { handle, handleAnalyticalError, parseInput } from './analytical-http';

export const getDashboardController = handle(async (req) => {
  const { branch_id, year } = parseInput(dashboardQuerySchema, req.query);
  return { dashboard: await getAnnualDashboard(branch_id, year) };
}, 'No se pudo cargar el tablero anual.');

export const getOverviewController = handle(async (req) => {
  const { year } = parseInput(overviewQuerySchema, req.query);
  return { overview: await getAnalyticalOverview(year) };
}, 'No se pudo cargar el panorama general.');

export const exportDashboardController = async (req: AuthRequest, res: Response) => {
  try {
    const { branch_id, year } = parseInput(dashboardQuerySchema, req.query);
    const data = await getAnnualDashboard(branch_id, year);
    const buffer = await buildDashboardWorkbook(data);
    await auditAnalytical(req.user!.id, 'analytical_dashboard_exported', 'analytical_branch', branch_id, { year });
    const fileName = `ANA-REG-053 ${data.branch.name} ${year}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(fileName)}"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(buffer);
  } catch (error) {
    return handleAnalyticalError(res, error, 'No se pudo exportar el tablero.');
  }
};
