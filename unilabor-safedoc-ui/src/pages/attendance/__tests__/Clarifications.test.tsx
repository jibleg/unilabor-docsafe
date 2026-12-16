import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MyAttendancePage } from '../../MyAttendancePage';
import { AttendanceIncidentsPage } from '../AttendanceIncidentsPage';
import { daysLeftText, monthWeeks, suggestKind } from '../../../components/attendance/clarifications/clarificationHelpers';
import { addDaysIso, formatDate, todayIso } from '../../../components/attendance/shared/format';
import { ATTENDANCE_READONLY, callsTo, expectNoBrokenText, httpError, installHarness, renderPage, respond, setAuth } from './harness';

vi.mock('../../../api/axios', async () => (await import('./harness')).axiosModule());
vi.mock('../../../utils/notify', async () => (await import('./harness')).notifyModule());
installHarness();

const TODAY = todayIso();
const MONTH = TODAY.slice(0, 7);
const DAY = `${MONTH}-01` === TODAY ? TODAY : addDaysIso(TODAY, -1);
const RESULT = {
  work_date: DAY, expected_start_time: '09:00', expected_end_time: '18:00', clock_in_at: `${DAY}T15:00:00.000Z`, clock_out_at: null, day_result: 'absent',
  reason: 'missing_exit', incident_name: null, late_minutes: 0, worked_hours: null, ordinary_hours: null, overtime_hours: 0, unauthorized_hours: 0,
  break_minutes: null, has_pending_review: false,
};
const PUNCH = { id: 1, punch_type: null, punched_at: `${DAY}T15:00:00.000Z`, source: 'terminal', verification_method: 'face', review_status: 'none', manual_justification: null };
const ITEM = {
  id: 5, employee: { id: 3, full_name: 'ANA PRUEBA', branch_name: 'CIDE' }, work_date: DAY, kind: 'missing_out', requested_in: null, requested_out: '18:05',
  comment: 'Se fue la luz', deadline: '2027-12-01', file_name: null, status: 'pending', response: null, resolved_by_name: null, resolved_at: null,
  incident_name: null, punches_created: 0, created_at: `${TODAY}T15:00:00.000Z`,
};
const month = (over: object = {}) => ({
  today: addDaysIso(DAY, 1), month: MONTH, first_month: '2026-01', profile: { full_name: 'ANA PRUEBA', position: 'Químico', branch_name: 'CIDE', enabled: true },
  clarification_rule: { days: 15, day_type: 'business' }, summary: { worked_days: 0, ordinary_hours: 0, overtime_hours: 0, absences: 1, late: 0, pending_clarifications: 0 },
  days: [{ ...RESULT, deadline: '2027-12-01', days_left: 14 }], clarifications: [], ...over,
});

