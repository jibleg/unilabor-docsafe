import type { Response } from 'express';
import {
  employeeIdParamsSchema,
  employeesQuerySchema,
  employeesSummaryQuerySchema,
  nextNumberQuerySchema,
  type UpdateEmployeeProfileInput,
} from '../../schemas/attendance/employees.schema';
import {
  getAttendanceEmployee,
  getEmployeesSummary,
  listAttendanceEmployees,
  listBranches,
  updateAttendanceEmployee,
} from '../../services/attendance/employee-profiles.service';
import { getNextEmployeeNumber } from '../../services/attendance/employee-number.service';
import {
  getEmployeeFacePhoto,
  queueFacePhotoOrder,
  saveEmployeeFacePhoto,
} from '../../services/attendance/face-photos.service';
import { getUserPermissionCodes } from '../../services/permission.service';
import type { AuthRequest } from '../../types';
import { handleAttendanceError } from './attendance-http';
import { parseInput } from './catalog-input';
import { audit } from './vacation-http';

export const listBranchesController = async (_req: AuthRequest, res: Response) => {
  try {
    return res.json({ branches: await listBranches() });
  } catch (error) {
    return handleAttendanceError(res, error, 'No se pudieron obtener las sucursales.');
  }
};

export const listEmployeesController = async (req: AuthRequest, res: Response) => {
  try {
    return res.json(await listAttendanceEmployees(parseInput(employeesQuerySchema, req.query)));
  } catch (error) {
    return handleAttendanceError(res, error, 'No se pudieron obtener los colaboradores.');
  }
};

export const employeesSummaryController = async (req: AuthRequest, res: Response) => {
  try {
    const { branch_id } = parseInput(employeesSummaryQuerySchema, req.query);
    return res.json({ summary: await getEmployeesSummary(branch_id) });
  } catch (error) {
    return handleAttendanceError(res, error, 'No se pudo obtener el resumen.');
  }
};

export const getEmployeeController = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = parseInput(employeeIdParamsSchema, req.params);
    return res.json({ employee: await getAttendanceEmployee(id) });
  } catch (error) {
    return handleAttendanceError(res, error, 'No se pudo obtener el colaborador.');
  }
};

export const nextEmployeeNumberController = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = parseInput(employeeIdParamsSchema, req.params);
    const { branch_id } = parseInput(nextNumberQuerySchema, req.query);
    return res.json({ number: await getNextEmployeeNumber(id, branch_id) });
  } catch (error) {
    return handleAttendanceError(res, error, 'No se pudo generar el número de empleado.');
  }
};

export const updateEmployeeController = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = parseInput(employeeIdParamsSchema, req.params);
    const body = req.body as UpdateEmployeeProfileInput;
    if (body.curp !== undefined && !(await getUserPermissionCodes(req.user!.id)).has('ATTENDANCE.IDENTITY.MANAGE')) {
      return res.status(403).json({ message: 'No tienes permiso para capturar la CURP.' });
    }
    const employee = await updateAttendanceEmployee(id, body, req.user!.id);
    return res.json({ employee });
  } catch (error) {
    return handleAttendanceError(res, error, 'No se pudo actualizar el colaborador.');
  }
};

export const uploadFacePhotoController = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = parseInput(employeeIdParamsSchema, req.params);
    const file = (req as AuthRequest & { file?: Express.Multer.File }).file;
    if (!file) return res.status(400).json({ message: 'Adjunta la fotografía en el campo "photo".' });
    const { queued } = await saveEmployeeFacePhoto(id, file.buffer, req.user!.id);
    return res.status(201).json({ employee: await getAttendanceEmployee(id), queued });
  } catch (error) {
    return handleAttendanceError(res, error, 'No se pudo guardar la fotografía.');
  }
};

export const sendFacePhotoController = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = parseInput(employeeIdParamsSchema, req.params);
    const { queued } = await queueFacePhotoOrder(id, req.user!.id);
    return res.status(202).json({ queued, employee: await getAttendanceEmployee(id) });
  } catch (error) {
    return handleAttendanceError(res, error, 'No se pudo enviar la fotografía al reloj.');
  }
};

export const getFacePhotoController = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = parseInput(employeeIdParamsSchema, req.params);
    const photo = await getEmployeeFacePhoto(id);
    // Las miniaturas de la lista (thumb=1) se cargan solas; solo se registra a quien abre la ficha.
    if (req.query.thumb !== '1') audit(req, 'attendance_face_photo_viewed', { type: 'attendance_employee_profile', id, employeeId: id });
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(photo);
  } catch (error) {
    return handleAttendanceError(res, error, 'No se pudo obtener la fotografía.');
  }
};
