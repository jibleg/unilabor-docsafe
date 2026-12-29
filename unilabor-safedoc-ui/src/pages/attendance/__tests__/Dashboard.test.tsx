import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { AttendanceDashboardPage } from '../AttendanceDashboardPage';
import { callsTo, emptyAll, emptyBodies, expectNoBrokenText, failAllReads, fx, httpError, installHarness, networkError, pending, renderPage, respond } from './harness';

vi.mock('../../../api/axios', async () => (await import('./harness')).axiosModule());
installHarness();

const PATH = '/attendance/dashboard';
const page = (qs = '') => renderPage(<AttendanceDashboardPage />, PATH + qs);

describe('Dashboard (Hoy en vivo)', () => {
  it('estado cargando muestra el esqueleto accesible', async () => {
    respond('GET', '/attendance/board/live', () => pending());
    await page();
    expect(screen.getByText('Cargando tablero en vivo')).toBeInTheDocument();
  });

  it('con datos reales renderiza sin textos rotos', async () => {
    await page();
    expect(await screen.findByRole('heading', { name: /Hoy en vivo/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Cargando tablero en vivo')).not.toBeInTheDocument());
    expectNoBrokenText();
  });

  it('estado vacio no truena', async () => {
    emptyAll(emptyBodies);
    await page();
    await waitFor(() => expect(screen.queryByText('Cargando tablero en vivo')).not.toBeInTheDocument());
    expectNoBrokenText();
  });

  it.each([
    ['500', () => httpError(500, { message: 'Falla interna' })],
    ['403', () => httpError(403, { message: 'Sin permiso' })],
    ['red caida', () => networkError()],
  ])('error %s muestra Reintentar y funciona', async (_n, mk) => {
    failAllReads(mk);
    await page();
    const retry = await screen.findByRole('button', { name: /Reintentar/ });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    respond('GET', '/attendance/board/live', () => ({ ...emptyBodies['^/attendance/board/live$'] as object }));
    fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByRole('button', { name: /Reintentar/ })).not.toBeInTheDocument());
  });

  it('cambiar fecha y sucursal dispara refetch con los params correctos', async () => {
    await page();
    await screen.findByRole('heading', { name: /Hoy en vivo/ });
    await waitFor(() => expect(callsTo('GET', '/attendance/board/live').length).toBe(1));
    fireEvent.change(screen.getByLabelText('Fecha'), { target: { value: '15/09/2026' } });
    await waitFor(() => expect(callsTo('GET', '/attendance/board/live').at(-1)?.params).toEqual({ date: '2026-09-15' }));
    await waitFor(() => expect(screen.getAllByRole('option', { name: /UNILABOR CENTRO/ }).length).toBeGreaterThan(0));
    fireEvent.change(screen.getByLabelText('Sucursal'), { target: { value: '1' } });
    await waitFor(() => expect(callsTo('GET', '/attendance/board/live').at(-1)?.params).toEqual({ date: '2026-09-15', branch_id: '1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Día anterior' }));
    await waitFor(() => expect(callsTo('GET', '/attendance/board/live').at(-1)?.params?.date).toBe('2026-09-14'));
    expect(screen.getByTestId('location').textContent).toContain('date=2026-09-14');
  });

  it('el intervalo de 60 s solo corre si la fecha es hoy y se limpia al desmontar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const view = await page();
    await vi.waitFor(() => expect(callsTo('GET', '/attendance/board/live').length).toBe(1));
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(callsTo('GET', '/attendance/board/live').length).toBe(2);
    view.unmount();
    await act(async () => { await vi.advanceTimersByTimeAsync(180_000); });
    expect(callsTo('GET', '/attendance/board/live').length).toBe(2);
  });

  it('en una fecha pasada no hay refresco automatico', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await page('?date=2026-09-01');
    await vi.waitFor(() => expect(callsTo('GET', '/attendance/board/live').length).toBe(1));
    await act(async () => { await vi.advanceTimersByTimeAsync(180_000); });
    expect(callsTo('GET', '/attendance/board/live').length).toBe(1);
  });

  it('un refresco automatico fallido no tapa el tablero cargado', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await page();
    await vi.waitFor(() => expect(callsTo('GET', '/attendance/board/live').length).toBe(1));
    await vi.waitFor(() => expect(screen.queryByText('Cargando tablero en vivo')).not.toBeInTheDocument());
    respond('GET', '/attendance/board/live', () => { throw networkError(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('clic en un colaborador abre sus checadas del dia y permite pasar al siguiente y al anterior', async () => {
    const punches = fx<{ data: Array<Record<string, unknown>> }>('punches');
    const base = punches.data[1]!;
    respond('GET', '/attendance/punches', (c: { params?: Record<string, unknown> }) => ({
      ...punches,
      data: c.params?.employee_id === '3'
        ? [{ ...base, id: 3, punch_type: null, punched_at: '2026-10-12T22:00:00.000Z' }, { ...base, id: 2, punch_type: 'out', punched_at: '2026-10-12T21:00:00.000Z' }, { ...base, id: 1, punched_at: '2026-10-12T18:01:42.000Z' }]
        : [],
    }));
    await page('?date=2026-10-12');
    fireEvent.click(await screen.findByRole('button', { name: 'Ana Torres Ruiz' }));
    const dialog = await screen.findByRole('dialog', { name: 'Ana Torres Ruiz' });
    const rows = within(await within(dialog).findByRole('list', { name: 'Checadas del día' })).getAllByRole('listitem');
    expect(rows.map((row) => /Entrada|Salida|Checada/.exec(row.textContent ?? '')?.[0])).toEqual(['Entrada', 'Salida', 'Checada']);
    expect(callsTo('GET', '/attendance/punches').at(-1)?.params).toMatchObject({ from: '2026-10-12', to: '2026-10-12', employee_id: '3' });
    expect(screen.getByRole('button', { name: 'Anterior colaborador' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Siguiente colaborador' }));
    expect(await screen.findByRole('dialog', { name: 'Beto Salas Mora' })).toBeInTheDocument();
    expect(await screen.findByText('Sin checadas este día.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Siguiente colaborador' }));
    expect(screen.getByRole('button', { name: 'Siguiente colaborador' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Anterior colaborador' }));
    expect(await screen.findByRole('dialog', { name: 'Beto Salas Mora' })).toBeInTheDocument();
    await screen.findByText('Sin checadas este día.');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('«En línea» abre el portal del reloj en otra pestaña; con varios relojes hay un enlace por reloj', async () => {
    const board = fx('board-live');
    board.devices[0].agent.online = true;
    respond('GET', '/attendance/board/live', () => board);
    const overview = fx('devices-overview');
    const branch = overview.branches.find((b: { branch_id: number }) => b.branch_id === 1);
    const base = { ...branch.terminals[0], is_active: true };
    branch.terminals = [{ ...base, id: 1, name: 'Reloj A', local_ip: '192.168.1.50' }, { ...base, id: 2, name: 'Sin IP', local_ip: null }];
    respond('GET', '/attendance/devices/overview', () => overview);
    const view = await page();
    const link = await screen.findByRole('link', { name: /^En línea: abrir el portal de Reloj A/ });
    expect(link).toHaveAttribute('href', 'http://192.168.1.50');
    expect(link).toHaveAttribute('target', '_blank');
    view.unmount();

    branch.terminals[1].local_ip = '192.168.1.51';
    await page();
    expect(await screen.findByRole('link', { name: /^Sin IP: abrir/ })).toHaveAttribute('href', 'http://192.168.1.51');
    expect(screen.queryByRole('link', { name: /^En línea/ })).not.toBeInTheDocument();
  });
});
