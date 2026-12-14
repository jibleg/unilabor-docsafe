import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { ModuleGuard } from './ModuleGuard';
import { RoleGate } from './RoleGate';
import { ModuleSelectorPage } from '../pages/ModuleSelectorPage';
import { useAuthStore } from '../store/useAuthStore';
import type { ModuleAccess } from '../types/models';

const access = (code: string, role: string): ModuleAccess =>
  ({ code, name: code, description: null, icon: null, role, is_active: true, sort_order: 0 }) as ModuleAccess;

const HistoryButtons = () => {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => navigate(-1)}>historial atras</button>
      <button type="button" onClick={() => navigate(1)}>historial adelante</button>
    </>
  );
};

beforeEach(() => {
  useAuthStore.setState({
    token: 'tok',
    user: { full_name: 'Persona Prueba' } as never,
    availableModules: [access('QUALITY', 'VIEWER'), access('HELPDESK', 'ADMIN')],
    activeModule: null,
  });
});

const renderApp = (initial: string) =>
  render(
    <MemoryRouter initialEntries={[initial]}>
      <HistoryButtons />
      <Routes>
        <Route path="/select-module" element={<ModuleSelectorPage />} />
        <Route
          path="/quality/dashboard"
          element={
            <ModuleGuard moduleCode="QUALITY">
              <div>inicio calidad</div>
            </ModuleGuard>
          }
        />
        <Route
          path="/helpdesk/dashboard"
          element={
            <ModuleGuard moduleCode="HELPDESK">
              <RoleGate allowedRoles={['ADMIN']} redirectTo="/quality/dashboard">
                <div>inicio activos</div>
              </RoleGate>
            </ModuleGuard>
          }
        />
      </Routes>
    </MemoryRouter>,
  );

describe('navegacion entre selector y modulos', () => {
  it('Atras desde el modulo vuelve al selector y Adelante regresa al modulo', async () => {
    renderApp('/select-module');
    await userEvent.click(screen.getAllByRole('button', { name: /Entrar a/ })[0]!);
    const inside = 'inicio calidad';
    expect(screen.getByText(inside)).toBeInTheDocument();

    await userEvent.click(screen.getByText('historial atras'));
    expect(await screen.findByText(/Elige el espacio de trabajo/)).toBeInTheDocument();

    await userEvent.click(screen.getByText('historial adelante'));
    expect(await screen.findByText(inside)).toBeInTheDocument();
  });

  it('la guarda del modulo no escribe el modulo activo durante el render', () => {
    useAuthStore.setState({ activeModule: 'QUALITY' });
    renderApp('/helpdesk/dashboard');
    expect(screen.getByText('inicio activos')).toBeInTheDocument();
    expect(useAuthStore.getState().activeModule).toBe('QUALITY');
  });

  it('el rol se evalua con el modulo de la ruta, no con el ultimo modulo usado', () => {
    // Ultimo usado = Calidad (VIEWER); la ruta es de Activos (ADMIN): debe entrar.
    useAuthStore.setState({ activeModule: 'QUALITY' });
    renderApp('/helpdesk/dashboard');
    expect(screen.getByText('inicio activos')).toBeInTheDocument();
    expect(screen.queryByText('inicio calidad')).not.toBeInTheDocument();
  });
});
