import { describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { callsTo, fx, installHarness, respond, setAuth } from './harness';

vi.mock('../../../api/axios', async () => (await import('./harness')).axiosModule());

import { AttendanceDaysPage } from '../AttendanceDaysPage';
import { renderPage } from './harness';

installHarness();

const withSurplus = () => {
  const body = fx('days');
  Object.assign(body.data[0], { ordinary_hours: 7.5, overtime_hours: 0, unauthorized_hours: 2, unauthorized_notice: true, versions: 2 });
  body.summary.unauthorized = 1;
  return body;
};

describe('Días: horas extra e historial', () => {
  it('autoriza el excedente con motivo', async () => {
    const body = withSurplus();
    const day = body.data[0];
    respond('GET', '/attendance/days', body);
    respond('POST', /authorize-overtime$/, { incident: {} });
    await renderPage(<AttendanceDaysPage />, '/attendance/days');
    const user = userEvent.setup();
    expect(await screen.findByText('+2.0 h sin autorizar')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: `Autorizar extra ${day.employee.full_name} ${day.work_date}` }));
    const drawer = within(await screen.findByRole('dialog', { name: 'Autorizar extra' }));
    await user.clear(drawer.getByLabelText('Horas por autorizar'));
    await user.type(drawer.getByLabelText('Horas por autorizar'), '3');
    await user.type(drawer.getByLabelText('Motivo'), 'Inventario');
    // El navegador frena el envío por el máximo; se corrige y se envía.
    await user.clear(drawer.getByLabelText('Horas por autorizar'));
    await user.type(drawer.getByLabelText('Horas por autorizar'), '1.5');
    await user.click(drawer.getByRole('button', { name: 'Autorizar' }));
    await waitFor(() => expect(callsTo('POST', `/attendance/days/${day.employee.id}/${day.work_date}/authorize-overtime`)).toHaveLength(1));
    expect(callsTo('POST', /authorize-overtime$/)[0]!.data).toEqual({ hours: 1.5, reason: 'Inventario' });
  });

  it('el historial muestra qué cambió, quién y por qué', async () => {
    const body = withSurplus();
    const day = body.data[0];
    const snapshot = {
      day_result: 'present', reason: 'on_time', expected_start: '09:00', expected_end: '18:00', clock_in_at: null, clock_out_at: null, late_minutes: 0,
      early_departure_minutes: 0, ordinary_hours: 8, overtime_hours: 0, unauthorized_hours: 2, break_minutes: 60, late_accumulation: false, pending_review: false,
    };
    respond('GET', '/attendance/days', body);
    respond('GET', /\/versions$/, { versions: [
      { version: 2, snapshot: { ...snapshot, overtime_hours: 2, unauthorized_hours: 0 }, cause: 'incident', note: 'Inventario', created_at: '2026-12-02T10:00:00Z', created_by_name: 'RH Prueba', incident_name: null },
      { version: 1, snapshot, cause: 'nightly', note: null, created_at: '2026-12-01T10:00:00Z', created_by_name: null, incident_name: null },
    ] });
    setAuth(['ATTENDANCE.RECORDS.READ']);
    await renderPage(<AttendanceDaysPage />, '/attendance/days');
    await userEvent.setup().click(await screen.findByRole('button', { name: `Historial ${day.employee.full_name} ${day.work_date}` }));
    const drawer = within(await screen.findByRole('dialog', { name: 'Historial' }));
    expect(await drawer.findByText('Incidencia · RH Prueba · Inventario')).toBeInTheDocument();
    const [latest] = drawer.getAllByRole('listitem');
    expect(within(latest!).getAllByRole('term').map((node) => node.textContent)).toEqual(['Extra', 'Sin autorizar']);
    expect(screen.queryByRole('button', { name: /^Autorizar extra/ })).not.toBeInTheDocument();
  });

  it('lista las semanas que rebasan el límite', async () => {
    respond('GET', '/attendance/days/weekly-limit', { weeks: [{ week_start: '2027-01-04', employee: { id: 1, full_name: 'Ana Prueba', branch_name: 'Centro' }, hours: 50, limit: 46 }] });
    await renderPage(<AttendanceDaysPage />, '/attendance/days');
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Límite semanal' }));
    expect(await screen.findByText('Ana Prueba')).toBeInTheDocument();
    expect(screen.getByText('de 46')).toBeInTheDocument();
  });
});
