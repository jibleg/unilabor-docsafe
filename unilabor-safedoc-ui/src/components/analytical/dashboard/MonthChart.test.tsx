import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { MonthChart } from './MonthChart';

const setup = () => {
  const onSelect = vi.fn();
  render(
    <MonthChart
      title="Sigma"
      name="Sigma por mes"
      unit="σ"
      months={['2026-06', '2026-07', '2026-08']}
      series={[{ label: 'Unificado', color: '#000', values: [4.1, null, 3.5] }]}
      format={(v) => v.toFixed(2)}
      onSelect={onSelect}
    />,
  );
  return onSelect;
};

describe('MonthChart', () => {
  it('cada mes es un botón con sus valores, también los vacíos', async () => {
    const onSelect = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Jun: Unificado 4.10. Ver detalle' }));
    await userEvent.click(screen.getByRole('button', { name: 'Jul: sin datos. Ver detalle' }));
    expect(onSelect.mock.calls).toEqual([['2026-06'], ['2026-07']]);
  });

  it('es una sola parada de Tab; las flechas cambian de mes y Entrar abre', async () => {
    const onSelect = setup();
    await userEvent.tab();
    expect(screen.getByRole('button', { name: /^Ago/ })).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}');
    expect(screen.getByRole('button', { name: /^Jun/ })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(onSelect).toHaveBeenCalledWith('2026-06');
    await userEvent.tab();
    expect(document.body).toHaveFocus();
  });
});
