import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useElementWidth } from './useElementWidth';

const Probe = () => {
  const { ref, width } = useElementWidth();
  return <div ref={ref} data-testid="probe">{width}</div>;
};

describe('useElementWidth', () => {
  afterEach(() => vi.restoreAllMocks());

  it('usa el ancho real desde el primer dibujo, sin esperar al observador', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1078);
    render(<Probe />);
    expect(screen.getByTestId('probe').textContent).toBe('1078');
  });

  it('conserva el ancho provisional si el elemento aún no tiene medida', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(0);
    render(<Probe />);
    expect(screen.getByTestId('probe').textContent).toBe('640');
  });
});
