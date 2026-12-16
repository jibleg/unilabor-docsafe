import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { AttendancePunchesPage } from '../AttendancePunchesPage';
import { ATTENDANCE_READONLY, callsTo, expectNoBrokenText, fx, installHarness, renderPage, respond, setAuth } from './harness';

vi.mock('../../../api/axios', async () => (await import('./harness')).axiosModule());
vi.mock('../../../utils/notify', async () => (await import('./harness')).notifyModule());
installHarness();

const page = () => renderPage(<AttendancePunchesPage />, '/attendance/punches');

describe('Checadas · contingencia', () => {
  it('captura a varias personas con motivo y hoja firmada', async () => {
    respond('GET', '/attendance/contingencies/roster', () => ({ branch: 'Centro', people: [{ id: 7, full_name: 'Ana', number: '010007' }, { id: 8, full_name: 'Beto', number: null }] }));
    respond('POST', '/attendance/contingencies', () => ({ id: 1, people: 1, punches: 2, recalculated: true }));
    await page();
    fireEvent.click(await screen.findByRole('button', { name: 'Contingencia' }));
    const drawer = await screen.findByRole('dialog', { name: 'Contingencia' });
    await waitFor(() => expect(within(drawer).getByLabelText('Sucursal').querySelectorAll('option').length).toBeGreaterThan(1));
    fireEvent.change(within(drawer).getByLabelText('Sucursal'), { target: { value: '1' } });
    fireEvent.change(await within(drawer).findByLabelText('Entrada de Ana'), { target: { value: '09:00' } });
    fireEvent.change(within(drawer).getByLabelText('Salida de Ana'), { target: { value: '18:00' } });
    fireEvent.change(within(drawer).getByLabelText('Motivo'), { target: { value: 'Corte de luz' } });
    expect(within(drawer).getByText(/1 persona con horas/)).toBeInTheDocument();
    expectNoBrokenText();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Guardar' }));
    expect(await within(drawer).findByRole('alert')).toHaveTextContent('Indica la fecha');
    expect(callsTo('POST', '/attendance/contingencies')).toHaveLength(0);
  });

  it('la tabla abre la hoja firmada', async () => {
    const list = fx('punches');
    respond('GET', '/attendance/punches', () => ({ ...list, data: [{ ...list.data[0], source: 'contingency', contingency_id: 5, verification_method: 'manual', terminal: null }] }));
    respond('GET', '/attendance/contingencies/5/file', () => new Blob(['x']));
    await page();
    fireEvent.click(await screen.findByRole('button', { name: 'Ver hoja' }));
    await waitFor(() => expect(callsTo('GET', '/attendance/contingencies/5/file')).toHaveLength(1));
  });

  it('sin permiso no se ofrece', async () => {
    setAuth(ATTENDANCE_READONLY);
    await page();
    await screen.findByRole('heading', { name: 'Checadas' });
    expect(screen.queryByRole('button', { name: 'Contingencia' })).not.toBeInTheDocument();
  });
});
