import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as service from '../api/service';
import { activityModule, activityText, groupByDay } from '../components/admin/audit/auditModel';
import type { AuditActivity } from '../types/models';
import { isoToDisplay, todayIsoDate } from '../utils/dateInput';
import { AuditPage } from './AuditPage';
import { RhAuditPage } from './RhAuditPage';

vi.mock('../api/service', async (original) => ({ ...(await original<object>()), listAuditActivity: vi.fn(), listAuditPeople: vi.fn(), listEmployees: vi.fn() }));
const api = vi.mocked(service);

const log = (id: number, accessed_at: string, action: string): AuditActivity => ({
  id, accessed_at, action, module_code: null, ip_address: '10.0.0.1', user_id: 'u1', full_name: 'Ana Uno', email: 'ana@x.mx', subject: null, employee_name: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  api.listAuditPeople.mockResolvedValue([{ id: 'u1', full_name: 'Ana Uno', email: 'ana@x.mx', is_active: true }]);
  api.listAuditActivity.mockResolvedValue({ data: [log(1, '2026-12-15T16:52:09Z', 'LOGIN')], pagination: { page: 1, limit: 30, total: 61, totalPages: 3 } });
});

describe('AuditPage', () => {
  const today = todayIsoDate();

  it('abre con el día de hoy y todos los colaboradores', async () => {
    render(<AuditPage />);
    expect(await screen.findByText('Inició sesión')).toBeInTheDocument();
    expect(api.listAuditActivity).toHaveBeenCalledExactlyOnceWith({ from: today, to: today, user_id: undefined, employee_id: undefined, module_code: undefined, page: 1, limit: 30 });
    expect(screen.queryByText('Expediente de')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Desde' })).toHaveValue(isoToDisplay(today));
    expect(screen.getByRole('textbox', { name: 'Hasta' })).toHaveValue(isoToDisplay(today));
    expect(screen.getByRole('button', { name: 'Restablecer' })).toBeDisabled();
  });

  it('cambiar un filtro regresa a la primera página y «Restablecer» restaura todo', async () => {
    render(<AuditPage />);
    await userEvent.click(await screen.findByRole('button', { name: /Siguiente/ }));
    await waitFor(() => expect(api.listAuditActivity).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })));

    const from = screen.getByRole('textbox', { name: 'Desde' });
    await userEvent.clear(from);
    await userEvent.type(from, '01012026');
    await waitFor(() => expect(api.listAuditActivity).toHaveBeenLastCalledWith(expect.objectContaining({ from: '2026-01-01', to: today, page: 1 })));

    await userEvent.click(screen.getByRole('button', { name: 'Restablecer' }));
    await waitFor(() => expect(api.listAuditActivity).toHaveBeenLastCalledWith(expect.objectContaining({ from: today, to: today, page: 1 })));
  });

  it('filtra por colaborador', async () => {
    render(<AuditPage />);
    await screen.findByText('Inició sesión');
    await userEvent.click(screen.getByRole('button', { name: /Todos/ }));
    await userEvent.click(screen.getAllByRole('button', { name: /Ana Uno/ }).at(-1)!);
    await waitFor(() => expect(api.listAuditActivity).toHaveBeenLastCalledWith(expect.objectContaining({ user_id: 'u1' })));
  });
});

describe('RhAuditPage', () => {
  it('abre con hoy, solo movimientos de RH, y filtra por expediente', async () => {
    const today = todayIsoDate();
    api.listEmployees.mockResolvedValue([{ id: 7, full_name: 'Beto Dos', employee_code: 'E7' }] as never);
    render(<RhAuditPage />);
    await screen.findByText('Inició sesión');
    expect(api.listAuditPeople).toHaveBeenCalledWith('RH');
    expect(api.listAuditActivity).toHaveBeenCalledExactlyOnceWith({ from: today, to: today, user_id: undefined, employee_id: undefined, module_code: 'RH', page: 1, limit: 30 });
    await userEvent.click(screen.getAllByRole('button', { name: /Todos/ })[1]!);
    await userEvent.click(screen.getByRole('button', { name: /Beto Dos/ }));
    await waitFor(() => expect(api.listAuditActivity).toHaveBeenLastCalledWith(expect.objectContaining({ employee_id: 7, module_code: 'RH' })));
  });
});

describe('auditModel', () => {
  it('traduce los códigos a frases, también los que no conoce', () => {
    expect(activityText('RH_DOCUMENT_VIEW:846')).toBe('Consultó un documento del expediente');
    expect(activityText('HELPDESK_ASSET_DOCUMENT_UPLOAD:3')).toBe('Subió un documento de activo');
    expect(activityText('RH_ASSIGNMENT_LETTER_SENT_TO_SIGNATURE')).toBe('Envió a firma una carta de asignación de puesto');
    expect(activityText('analytical_closure_signed')).toBe('Firmó un cierre mensual');
    expect(activityText('ALGO_NUEVO')).toBe('Algo nuevo');
  });

  it('deduce el módulo cuando no viene guardado', () => {
    expect(activityModule({ action: 'LOGIN', module_code: 'QUALITY' })).toBe('ADMIN');
    expect(activityModule({ action: 'CLIENT_DOCUMENT_VIEW:1', module_code: null })).toBe('PROVIDERS');
    expect(activityModule({ action: 'VIEW', module_code: null })).toBe('QUALITY');
  });

  it('agrupa por día de México, no por UTC', () => {
    const groups = groupByDay([log(1, '2026-12-15T05:30:00Z', 'LOGIN'), log(2, '2026-12-15T07:00:00Z', 'LOGIN')]);
    expect(groups).toHaveLength(2);
    expect(groups[0]![0]).toMatch(/^Lunes.*14 de diciembre/);
  });
});
