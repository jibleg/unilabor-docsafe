import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getHelpdeskOrgStructure, setHelpdeskUnitAreas } from '../../../../api/service';
import { HelpdeskOrgStructurePage } from '../../../../pages/HelpdeskOrgStructurePage';
import type { MaintenanceOrderDetail } from '../../../../types/helpdesk-program';
import type { HelpdeskOrgStructure } from '../../../../types/models';
import { newRoutineDraft } from '../../../../utils/maintenanceProgram';
import { notifyWarning } from '../../../../utils/notify';
import { OrderExecutionModal } from '../OrderExecutionModal';
import { RoutineEditorModal } from '../RoutineEditorModal';

vi.mock('../../../../api/service', async (original) => ({
  ...(await original<object>()),
  getHelpdeskOrgStructure: vi.fn(),
  setHelpdeskUnitAreas: vi.fn(),
}));
vi.mock('../../../../utils/notify', () => ({ notifyError: vi.fn(), notifySuccess: vi.fn(), notifyWarning: vi.fn() }));
vi.mock('../../SignaturePad', () => ({ SignaturePad: () => null }));

beforeEach(() => vi.clearAllMocks());

describe('Toggles de Gestión de Activos', () => {
  it('la orden con una tarea no conforme en activo crítico exige la solicitud correctiva y la envía', async () => {
    const onSubmit = vi.fn();
    const order = {
      id: 1, order_code: 'OM-1', service_kind: 'PREVENTIVE', executor_kind: 'INTERNAL', performed_activities: 'Limpieza', findings: null, result: null,
      checklist_required: true, evidence_required: false, supplier_id: null, derived_ticket_id: null,
      checklist: [{ plan_task_id: 7, task_text: 'Revisar fugas', result: 'PENDING', notes: null }],
      asset: { asset_code: 'A-1', name: 'Centrífuga', criticality_code: 'CRITICAL' },
    } as unknown as MaintenanceOrderDetail;
    render(<OrderExecutionModal open order={order} evidence={[]} employees={[]} suppliers={[]} saving={false} onClose={vi.fn()} onSubmit={onSubmit} onEvidenceChanged={vi.fn()} />);

    // Las tareas siguen con tres respuestas y «sin responder» bloquea el registro.
    const save = screen.getAllByRole('button').find((b) => /registrar|guardar|cerrar orden/i.test(b.textContent ?? ''))!;
    await userEvent.click(save);
    expect(notifyWarning).toHaveBeenLastCalledWith(expect.stringContaining('pendientes del checklist'));
    expect(screen.queryByRole('switch')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'No conforme' }));
    const toggle = screen.getByRole('switch', { name: /Abrir solicitud correctiva/ });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(save);
    expect(onSubmit).not.toHaveBeenCalled();

    await userEvent.click(screen.getByText(/Abrir solicitud correctiva ligada/));
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(save);
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ open_corrective_ticket: true, checklist: [expect.objectContaining({ result: 'NOT_OK' })] }));
  });

  it('la rutina conserva los obligatorios encendidos y pide justificar la desviación', async () => {
    const onSave = vi.fn();
    const initial = { ...newRoutineDraft(), title: 'Semestral', frequency_id: 1, tasks: [{ task_text: 'Uno', is_required: true }, { task_text: 'Dos', is_required: true }] };
    render(<RoutineEditorModal open mode="program" initial={initial} frequencies={[]} suppliers={[]} employees={[]} onClose={vi.fn()} onSave={onSave} />);

    await userEvent.click(screen.getByRole('tab', { name: /Ventana/ }));
    expect(screen.getByRole('switch', { name: 'Checklist obligatorio' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(screen.getByText('Evidencia obligatoria'));
    await userEvent.click(screen.getByRole('switch', { name: 'Se aparta de la plantilla' }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar rutina' }));
    expect(onSave).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText(/Justificación/), 'Uso intensivo');

    await userEvent.click(screen.getByRole('tab', { name: /Checklist/ }));
    await userEvent.click(screen.getAllByRole('switch', { name: 'Oblig.' })[1]);
    await userEvent.click(screen.getByRole('button', { name: 'Guardar rutina' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      checklist_required: true, evidence_required: false, deviates_from_template: true,
      tasks: [expect.objectContaining({ is_required: true }), expect.objectContaining({ is_required: false })],
    }));
  });

  it('las áreas de la unidad se eligen por fila y se guardan las encendidas', async () => {
    vi.mocked(getHelpdeskOrgStructure).mockResolvedValue({
      units: [{ id: 1, name: 'CIDE', code: 'CID' }],
      areas: [{ id: 10, name: 'Hematología', code: null, unit_ids: [1], responsible_user_ids: [] }, { id: 11, name: 'Química', code: null, unit_ids: [], responsible_user_ids: [] }],
      users: [],
    } as unknown as HelpdeskOrgStructure);
    vi.mocked(setHelpdeskUnitAreas).mockResolvedValue(undefined as never);
    render(<HelpdeskOrgStructurePage />);

    await waitFor(() => expect(getHelpdeskOrgStructure).toHaveBeenCalled());
    await userEvent.click(screen.getAllByRole('button', { name: /unidad/i })[0]);
    await userEvent.click(await screen.findByText('CIDE'));
    expect(await screen.findByRole('switch', { name: /Hematología/ })).toHaveAttribute('aria-checked', 'true');
    // Pulsar el nombre cambia la fila una sola vez.
    await userEvent.click(screen.getByText('Química'));
    expect(screen.getByRole('switch', { name: /Química/ })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(screen.getByRole('switch', { name: /Hematología/ }));
    await userEvent.click(screen.getByRole('button', { name: /Guardar áreas/ }));
    expect(setHelpdeskUnitAreas).toHaveBeenCalledWith(1, [11]);
  });
});
