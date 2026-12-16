import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { AttendanceLaborRecordPage } from '../AttendanceLaborRecordPage';
import { previousMonth } from '../../../components/attendance/labor-record/recordHelpers';
import { callsTo, expectNoBrokenText, httpError, installHarness, renderPage, respond } from './harness';

vi.mock('../../../api/axios', async () => (await import('./harness')).axiosModule());
vi.mock('../../../utils/notify', async () => (await import('./harness')).notifyModule());
installHarness();

const EMPLOYER = { id: 1, person_type: 'company', legal_name: 'Laboratorio SA', tax_id: 'ABC010101AB1', employer_registration: 'Y1234567890', is_active: true, employee_count: 2 };
const RECORD = {
  id: 7, folio: 'RJ-2027-00001', employer_name: 'Laboratorio SA', period_from: '2027-01-01', period_to: '2027-01-31', branch_name: null,
  employee_name: null, people_count: 2, day_count: 62, created_at: '2027-02-01T16:00:00.000Z', created_by_name: 'RH',
};
const PATH = '/attendance/labor-record';

describe('Registro de jornada', () => {
  it('muestra lo que falta, emite y ofrece los tres formatos', async () => {
    respond('GET', '/attendance/employers', () => ({ employers: [EMPLOYER] }));
    respond('GET', '/attendance/labor-record/preview', () => ({
      people: 2, days: 62, worked_hours: 320.5, overtime_hours: 4, notices: [{ code: 'missing_curp', count: 1, names: ['ANA PRUEBA'] }],
    }));
    respond('POST', '/attendance/labor-record/exports', () => ({ record: RECORD }));
    respond('GET', '/attendance/labor-record/exports/7/csv', () => new Blob(['x']));
    await renderPage(<AttendanceLaborRecordPage />, PATH);
    expect(await screen.findByText('1 sin CURP')).toBeInTheDocument();
    expect(screen.getByText('ANA PRUEBA')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Emitir documento' }));
    expect(await screen.findByText('RJ-2027-00001')).toBeInTheDocument();
    expect(callsTo('POST', '/attendance/labor-record/exports')[0]!.data).toMatchObject({ employer_id: 1 });
    fireEvent.click(screen.getByRole('button', { name: 'Descargar RJ-2027-00001 en CSV' }));
    await waitFor(() => expect(callsTo('GET', '/attendance/labor-record/exports/7/csv')).toHaveLength(1));
    expectNoBrokenText();
  });

  it('sin patrones explica qué hacer y un error de carga permite reintentar', async () => {
    respond('GET', '/attendance/employers', () => { throw httpError(500); });
    await renderPage(<AttendanceLaborRecordPage />, PATH);
    const retry = await screen.findByRole('button', { name: 'Reintentar' });
    respond('GET', '/attendance/employers', () => ({ employers: [] }));
    fireEvent.click(retry);
    expect(await screen.findByText(/Registra primero los patrones/)).toBeInTheDocument();
  });

  it('lista los emitidos y avisa si un archivo fue alterado', async () => {
    respond('GET', '/attendance/labor-record/exports', () => ({ data: [RECORD], pagination: { page: 1, limit: 30, total: 1, totalPages: 1 } }));
    respond('POST', '/attendance/labor-record/verify', () => ({ status: 'altered', format: null, record: RECORD }));
    await renderPage(<AttendanceLaborRecordPage />, `${PATH}?tab=issued`, PATH);
    expect(await screen.findByText('RJ-2027-00001')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Verificar archivo' }));
    const drawer = await screen.findByRole('dialog', { name: 'Verificar archivo' });
    fireEvent.change(within(drawer).getByLabelText('Archivo por verificar'), { target: { files: [new File(['x'], 'a.pdf')] } });
    expect(await within(drawer).findByText('Archivo alterado')).toBeInTheDocument();
  });

  it('propone el mes anterior completo', () => {
    expect(previousMonth('2027-01-05')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(previousMonth('2028-03-31')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });
});
