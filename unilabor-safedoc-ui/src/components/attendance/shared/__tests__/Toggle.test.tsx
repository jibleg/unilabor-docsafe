import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { Toggle } from '../Toggle';

describe('Toggle de Asistencias', () => {
  it('con texto visible: pulsar el texto cambia el valor una sola vez', () => {
    const onChange = vi.fn();
    render(<Toggle checked={false} onChange={onChange} label="Solo sin solicitud" />);
    expect(screen.getByRole('switch', { name: 'Solo sin solicitud' })).not.toBeChecked();
    fireEvent.click(screen.getByText('Solo sin solicitud'));
    expect(onChange.mock.calls).toEqual([[true]]);
  });

  it('dentro de un formulario no lo envía', () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    const onChange = vi.fn();
    render(<form onSubmit={onSubmit}><Toggle checked onChange={onChange} ariaLabel="Activo" /></form>);
    fireEvent.click(screen.getByRole('switch', { name: 'Activo' }));
    expect(onChange).toHaveBeenCalledWith(false);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('deshabilitado no cambia, ni pulsando su texto', () => {
    const onChange = vi.fn();
    render(<Toggle checked onChange={onChange} label="Activo" disabled />);
    fireEvent.click(screen.getByText('Activo'));
    fireEvent.click(screen.getByRole('switch'));
    expect(onChange).not.toHaveBeenCalled();
  });
});
