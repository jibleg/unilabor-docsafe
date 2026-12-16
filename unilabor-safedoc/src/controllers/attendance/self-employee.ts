import type { Request } from 'express';
import { AttendanceError } from '../../services/attendance/attendance-errors';
import { resolveEmployeeIdForUser } from '../../services/rh-supervision-signers.service';
import { userIdOf } from './vacation-http';

/** Colaborador de la sesion: las paginas «Mi…» nunca aceptan otra identidad. */
export const myEmployeeId = async (req: Request): Promise<number> => {
  const employeeId = await resolveEmployeeIdForUser(userIdOf(req));
  if (!employeeId) throw new AttendanceError('ATTENDANCE_FORBIDDEN', 'Tu usuario no esta vinculado a un expediente de colaborador.');
  return employeeId;
};
