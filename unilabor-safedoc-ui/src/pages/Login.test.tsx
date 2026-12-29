import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { useAuthStore } from '../store/useAuthStore';
import type { ModuleAccess, User } from '../types/models';

const { login } = vi.hoisted(() => ({ login: vi.fn() }));
vi.mock('../api/service', () => ({ login, getApiErrorMessage: () => 'Error' }));
vi.mock('../components/auth/LoginShowcase', () => ({ LoginShowcase: () => null }));

import { LoginPage } from './Login';

const user = { id: 'u1', name: 'Test', email: 't@x.mx', role: 'ADMIN' } as User;
const access = (code: string) => ({ code, name: code, role: 'ADMIN' }) as ModuleAccess;

const signIn = async () => {
  const { container } = render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/select-module" element={<p>selector</p>} />
        <Route path="/rh" element={<p>inicio rh</p>} />
      </Routes>
    </MemoryRouter>,
  );
  await userEvent.type(container.querySelector('input[name="email"]')!, 't@x.mx');
  await userEvent.type(container.querySelector('input[name="password"]')!, 'clave-123');
  await userEvent.click(container.querySelector('button[type="submit"]')!);
};

beforeEach(() => {
  useAuthStore.getState().logout();
  useAuthStore.setState({ lastModules: {} });
  login.mockResolvedValue({ token: 'tok', user, availableModules: [access('QUALITY'), access('RH')], permissions: [] });
});

describe('destino al iniciar sesion', () => {
  it('entra al ultimo modulo usado sin pasar por el selector', async () => {
    useAuthStore.setState({ lastModules: { u1: 'RH' } });
    await signIn();
    expect(await screen.findByText('inicio rh')).toBeInTheDocument();
  });

  it('la primera vez muestra el selector', async () => {
    await signIn();
    expect(await screen.findByText('selector')).toBeInTheDocument();
  });
});
