import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDocument, listDocuments } from '../../../../api/service.api-vacations';
import { openAttendanceFile } from '../../../../api/service.api-attendance-common';
import type { Semester } from '../../../../types/vacations';
import { DocumentsPanel } from './DocumentsPanel';

vi.mock('../../../../api/service.api-vacations', async (original) => ({
  ...(await original<typeof import('../../../../api/service.api-vacations')>()),
  listDocuments: vi.fn(),
  createDocument: vi.fn(),
}));
vi.mock('../../../../api/service.api-attendance-common', () => ({ openAttendanceFile: vi.fn() }));

const semester = { id: 7, window_status: 'open' } as Semester;

const branchProps = { branches: [{ id: 2, code: 'CIDE', name: 'UNILABOR CIDE' }], branchId: '', onBranchChange: vi.fn() };

describe('DocumentsPanel · vista previa', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listDocuments).mockResolvedValue([]);
    vi.mocked(openAttendanceFile).mockResolvedValue(undefined);
  });

  it('abre el PDF con la ventana abierta y sin enviar nada a firma', async () => {
    render(<DocumentsPanel {...branchProps} semester={semester} canManage={false} onChanged={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Vista previa' }));
    await waitFor(() => expect(openAttendanceFile).toHaveBeenCalledWith('/attendance/vacation-mgmt/semesters/7/documents/preview?days=authorized'));
    expect(createDocument).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Vista previa' })).toBeEnabled());
  });

  it.each([['Solicitados', 'requested'], ['Ambos', 'both']])('el filtro «%s» pide days=%s', async (label, days) => {
    render(<DocumentsPanel {...branchProps} semester={semester} canManage onChanged={vi.fn()} />);
    fireEvent.click(await screen.findByRole('radio', { name: label }));
    fireEvent.click(screen.getByRole('button', { name: 'Vista previa' }));
    await waitFor(() => expect(openAttendanceFile).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`days=${days}$`))));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Vista previa' })).toBeEnabled());
  });

  it('la unidad elegida viaja en la vista previa', async () => {
    render(<DocumentsPanel {...branchProps} branchId="2" semester={semester} canManage onChanged={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Vista previa' }));
    await waitFor(() => expect(openAttendanceFile).toHaveBeenCalledWith(expect.stringMatching(/days=authorized&branch_id=2$/)));
    fireEvent.change(screen.getByRole('combobox', { name: 'Unidad de la vista previa' }), { target: { value: '' } });
    expect(branchProps.onBranchChange).toHaveBeenCalledWith('');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Vista previa' })).toBeEnabled());
  });

  it('el Director elegido viaja en la vista previa', async () => {
    vi.mocked(listDocuments).mockResolvedValue([
      { id: 1, folio: 'REH-REG-014-2027-1', doc_type: 'calendar', status: 'in_signature', director: { id: 9, full_name: 'Guillermo' } },
    ] as unknown as Awaited<ReturnType<typeof listDocuments>>);
    render(<DocumentsPanel {...branchProps} semester={semester} canManage onChanged={vi.fn()} />);
    await screen.findByText('REH-REG-014-2027-1');
    fireEvent.click(screen.getByRole('button', { name: 'Vista previa' }));
    await waitFor(() => expect(openAttendanceFile).toHaveBeenCalledWith(expect.stringMatching(/days=authorized&director_employee_id=9$/)));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Vista previa' })).toBeEnabled());
  });
});
