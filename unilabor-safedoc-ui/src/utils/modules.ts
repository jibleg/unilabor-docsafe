import type { ModuleAccess, ModuleCode } from '../types/models';

export const normalizeModuleCode = (value?: string | null): ModuleCode | null => {
  const normalizedValue = String(value ?? '').trim().toUpperCase();

  if (
    normalizedValue === 'QUALITY' ||
    normalizedValue === 'RH' ||
    normalizedValue === 'HELPDESK' ||
    normalizedValue === 'ADMIN' ||
    normalizedValue === 'PROVIDERS' ||
    normalizedValue === 'ATTENDANCE' ||
    normalizedValue === 'ANALYTICAL'
  ) {
    return normalizedValue;
  }

  return null;
};

export const getModuleHomePath = (moduleCode: ModuleCode): string => {
  if (moduleCode === 'RH') {
    return '/rh';
  }

  if (moduleCode === 'HELPDESK') {
    return '/helpdesk/dashboard';
  }

  if (moduleCode === 'ADMIN') {
    return '/admin';
  }

  if (moduleCode === 'PROVIDERS') {
    return '/providers';
  }

  if (moduleCode === 'ANALYTICAL') {
    return '/analytical/results';
  }

  if (moduleCode === 'ATTENDANCE') {
    return '/attendance/dashboard';
  }

  return '/quality/dashboard';
};

export const getModuleAccess = (
  availableModules: ModuleAccess[],
  moduleCode?: ModuleCode | null,
): ModuleAccess | null => {
  const normalizedModuleCode = normalizeModuleCode(moduleCode ?? null);
  if (!normalizedModuleCode) {
    return null;
  }

  return (
    availableModules.find((moduleAccess) => moduleAccess.code === normalizedModuleCode) ?? null
  );
};

export const getModuleRole = (
  availableModules: ModuleAccess[],
  moduleCode?: ModuleCode | null,
): string | null => getModuleAccess(availableModules, moduleCode)?.role ?? null;
