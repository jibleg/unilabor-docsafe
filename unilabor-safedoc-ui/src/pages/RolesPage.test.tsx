import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as service from '../api/service';
import { confirmAction } from '../utils/confirm';
import { RolesPage } from './RolesPage';

vi.mock('../utils/confirm', () => ({ confirmAction: vi.fn() }));

vi.mock('../api/service', async (original) => ({
  ...(await original<object>()),
  listRbacRoles: vi.fn(), listRbacPermissions: vi.fn(), getRbacRole: vi.fn(), setRbacRolePermissions: vi.fn(),
  updateRbacRole: vi.fn(), listUsers: vi.fn(), getUserRoleIds: vi.fn(), setUserRoleIds: vi.fn(),
  getRoleUserIds: vi.fn(), setRoleUsers: vi.fn(), createRbacRole: vi.fn(),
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
  api.listUsers.mockResolvedValue([{ id: 'u1', full_name: 'Persona Uno', email: 'uno@x.mx', is_active: true }, { id: 'u2', full_name: 'Persona Dos', email: 'dos@x.mx', is_active: true }] as never);
  api.getUserRoleIds.mockResolvedValue([1]);
  api.getRoleUserIds.mockResolvedValue(['u1']);
});

const open = (url = '/admin/roles') => render(<MemoryRouter initialEntries={[url]}><RolesPage /></MemoryRouter>);
const openRole = async () => {
  open();
  await userEvent.click(await screen.findByRole('button', { name: /Editor RH/ }));
  return screen.findByRole('switch', { name: /Ver colaboradores/ });
};

describe('RolesPage: toggles', () => {
  it('cada toggle refleja y cambia solo su permiso, y se guarda esa lista', async () => {
    const read = await openRole();
    const manage = screen.getByRole('switch', { name: /Administrar colaboradores/ });
    // Los demás módulos abren cerrados.
    expect(screen.queryByRole('switch', { name: /Administrar roles/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Administración.*Sin acceso/ }));
    const roles = screen.getByRole('switch', { name: /Administrar roles/ });
    expect(read).toBeChecked();
    expect(manage).not.toBeChecked();
    expect(screen.queryByRole('button', { name: /Guardar permisos/ })).not.toBeInTheDocument();

    await userEvent.click(manage);
    expect(manage).toBeChecked();
    expect(read).toBeChecked();
    expect(roles).not.toBeChecked();

    api.setRbacRolePermissions.mockResolvedValue(detail(['RH.EMPLOYEES.READ', 'RH.EMPLOYEES.MANAGE']) as never);
    await userEvent.click(screen.getByRole('button', { name: /Guardar permisos/ }));
    expect(api.setRbacRolePermissions).toHaveBeenCalledExactlyOnceWith(1, ['RH.EMPLOYEES.READ', 'RH.EMPLOYEES.MANAGE']);
  });

  it('pulsar el texto o el código cambia el permiso una sola vez y no guarda nada', async () => {
    const read = await openRole();
    await userEvent.click(screen.getByText('Ver colaboradores'));
    expect(read).not.toBeChecked();
    await userEvent.click(screen.getByText('RH.EMPLOYEES.READ'));
    expect(read).toBeChecked();
    expect(screen.queryByRole('button', { name: /Guardar permisos/ })).not.toBeInTheDocument();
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

  it('por persona, cada toggle asigna o quita su rol', async () => {
    open();
    await userEvent.click(await screen.findByRole('tab', { name: /Por persona/ }));
    await userEvent.click(await screen.findByRole('button', { name: /Persona Uno/ }));
    const list = (await screen.findByRole('switch', { name: /Editor RH/ })).closest('ul')!;
    await waitFor(() => expect(within(list).getByRole('switch', { name: /Editor RH/ })).toBeChecked());
    await userEvent.click(within(list).getByRole('switch', { name: /Editor RH/ }));
    await userEvent.click(within(list).getByRole('switch', { name: /Consulta RH/ }));
    api.setUserRoleIds.mockResolvedValue([2]);
    await userEvent.click(screen.getByRole('button', { name: /Guardar roles/ }));
    expect(api.setUserRoleIds).toHaveBeenCalledExactlyOnceWith('u1', [2]);
  });

  it('quién lo tiene: enciende el rol a otra persona y lo guarda al momento', async () => {
    open('/admin/roles?role=1&view=people');
    const two = await screen.findByRole('switch', { name: /Persona Dos/ });
    expect(screen.getByRole('switch', { name: /Persona Uno/ })).toBeChecked();
    api.setRoleUsers.mockResolvedValue(['u1', 'u2']);
    await userEvent.click(two);
    expect(api.setRoleUsers).toHaveBeenCalledExactlyOnceWith(1, ['u1', 'u2']);
    expect(await screen.findByRole('button', { name: /Quién lo tiene \(2\)/ })).toBeInTheDocument();
  });

  it('con cambios sin guardar pregunta antes de abrir otro rol', async () => {
    await userEvent.click(await openRole());
    vi.mocked(confirmAction).mockResolvedValueOnce(false);
    await userEvent.click(screen.getByRole('button', { name: /Consulta RH/ }));
    expect(screen.getByRole('switch', { name: /Ver colaboradores/ })).not.toBeChecked();
    expect(api.getRbacRole).toHaveBeenCalledTimes(1);

    vi.mocked(confirmAction).mockResolvedValueOnce(true);
    await userEvent.click(screen.getByRole('button', { name: /Consulta RH/ }));
    await waitFor(() => expect(api.getRbacRole).toHaveBeenLastCalledWith(2));
  });

  it('las personas van de 10 en 10 y abre en la página de la elegida', async () => {
    api.listUsers.mockResolvedValue(Array.from({ length: 23 }, (_, i) => ({ id: `p${i}`, full_name: `Persona ${String(i + 1).padStart(2, '0')}`, email: `p${i}@x.mx`, is_active: true })) as never);
    open('/admin/roles?tab=users&user=p14');
    expect(await screen.findByText('11–20 de 23')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Página siguiente' }));
    expect(screen.getByText('21–23 de 23')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Página siguiente' })).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: 'Buscar persona' }), 'persona 1');
    expect(screen.queryByRole('button', { name: 'Página siguiente' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Persona 10/ })).toBeInTheDocument();
  });
});
