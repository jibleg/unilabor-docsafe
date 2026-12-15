import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { batchSignFromInbox, listAllPendingBySigner } from '../../../api/service.api-signature-inbox';
import { notifyWarning } from '../../../utils/notify';
import type { SignatureInboxEntry, SupervisionPendingRow } from '../../../types/models';
import { AllPendingBySigner } from '../phase7-signature/AllPendingBySigner';
import { BatchSignPanel } from '../phase7-signature/BatchSignPanel';
import { SupervisionPendingTable } from '../supervision/SupervisionPendingTable';

vi.mock('../../../api/service.api-signature-inbox', async (original) => ({
  ...(await original<object>()),
  batchSignFromInbox: vi.fn(async () => ({})),
  listAllPendingBySigner: vi.fn(),
}));
vi.mock('../../../utils/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn(), notifyWarning: vi.fn() }));
vi.mock('../supervision/useEmployeeOptions', () => ({ useEmployeeOptions: () => [] }));
vi.mock('../../helpdesk/SignaturePad', () => ({
  SignaturePad: ({ onChange }: { onChange: (value: string) => void }) => <button onClick={() => onChange('data:firma')}>trazar</button>,
}));

const entry = (id: number) =>
  ({ kind: 'SUPERVISION', id, folio: `F-${id}`, form_code: 'ANA-REG-060', title: 'Lista', employee_name: `Persona ${id}`, position_code: 'P', position_name: 'Puesto', detail: null, pending_roles_label: 'Supervisor' }) as unknown as SignatureInboxEntry;

beforeEach(() => vi.clearAllMocks());

describe('aceptación antes de firmar en lote', () => {
  it('sin activar el interruptor no firma y avisa; activándolo, sí', async () => {
    const { container } = render(<BatchSignPanel entries={[entry(1)]} onBusyChange={vi.fn()} onSigned={vi.fn()} />);
    const accept = screen.getByRole('switch', { name: /Revisé los 1 registros/ });
    expect(accept).not.toBeChecked();
    fireEvent.click(screen.getByText('trazar'));
    const buttons = container.querySelectorAll('button');
    const sign = buttons[buttons.length - 1];
    fireEvent.click(sign);
    expect(notifyWarning).toHaveBeenCalledWith('Confirma que revisaste los registros seleccionados.');
    expect(batchSignFromInbox).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText(/Revisé los 1 registros/));
    expect(accept).toBeChecked();
    fireEvent.click(sign);
    await waitFor(() => expect(batchSignFromInbox).toHaveBeenCalledTimes(1));
  });
});

describe('selección de filas', () => {
  it('pendientes por firmante: elegir una fila no abre el registro y «todos» refleja la selección', async () => {
    vi.mocked(listAllPendingBySigner).mockResolvedValue([
      { signer: { employee_id: 9, full_name: 'Firmante Uno', employee_code: 'E9', is_active: true }, pending: [entry(1), entry(2)] },
    ] as never);
    const onOpenOne = vi.fn();
    render(<AllPendingBySigner kindFilter="ALL" reloadKey={0} onOpenOne={onOpenOne} onOpenBatch={vi.fn()} />);
    const all = await screen.findByRole('switch', { name: 'Seleccionar todos los pendientes de Firmante Uno' });
    fireEvent.click(screen.getByRole('switch', { name: 'Seleccionar F-1' }));
    expect(onOpenOne).not.toHaveBeenCalled();
    expect(all).not.toBeChecked();
    fireEvent.click(screen.getByRole('switch', { name: 'Seleccionar F-2' }));
    expect(all).toBeChecked();
    fireEvent.click(all);
    expect(screen.getByRole('switch', { name: 'Seleccionar F-1' })).not.toBeChecked();
  });

  it('listas de supervisión: «todos en el área» marca y desmarca su grupo', () => {
    const row = (id: number, area: string) =>
      ({ enrollment_id: id, employee_id: id, employee_name: `Persona ${id}`, employee_code: `E${id}`, area, section: null, supervisor_employee_id: null, supervisor_name: null, branch_name: null, position_id: 1, position_code: 'P', position_name: 'Puesto', activated_at: null, evaluation_status: null, evaluation_percentage: null, draft_checklist_id: null, draft_status: null, draft_signatures_done: 0, closed_count: 0, last_closed_pct: null, days_in_phase: 1 }) as unknown as SupervisionPendingRow;
    render(<SupervisionPendingTable rows={[row(1, 'Química'), row(2, 'Química'), row(3, 'Micro')]} loading={false} openingEnrollmentId={null} onOpen={vi.fn()} onAssigned={vi.fn()} />);
    fireEvent.click(screen.getByRole('switch', { name: 'Seleccionar todos en Química' }));
    expect(screen.getByRole('switch', { name: 'Seleccionar Persona 1' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Seleccionar Persona 2' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Seleccionar Persona 3' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('switch', { name: 'Seleccionar Persona 1' }));
    expect(screen.getByRole('switch', { name: 'Seleccionar todos en Química' })).not.toBeChecked();
  });
});
