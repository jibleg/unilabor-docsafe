import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { MultiSelectFilter } from './MultiSelectFilter';

const OPTIONS = [{ value: 'a', label: 'Activos' }, { value: 'b', label: 'Baja' }];
const Harness = () => {
  const [values, setValues] = useState(['a']);
  return <MultiSelectFilter values={values} options={OPTIONS} onChange={setValues} />;
};

it('marca y desmarca opciones sin cerrar el menú y conserva siempre una', async () => {
  render(<Harness />);
  await userEvent.click(screen.getByRole('button', { name: 'Activos' }));
  const [a, b] = screen.getAllByRole('option');
  await userEvent.click(a);
  expect(a).toHaveAttribute('aria-selected', 'true');
  await userEvent.click(b);
  expect(b).toHaveAttribute('aria-selected', 'true');
  await userEvent.click(a);
  expect(a).toHaveAttribute('aria-selected', 'false');
  expect(screen.getByRole('button', { name: 'Baja' })).toBeInTheDocument();
});
