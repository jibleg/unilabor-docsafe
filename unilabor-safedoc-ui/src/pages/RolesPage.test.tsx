import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as service from '../api/service';
import { RolesPage } from './RolesPage';

vi.mock('../api/service', async (original) => ({
  ...(await original<object>()),
  listRbacRoles: vi.fn(), listRbacPermissions: vi.fn(), getRbacRole: vi.fn(), setRbacRolePermissions: vi.fn(),
  updateRbacRole: vi.fn(), listUsers: vi.fn(), getUserRoleIds: vi.fn(), setUserRoleIds: vi.fn(),
}));

const role = (id: number, code: string, name: string) => ({
  id, code, name, description: null, module_code: 'RH', is_active: true, is_system: false, permission_count: 1, user_count: 0,
});
const permission = (id: number, code: string, description: string) => {
  const [module_code, resource, action] = code.split('.');
  return { id, code, module_code, resource, action, description };
};
const detail = (permissions: string[]) => ({ ...role(1, 'RH_EDITOR', 'Editor RH'), permissions });
const api = vi.mocked(service);

beforeEach(() => {
  vi.clearAllMocks();
  api.listRbacRoles.mockResolvedValue([role(1, 'RH_EDITOR', 'Editor RH'), role(2, 'RH_VIEWER', 'Consulta RH')] as never);
  api.listRbacPermissions.mockResolvedValue([
    permission(1, 'RH.EMPLOYEES.READ', 'Ver colaboradores'),
    permission(2, 'RH.EMPLOYEES.MANAGE', 'Administrar colaboradores'),
    permission(3, 'ADMIN.ROLES.MANAGE', 'Administrar roles'),
  ] as never);
  api.getRbacRole.mockResolvedValue(detail(['RH.EMPLOYEES.READ']) as never);
  api.listUsers.mockResolvedValue([{ id: 'u1', full_name: 'Persona Uno', email: 'uno@x.mx' }] as never);
  api.getUserRoleIds.mockResolvedValue([1]);
});

const openRole = async () => {
  render(<RolesPage />);
  await userEvent.click(await screen.findByRole('button', { name: /Editor RH/ }));
  return screen.findByRole('switch', { name: /Ver colaboradores/ });
};

describe('RolesPage: toggles', () => {
  it('cada toggle refleja y cambia solo su permiso, y se guarda esa lista', async () => {
    const read = await openRole();
    const manage = screen.getByRole('switch', { name: /Administrar colaboradores/ });
    const roles = screen.getByRole('switch', { name: /Administrar roles/ });
    const save = screen.getByRole('button', { name: /Guardar permisos/ });
    expect(read).toBeChecked();
    expect(manage).not.toBeChecked();
    expect(save).toBeDisabled();

    await userEvent.click(manage);
    expect(manage).toBeChecked();
    expect(read).toBeChecked();
    expect(roles).not.toBeChecked();

    api.setRbacRolePermissions.mockResolvedValue(detail(['RH.EMPLOYEES.READ', 'RH.EMPLOYEES.MANAGE']) as never);
    await userEvent.click(save);
    expect(api.setRbacRolePermissions).toHaveBeenCalledExactlyOnceWith(1, ['RH.EMPLOYEES.READ', 'RH.EMPLOYEES.MANAGE']);
  });

  it('pulsar el texto o el código cambia el permiso una sola vez y no guarda nada', async () => {
    const read = await openRole();
    await userEvent.click(screen.getByText('Ver colaboradores'));
    expect(read).not.toBeChecked();
    await userEvent.click(screen.getByText('RH.EMPLOYEES.READ'));
    expect(read).toBeChecked();
    expect(screen.getByRole('button', { name: /Guardar permisos/ })).toBeDisabled();
    expect(api.setRbacRolePermissions).not.toHaveBeenCalled();
  });

  it('«Rol activo» se manda apagado al guardar el rol', async () => {
    await openRole();
    await userEvent.click(screen.getByRole('button', { name: 'Editar' }));
    const active = screen.getByRole('switch', { name: 'Rol activo' });
    expect(active).toBeChecked();
    await userEvent.click(active);
    api.updateRbacRole.mockResolvedValue(detail([]) as never);
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() => expect(api.updateRbacRole).toHaveBeenCalledWith(1, expect.objectContaining({ is_active: false })));
  });

  it('en Usuarios, cada toggle asigna o quita su rol', async () => {
    render(<RolesPage />);
    await userEvent.click(await screen.findByRole('button', { name: /usuarios$/i }));
    await userEvent.click(await screen.findByRole('button', { name: /Persona Uno/ }));
    const list = (await screen.findByRole('switch', { name: /Editor RH/ })).closest('ul')!;
    await waitFor(() => expect(within(list).getByRole('switch', { name: /Editor RH/ })).toBeChecked());
    await userEvent.click(within(list).getByRole('switch', { name: /Editor RH/ }));
    await userEvent.click(within(list).getByRole('switch', { name: /Consulta RH/ }));
    api.setUserRoleIds.mockResolvedValue([2]);
    await userEvent.click(screen.getByRole('button', { name: /Guardar roles/ }));
    expect(api.setUserRoleIds).toHaveBeenCalledExactlyOnceWith('u1', [2]);
  });
});