describe('Mi asistencia', () => {
  it('muestra el mes, abre el día y envía la aclaración con la hora', async () => {
    respond('GET', '/my/attendance', () => month());
    respond('GET', `/my/attendance/days/${DAY}`, () => ({ result: RESULT, punches: [PUNCH], versions: [], deadline: '2027-12-01', days_left: 14 }));
    respond('POST', '/my/attendance/clarifications', () => ({ clarification: ITEM }));
    await renderPage(<MyAttendancePage />, '/rh/my-attendance');
    expect(await screen.findByRole('heading', { name: 'ANA PRUEBA' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: `${formatDate(DAY)}, Falta` }));
    const drawer = await screen.findByRole('dialog');
    fireEvent.click(await within(drawer).findByRole('button', { name: 'Pedir aclaración' }));
    expect(within(drawer).getByLabelText('¿Qué ocurrió?')).toHaveValue('missing_out');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Enviar' }));
    expect(await within(drawer).findByRole('alert')).toHaveTextContent('hora de salida');
    fireEvent.change(within(drawer).getByLabelText('Salida correcta'), { target: { value: '18:05' } });
    fireEvent.change(within(drawer).getByLabelText('Comentario'), { target: { value: 'Se fue la luz' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(callsTo('POST', '/my/attendance/clarifications')).toHaveLength(1));
    const form = callsTo('POST', '/my/attendance/clarifications')[0]!.data as FormData;
    expect(Object.fromEntries(form.entries())).toMatchObject({ work_date: DAY, kind: 'missing_out', requested_out: '18:05', requested_in: '' });
    expectNoBrokenText();
  });

  it('con el plazo vencido no deja pedirla; un error de carga permite reintentar', async () => {
    respond('GET', '/my/attendance', () => { throw httpError(500, { message: 'Falla' }); });
    await renderPage(<MyAttendancePage />, '/rh/my-attendance');
    const retry = await screen.findByRole('button', { name: 'Reintentar' });
    respond('GET', '/my/attendance', () => month());
    respond('GET', `/my/attendance/days/${DAY}`, () => ({ result: RESULT, punches: [], versions: [], deadline: '2026-01-20', days_left: null }));
    fireEvent.click(retry);
    fireEvent.click(await screen.findByRole('button', { name: `${formatDate(DAY)}, Falta` }));
    expect(await screen.findByText(/venció el/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pedir aclaración' })).not.toBeInTheDocument();
  });
});

describe('Incidencias · Aclaraciones', () => {
  const setup = () => {
    respond('GET', '/attendance/clarifications/pending-count', () => ({ pending: 1 }));
    respond('GET', '/attendance/clarifications', () => ({ data: [ITEM], pagination: { page: 1, limit: 30, total: 1, totalPages: 1 }, pending: 1 }));
    respond('GET', '/attendance/clarifications/5', () => ({
      clarification: ITEM, day: { result: RESULT, punches: [PUNCH], versions: [] }, suggested_punches: [{ punch_type: 'out', date: DAY, time: '18:05' }],
    }));
    return renderPage(<AttendanceIncidentsPage />, '/attendance/incidents?tab=clarifications', '/attendance/incidents');
  };

  it('acepta con la checada sugerida y exige motivo para rechazar', async () => {
    respond('POST', '/attendance/clarifications/5/accept', () => ({ clarification: ITEM, warnings: [] }));
    await setup();
    expect(await screen.findByRole('tab', { name: /Aclaraciones\s*1/ })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'ANA PRUEBA' }));
    const drawer = await screen.findByRole('dialog', { name: 'Aclaración' });
    fireEvent.click(await within(drawer).findByRole('button', { name: 'Rechazar' }));
    expect(await within(drawer).findByRole('alert')).toHaveTextContent('escribe el motivo');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Aceptar' }));
    await waitFor(() => expect(callsTo('POST', '/attendance/clarifications/5/accept')).toHaveLength(1));
    expect(callsTo('POST', '/attendance/clarifications/5/accept')[0]!.data).toEqual({ punches: [{ punch_type: 'out', date: DAY, time: '18:05' }] });
  });

  it('sin permiso de autorizar solo se consulta', async () => {
    setAuth(ATTENDANCE_READONLY);
    await setup();
    fireEvent.click(await screen.findByRole('button', { name: 'ANA PRUEBA' }));
    const drawer = await screen.findByRole('dialog', { name: 'Aclaración' });
    expect(await within(drawer).findByText('Se fue la luz')).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Aceptar' })).not.toBeInTheDocument();
  });
});

describe('ayudantes', () => {
  it('arma semanas de lunes a domingo', () => {
    const weeks = monthWeeks('2027-01');
    expect(weeks[0]).toEqual([null, null, null, null, '2027-01-01', '2027-01-02', '2027-01-03']);
    expect(weeks.at(-1)!.at(-1)).toBe('2027-01-31');
  });
  it('textos y motivo sugerido', () => {
    expect(daysLeftText(0, 'business')).toBe('vence hoy');
    expect(daysLeftText(1, 'calendar')).toBe('queda 1 día');
    expect(daysLeftText(3, 'business')).toBe('quedan 3 días hábiles');
    expect(suggestKind(null, [])).toBe('absence');
  });
});
