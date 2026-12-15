import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as service from '../api/service';
import { useAuthStore } from '../store/useAuthStore';
import { confirmAction } from '../utils/confirm';
import { UsersPage } from './UsersPage';

vi.mock('../utils/confirm', () => ({ confirmAction: vi.fn() }));
vi.mock('../api/service', async (original) => ({
  ...(await original<object>()),
  listUsers: vi.fn(), fetchCategories: vi.fn(), fetchUserCategories: vi.fn(), createUser: vi.fn(), updateUserById: vi.fn(),
  updateUserCategories: vi.fn(), deleteUserById: vi.fn(), resetUserPassword: vi.fn(),
}));
const api = vi.mocked(service);
const person = (id: string, full_name: string, module: string) => ({
  id, full_name, email: `${id}@x.mx`, role: 'VIEWER', is_active: true, categories: [], modules: [{ code: module, name: module, role: 'VIEWER', is_active: true }],
});
const permit = (...permissions: string[]) => useAuthStore.setState({ permissions, user: { id: 'yo', email: 'yo@x.mx', role: 'ADMIN' } as never });

beforeEach(() => {
  vi.clearAllMocks();
  permit('ADMIN.USERS.MANAGE', 'ADMIN.ROLES.MANAGE');
  api.listUsers.mockResolvedValue([person('yo', 'Yo Mismo', 'ADMIN'), person('u1', 'Ana Uno', 'RH')] as never);
  api.fetchCategories.mockResolvedValue([{ id: 1, name: 'Manuales' }, { id: 2, name: 'Registros' }]);
  api.fetchUserCategories.mockResolvedValue([]);
  api.updateUserById.mockResolvedValue(null);
});
const open = () => render(<MemoryRouter><UsersPage /></MemoryRouter>);
const openAna = async () => {
  open();
  await userEvent.click(await screen.findByRole('button', { name: /Ana Uno/ }));
  await waitFor(() => expect(api.fetchUserCategories).toHaveBeenCalledWith('u1'));
};

describe('UsersPage', () => {
  it('editar a alguien sin categorías guarda sus datos sin tocar las categorías', async () => {
    await openAna();
    await userEvent.type(screen.getByLabelText('Nombre completo'), ' Dos');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(api.updateUserById).toHaveBeenCalledExactlyOnceWith('u1', { full_name: 'Ana Uno Dos', email: 'u1@x.mx', role: 'VIEWER' });
    expect(api.updateUserCategories).not.toHaveBeenCalled();
  });

  it('si fallan las categorías no las borra al guardar', async () => {
    api.fetchUserCategories.mockRejectedValue(new Error('sin red'));
    await openAna();
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(api.updateUserById).toHaveBeenCalledOnce();
    expect(api.updateUserCategories).not.toHaveBeenCalled();
  });

  it('asigna una categoría desde su pestaña', async () => {
    await openAna();
    await userEvent.click(screen.getByRole('tab', { name: /Categorías/ }));
    await userEvent.click(await screen.findByRole('switch', { name: 'Registros' }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(api.updateUserCategories).toHaveBeenCalledExactlyOnceWith('u1', [2]));
  });

  it('no deja a un visualizador sin las categorías que tenía', async () => {
    api.fetchUserCategories.mockResolvedValue([{ id: 1, name: 'Manuales' }]);
    await openAna();
    await userEvent.click(screen.getByRole('tab', { name: /Categorías/ }));
    await userEvent.click(await screen.findByRole('switch', { name: 'Manuales' }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    expect(api.updateUserById).not.toHaveBeenCalled();
    expect(api.updateUserCategories).not.toHaveBeenCalled();
  });

  it('con solo el permiso de categorías no cambia los datos de la cuenta', async () => {
    permit('ADMIN.USER_CATEGORIES.ASSIGN');
    await openAna();
    expect(screen.queryByRole('button', { name: /Nuevo usuario/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Nombre completo')).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('switch', { name: 'Manuales' }));
    await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(api.updateUserCategories).toHaveBeenCalledWith('u1', [1]));
    expect(api.updateUserById).not.toHaveBeenCalled();
  });

  it('desactivar pide confirmación y la cuenta propia no lo ofrece', async () => {
    open();
    const [ana, self] = await screen.findAllByRole('button', { name: 'Acciones' });
    await userEvent.click(self!);
    expect(screen.queryByText('Desactivar cuenta')).not.toBeInTheDocument();
    await userEvent.click(ana!);
    vi.mocked(confirmAction).mockResolvedValueOnce(false);
    await userEvent.click(screen.getByText('Desactivar cuenta'));
    expect(api.deleteUserById).not.toHaveBeenCalled();
    await userEvent.click(ana!);
    vi.mocked(confirmAction).mockResolvedValueOnce(true);
    await userEvent.click(screen.getByText('Desactivar cuenta'));
    await waitFor(() => expect(api.deleteUserById).toHaveBeenCalledExactlyOnceWith('u1'));
  });
});
