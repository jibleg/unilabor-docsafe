import type { AssignEmployerInput, EmployerInput } from '../../schemas/attendance/employers.schema';
import type { CurpBatchInput } from '../../schemas/attendance/curp-batch.schema';
import { listCurpCandidates, saveCurpBatch } from '../../services/attendance/curp-batch.service';
import { assignEmployer, createEmployer, listEmployers, updateEmployer } from '../../services/attendance/employers.service';
import { getEmployeeCurp } from '../../services/attendance/employee-profiles.service';
import { linkEmployeePunches } from '../../services/attendance/unlinked-punches.service';
import { audit, handle, idParam, userIdOf } from './vacation-http';

/** Patrones, CURP y vinculacion de checadas anteriores (registro de jornada). */

export const list = handle('No se pudieron obtener los patrones', async (_req, res) => {
  res.json({ employers: await listEmployers() });
});

export const create = handle('No se pudo crear el patrón', async (req, res) => {
  const employer = await createEmployer(req.body as EmployerInput, userIdOf(req));
  audit(req, 'attendance_employer_created', { type: 'attendance_employer', id: employer.id }, { ...(req.body as EmployerInput) });
  res.status(201).json({ employer });
});

export const update = handle('No se pudo actualizar el patrón', async (req, res) => {
  const employer = await updateEmployer(idParam(req), req.body as EmployerInput);
  audit(req, 'attendance_employer_updated', { type: 'attendance_employer', id: employer.id }, { ...(req.body as EmployerInput) });
  res.json({ employer });
});

export const assign = handle('No se pudo asignar el patrón', async (req, res) => {
  const body = req.body as AssignEmployerInput;
  const changed = await assignEmployer(body, userIdOf(req));
  audit(req, 'attendance_employer_assigned', { type: 'attendance_employer', id: body.employer_id }, {
    start_date: body.start_date,
    employee_ids: changed,
  });
  res.json({ assigned: changed.length, unchanged: new Set(body.employee_ids).size - changed.length });
});

export const curp = handle('No se pudo obtener la CURP', async (req, res) => {
  const employeeId = idParam(req);
  const value = await getEmployeeCurp(employeeId);
  if (value) audit(req, 'attendance_curp_viewed', { type: 'attendance_employee_profile', id: employeeId, employeeId });
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ curp: value });
});

export const curpCandidates = handle('No se pudieron obtener los colaboradores sin CURP', async (_req, res) => {
  res.json({ candidates: await listCurpCandidates() });
});

export const curpBatch = handle('No se pudieron guardar las CURP', async (req, res) => {
  const result = await saveCurpBatch((req.body as CurpBatchInput).items);
  // La CURP no se copia a la bitacora: solo que cambio y de donde salio.
  for (const employeeId of result.saved) {
    audit(req, 'attendance_employee_updated', { type: 'attendance_employee_profile', id: employeeId, employeeId }, { curp_changed: true, source: 'expedient_batch' });
  }
  res.json(result);
});

export const linkPunches = handle('No se pudieron vincular las checadas', async (req, res) => {
  res.json(await linkEmployeePunches(idParam(req), userIdOf(req)));
});
