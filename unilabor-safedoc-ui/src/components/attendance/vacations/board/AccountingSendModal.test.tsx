import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountingReport } from '../../../../types/vacations';

vi.mock('../../../../api/service.api-vacations', () => ({ sendAccounting: vi.fn() }));
import { sendAccounting } from '../../../../api/service.api-vacations';
import { AccountingSendModal } from './AccountingSendModal';

const report = { id: 7, period_from: '2027-01-01', period_to: '2027-01-15', rows: 15 } as AccountingReport;

describe('AccountingSendModal', () => {
  beforeEach(() => {
    vi.mocked(sendAccounting).mockReset();
  });

  it('envía al correo indicado y cierra', async () => {
    vi.mocked(sendAccounting).mockResolvedValue({ ok: true });
    const onSent = vi.fn();
    const onClose = vi.fn();
    render(<AccountingSendModal report={report} defaultEmail="conta@example.com" onClose={onClose} onSent={onSent} />);
    fireEvent.change(screen.getByLabelText('Mensaje (opcional)'), { target: { value: ' Hola ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(sendAccounting).toHaveBeenCalledWith(7, 'conta@example.com', 'Hola');
    expect(onSent).toHaveBeenCalled();
  });

  it('si el correo falla, avisa y no se cierra', async () => {
    vi.mocked(sendAccounting).mockRejectedValue(new Error('x'));
    const onClose = vi.fn();
    render(<AccountingSendModal report={report} defaultEmail="conta@example.com" onClose={onClose} onSent={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled());
    expect(onClose).not.toHaveBeenCalled();
  });
});
