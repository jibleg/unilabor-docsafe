import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { AttendanceEmployeeDetailPage } from '../AttendanceEmployeeDetailPage';
import { AttendanceEmployeesPage } from '../AttendanceEmployeesPage';
import { AttendanceSettingsPage } from '../AttendanceSettingsPage';
import { callsTo, expectNoBrokenText, fx, installHarness, renderPage, respond } from './harness';

vi.mock('../../../api/axios', async () => (await import('./harness')).axiosModule());
vi.mock('../../../utils/notify', async () => (await import('./harness')).notifyModule());
installHarness();

const row = (employee_id: number, full_name: string, state: string) => ({
  employee_id, full_name, branch_name: 'UNILABOR CENTRO', terminated_on: '2026-11-01', due_on: '2026-12-01', state,
  deleted_at: state === 'deleted' ? '2026-12-05T18:00:00.000Z' : null, deleted_by_name: state === 'deleted' ? 'RH' : null,
});
const SETTING = {
  key: 'biometric_deletion_days', label: 'Eliminar biométricos tras la baja', description: 'x', group: 'retention', type: 'integer', unit: 'días',
  options: null, min: 0, max: 365, default_value: 30, value: 30, is_modified: false,
};

describe('Parametros · Conservacion', () => {
  it('solo deja eliminar con el plazo cumplido y pide motivo', async () => {
    respond('GET', '/attendance/retention', () => ({ deletion_days: 30, rows: [row(1, 'Ana', 'due'), row(2, 'Beto', 'waiting'), row(3, 'Carla', 'on_device'), row(4, 'Dora', 'deleted')] }));
    respond('GET', '/attendance/settings', () => ({ settings: [SETTING] }));
    respond('POST', '/attendance/retention/1/delete-biometrics', () => ({ row: row(1, 'Ana', 'deleted') }));
    await renderPage(<AttendanceSettingsPage />, '/attendance/settings?tab=retention', '/attendance/settings');
    expect(await screen.findByText('30 días')).toBeInTheDocument();
    expect(screen.getByText('Por retirar del reloj')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Eliminar biométricos de/ })).toHaveLength(1);
    expectNoBrokenText();
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar biométricos de Ana' }));
    const drawer = await screen.findByRole('dialog', { name: 'Eliminar biométricos' });
    fireEvent.change(within(drawer).getByLabelText('Motivo'), { target: { value: ' ' } });
    expect(within(drawer).getByRole('button', { name: 'Eliminar' })).toBeDisabled();
    fireEvent.change(within(drawer).getByLabelText('Motivo'), { target: { value: 'Plazo cumplido' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Eliminar' }));
    await waitFor(() => expect(callsTo('POST', '/attendance/retention/1/delete-biometrics')[0]?.data).toEqual({ reason: 'Plazo cumplido' }));
    await waitFor(() => expect(callsTo('GET', '/attendance/retention')).toHaveLength(2));
  });
});

describe('Colaboradores · aviso de privacidad', () => {
  it('el chip filtra a quien no ha firmado', async () => {
    await renderPage(<AttendanceEmployeesPage />, '/attendance/employees');
    const chips = await screen.findByRole('group', { name: 'Resumen de colaboradores' });
    fireEvent.click(await within(chips).findByRole('button', { name: /Sin aviso firmado/ }));
    await waitFor(() => expect(callsTo('GET', '/attendance/employees').at(-1)?.params).toMatchObject({ without_notice: 'true' }));
  });

  it('la ficha muestra si firmo', async () => {
    const detail = fx<{ employee: object }>('employee-detail').employee;
    respond('GET', /^\/attendance\/employees\/3$/, () => ({ employee: { ...detail, privacy_notice: { version: 2, signed_at: null } } }));
    await renderPage(<AttendanceEmployeeDetailPage />, '/attendance/employees/3', '/attendance/employees/:id');
    expect(await screen.findByText('Aviso de privacidad')).toBeInTheDocument();
    expect(screen.getByText('Sin firmar')).toBeInTheDocument();
  });
});

describe('Ficha · retiro del consentimiento biometrico', () => {
  const detail = () => fx<{ employee: object }>('employee-detail').employee;

  it('pide motivo, avisa lo que elimina y deja la ficha sin capturas', async () => {
    const withdrawn = { ...detail(), biometrics_withdrawn_at: '2027-01-05T18:00:00Z', has_face_photo: false, device_branches: [] };
    respond('GET', /^\/attendance\/employees\/3$/, () => ({ employee: detail() }));
    respond('POST', '/attendance/employees/3/withdraw-consent', () => ({ employee: withdrawn }));
    await renderPage(<AttendanceEmployeeDetailPage />, '/attendance/employees/3', '/attendance/employees/:id');
    expect(await screen.findByText('Métodos para checar')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retirar consentimiento biométrico' }));
    const drawer = await screen.findByRole('dialog', { name: 'Retirar consentimiento biométrico' });
    expect(within(drawer).getByText('No se puede deshacer.')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Registrar retiro' })).toBeDisabled();
    fireEvent.change(within(drawer).getByLabelText('Motivo'), { target: { value: 'Solicitud por escrito' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Registrar retiro' }));
    expect(await screen.findByText(/Retiró su consentimiento biométrico el/)).toBeInTheDocument();
    expect(callsTo('POST', '/attendance/employees/3/withdraw-consent')[0].data).toEqual({ reason: 'Solicitud por escrito' });
    expect(screen.getByText('Retirado')).toBeInTheDocument();
    expect(screen.queryByText('Métodos para checar')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Capturar rostro' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retirar consentimiento biométrico' })).not.toBeInTheDocument();
  });
});
