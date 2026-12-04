import { useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { NAV_CONFIG, type NavItem } from '../../config/navigation';
import { usePendingEvaluations } from '../../hooks/usePendingEvaluations';
import { usePendingSignatures } from '../../hooks/usePendingSignatures';
import { useAuthStore } from '../../store/useAuthStore';
import { useMyNotificationsStore } from '../../store/useMyNotificationsStore';
import type { ModuleCode } from '../../types/models';
import { hasPermission } from '../../utils/permissions';

export interface SidebarItem extends NavItem {
  badgeCount: number;
}

export interface SidebarSection {
  key: string;
  title?: string;
  items: SidebarItem[];
  collapsed: boolean;
}

const COLLAPSE_KEY = 'safedoc.sidebar.collapsed';

const fold = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

const readCollapsed = (): Set<string> => {
  try {
    const stored = localStorage.getItem(COLLAPSE_KEY);
    return stored ? new Set<string>(JSON.parse(stored) as string[]) : new Set<string>();
  } catch {
    return new Set<string>();
  }
};

/**
 * Menu del modulo listo para dibujar (sidebar de escritorio y drawer movil):
 * secciones con los items que el usuario puede ver, contadores de los badges,
 * filtro de busqueda (con o sin acentos), secciones plegadas (persistidas) y la
 * ruta activa (la mas especifica, para que /rh/induction no se encienda en
 * /rh/induction/dashboard).
 */
export const useSidebarNav = (moduleCode: ModuleCode, query: string) => {
  const permissions = useAuthStore((state) => state.permissions);
  const { count: pendingEvaluations } = usePendingEvaluations(moduleCode === 'RH');
  const pendingSignatures = usePendingSignatures(moduleCode === 'RH');
  const unreadNotifications = useMyNotificationsStore((state) => state.unread);
  const { pathname } = useLocation();
  const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(readCollapsed);

  const toggleSection = (key: string) =>
    setCollapsedKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      try {
        localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...next]));
      } catch {
        // localStorage no disponible: el plegado dura solo esta vista.
      }
      return next;
    });

  const activePath = useMemo(() => {
    let best: string | null = null;
    for (const section of NAV_CONFIG[moduleCode] ?? []) {
      for (const item of section.items) {
        const matches = pathname === item.path || pathname.startsWith(`${item.path}/`);
        if (matches && (!best || item.path.length > best.length)) best = item.path;
      }
    }
    return best;
  }, [moduleCode, pathname]);

  const sections = useMemo<SidebarSection[]>(() => {
    const counts: Record<NonNullable<NavItem['badge']>, number> = { pendingEvaluations, pendingSignatures, unreadNotifications };
    const needle = fold(query.trim());
    return (NAV_CONFIG[moduleCode] ?? [])
      .map((section, index) => {
        const key = `${moduleCode}:${section.title ?? `section-${index}`}`;
        const items = section.items
          .filter((item) => !item.permission || hasPermission(permissions, item.permission))
          .filter((item) => !needle || fold(item.label).includes(needle) || fold(section.title ?? '').includes(needle))
          .map((item) => ({ ...item, badgeCount: item.badge ? counts[item.badge] : 0 }));
        // Al buscar se muestran todas abiertas; la seccion de la pagina actual tambien.
        const holdsActive = section.items.some((item) => item.path === activePath);
        return { key, title: section.title, items, collapsed: !needle && !holdsActive && Boolean(section.title) && collapsedKeys.has(key) };
      })
      .filter((section) => section.items.length > 0);
  }, [moduleCode, permissions, query, collapsedKeys, activePath, pendingEvaluations, pendingSignatures, unreadNotifications]);


  return { sections, activePath, toggleSection };
};
