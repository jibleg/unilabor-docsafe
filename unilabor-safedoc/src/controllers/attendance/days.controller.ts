import type { Response } from 'express';
import type { AuthRequest } from '../../types';
import { dayParamsSchema, daysQuerySchema, weeklyLimitQuerySchema, type AuthorizeOvertimeBody, type RecalculateBody } from '../../schemas/attendance/days.schema';
import { listDays, listWeeksOverLimit, recalculateDaysManually } from '../../services/attendance/days.service';
import { authorizeOvertime } from '../../services/attendance/incidents.service';
import { listResultVersions } from '../../services/attendance/result-versions.service';
import { parseInput } from './days-punches-http';
import { handleAttendanceError } from './attendance-http';
import { handle, parseQuery, userIdOf } from './vacation-http';

/** GET /attendance/days */
export const listDaysController = async (req: AuthRequest, res: Response) => {
  const query = parseInput(res, daysQuerySchema, req.query);
  if (!query) return res;
  try {
    return res.json(await listDays(query));
  } catch (error) {
    return handleAttendanceError(res, error, 'No se pudieron consultar los dias.');
  }
};

/** POST /attendance/days/recalculate */
export const recalculateDaysController = async (req: AuthRequest, res: Response) => {
  if (!req.user?.id) return res.status(401).json({ message: 'Sesion invalida o expirada.' });
  try {
    return res.json(await recalculateDaysManually(req.body as RecalculateBody, req.user.id));
  } catch (error) {
    return handleAttendanceError(res, error, 'No se pudo recalcular el rango.');
  }
};

/** GET /attendance/days/weekly-limit: semanas sobre el limite legal de horas. */
export const weeklyLimitController = handle('No se pudieron consultar las semanas.', async (req, res) =>
  res.json({ weeks: await listWeeksOverLimit(parseQuery(weeklyLimitQuerySchema, req)) }));

/** GET /attendance/days/:employeeId/:date/versions */
export const dayVersionsController = async (req: AuthRequest, res: Response) => {
  const params = parseInput(res, dayParamsSchema, req.params);
  if (!params) return res;
  try {
    return res.json({ versions: await listResultVersions(params.employeeId, params.date) });
  } catch (error) {
    return handleAttendanceError(res, error, 'No se pudo consultar el historial.');
  }
};

/** POST /attendance/days/:employeeId/:date/authorize-overtime */
export const authorizeOvertimeController = async (req: AuthRequest, res: Response) => {
  const params = parseInput(res, dayParamsSchema, req.params);
  if (!params) return res;
  try {
    const created = await authorizeOvertime(params.employeeId, params.date, req.body as AuthorizeOvertimeBody, userIdOf(req), req.ip ?? null);
    return res.status(201).json({ incident: created.incident });
  } catch (error) {
    return handleAttendanceError(res, error, 'No se pudieron autorizar las horas extra.');
  }
};
