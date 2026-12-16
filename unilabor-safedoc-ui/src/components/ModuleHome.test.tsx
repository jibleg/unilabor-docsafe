import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { NAV_CONFIG } from '../config/navigation';
import { useAuthStore } from '../store/useAuthStore';
import { getModuleHomePath } from '../utils/modules';
import { ModuleHome } from './ModuleHome';

const MODULES = ['QUALITY', 'ANALYTICAL'] as const;
const itemsOf = (module: (typeof MODULES)[number]) => NAV_CONFIG[module].flatMap((section) => section.items);

const enter = (module: (typeof MODULES)[number], permissions: string[]) => {
  useAuthStore.setState({ permissions });
  const home = getModuleHomePath(module);
  render(
    <MemoryRouter initialEntries={[home]}>
      <Routes>
        {itemsOf(module).map((item) => (
          <Route key={item.path} path={item.path} element={item.path === home ? <ModuleHome module={module}>{item.label}</ModuleHome> : item.label} />
        ))}
      </Routes>
    </MemoryRouter>,
  );
};

describe.each(MODULES)('menú de %s', (module) => {
  it('cada opción tiene un permiso propio; solo Mi perfil es de todos', () => {
    const items = itemsOf(module);
    expect(items.filter((item) => !item.permission).map((item) => item.label)).toEqual(['Mi perfil']);
    const codes = items.flatMap((item) => item.permission ?? []);
    expect(codes).toHaveLength(items.length - 1);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it.each(itemsOf(module).map((item) => [item.label, item.permission ?? []] as const))('con solo el permiso de «%s» entra ahí', (label, permission) => {
    enter(module, [permission].flat());
    expect(screen.getByText(label)).toBeInTheDocument();
  });
});
