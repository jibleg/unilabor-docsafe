import { Suspense, useEffect, useState } from 'react';
import { Outlet, Navigate, useLocation } from 'react-router-dom';
import { AppNavbar } from '../components/AppNavbar';
import { AppSidebar } from '../components/AppSidebar';
import { PendingEvaluationsBanner } from '../components/PendingEvaluationsBanner';
import { NotificationsBell } from '../components/NotificationsBell';
import { BackToTop } from '../components/layout/BackToTop';
import { RouteTransition } from '../components/layout/RouteTransition';
import { UserMenu } from '../components/UserMenu';
import { ModuleRail } from '../components/sidebar/ModuleRail';
import { useAutoHide } from '../hooks/useAutoHide';
import { ModuleSwitchOverlay } from '../components/ModuleSwitchOverlay';
import { useModuleSwitchStore } from '../store/useModuleSwitchStore';
import { useAuthStore } from '../store/useAuthStore';
import { usePendingEvaluationsStore } from '../store/usePendingEvaluationsStore';
import { usePendingSignaturesStore } from '../store/usePendingSignaturesStore';
import { useMyNotificationsStore } from '../store/useMyNotificationsStore';
import { getCurrentUserProfile, getMyAccess } from '../api/service';
import { tokenRequiresPasswordChange } from '../utils/auth';
import { Loader2 } from 'lucide-react';
import { CONTENT_MARGIN, CONTENT_MARGIN_WITH_MODULE_RAIL, readSidebarMode, saveSidebarMode, type SidebarMode } from '../components/sidebar/sidebarConfig';
import type { ModuleCode } from '../types/models';

export const MainLayout = ({ moduleCode }: { moduleCode: ModuleCode }) => {
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const setAvailableModules = useAuthStore((state) => state.setAvailableModules);
  const hasModuleRail = useAuthStore((state) => state.availableModules.length > 1);
  // La columna de modulos se oculta sola a los 10 s; sidebar y contenido la siguen.
  const moduleRail = useAutoHide(10_000);
  const withModuleRail = hasModuleRail && moduleRail.open;
  const setPermissions = useAuthStore((state) => state.setPermissions);
  const setActiveModule = useAuthStore((state) => state.setActiveModule);
  const refreshPendingEvaluations = usePendingEvaluationsStore((state) => state.refresh);
  const resetPendingEvaluations = usePendingEvaluationsStore((state) => state.reset);
  const refreshPendingSignatures = usePendingSignaturesStore((state) => state.refresh);
  const resetPendingSignatures = usePendingSignaturesStore((state) => state.reset);
  const refreshMyNotifications = useMyNotificationsStore((state) => state.refresh);
  const setUnreadNotifications = useMyNotificationsStore((state) => state.setUnread);
  const { pathname } = useLocation();
  const [sidebarMode, setSidebarMode] = useState<SidebarMode>(readSidebarMode);
  const toggleSidebarMode = () =>
    setSidebarMode((mode) => {
      const next = mode === 'rail' ? 'expanded' : 'rail';
      saveSidebarMode(next);
      return next;
    });

  const mustChangePassword =
    Boolean(user?.mustChangePassword) || (token ? tokenRequiresPasswordChange(token) : false);

  const finishModuleSwitch = useModuleSwitchStore((state) => state.done);
  useEffect(() => {
    setActiveModule(moduleCode);
  }, [moduleCode, setActiveModule]);

  // Color del modulo para todo el documento (tambien modales y menus en portal):
  // lo usan styles/redesign.css y el azul de marca (--color-brand-*).
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.module = moduleCode;
    return () => {
      if (root.dataset.module === moduleCode) delete root.dataset.module;
    };
  }, [moduleCode]);

  // Termina el aviso de cambio de modulo cuando el destino ya se monto, y tambien
  // si la navegacion acabo en otra pantalla (Atras/Adelante durante la carga, o
  // una guarda que redirige): asi el aviso nunca se queda encima.
  useEffect(() => {
    if (useModuleSwitchStore.getState().target) finishModuleSwitch();
  }, [moduleCode, pathname, finishModuleSwitch]);

  // Recalcula los pendientes de capacitacion y las firmas pendientes del Buzon en
  // cada navegacion del modulo RH, para que los badges y el banner esten al dia.
  useEffect(() => {
    if (!token || mustChangePassword) {
      return;
    }
    if (moduleCode === 'RH') {
      void refreshPendingEvaluations();
      void refreshPendingSignatures();
    } else {
      resetPendingEvaluations();
      resetPendingSignatures();
    }
  }, [token, mustChangePassword, moduleCode, pathname, refreshPendingEvaluations, resetPendingEvaluations, refreshPendingSignatures, resetPendingSignatures]);

  // La campana de notificaciones de Contigo+ vive en todos los modulos.
  useEffect(() => {
    if (token && !mustChangePassword) {
      void refreshMyNotifications();
    } else {
      setUnreadNotifications(0);
    }
  }, [token, mustChangePassword, pathname, refreshMyNotifications, setUnreadNotifications]);

  useEffect(() => {
    if (!token || mustChangePassword) {
      return;
    }

    let isCancelled = false;

    const refreshProfile = async () => {
      try {
        const profile = await getCurrentUserProfile();
        if (!isCancelled) {
          setUser(profile);
        }
      } catch {
        // If profile refresh fails, we keep existing auth data and let route guards/backend handle auth errors.
      }
    };

    // Refresca modulos + permisos efectivos (RBAC) sin exigir re-login, para que
    // los cambios de rol/permiso apliquen al recargar la app.
    const refreshAccess = async () => {
      try {
        const { availableModules, permissions } = await getMyAccess();
        if (!isCancelled) {
          setAvailableModules(availableModules);
          setPermissions(permissions);
        }
      } catch {
        // Si falla, se conserva el acceso persistido; el backend sigue siendo la autoridad.
      }
    };

    void refreshProfile();
    void refreshAccess();

    return () => {
      isCancelled = true;
    };
  }, [token, mustChangePassword, setUser, setAvailableModules, setPermissions]);

  if (!token) return <Navigate to="/login" replace />;
  if (mustChangePassword) {
    return <Navigate to="/change-password" replace />;
  }

  return (
    <div className="relative min-h-screen text-[var(--unilabor-ink)]">
      {hasModuleRail ? <ModuleRail moduleCode={moduleCode} open={moduleRail.open} onHold={moduleRail.hold} onRelease={moduleRail.release} /> : null}
      <AppSidebar moduleCode={moduleCode} mode={sidebarMode} onToggleMode={toggleSidebarMode} withModuleRail={withModuleRail} />
      <AppNavbar moduleCode={moduleCode} />
      <ModuleSwitchOverlay moduleCode={moduleCode} />
      <main className={`transition-[margin] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${(withModuleRail ? CONTENT_MARGIN_WITH_MODULE_RAIL : CONTENT_MARGIN)[sidebarMode]}`}>
        <header className="sticky top-0 z-30 hidden items-center justify-end border-b border-[var(--line)] bg-white px-6 py-2.5 lg:flex lg:gap-2">
          <NotificationsBell />
          <UserMenu moduleCode={moduleCode} />
        </header>
        <div className="px-4 py-5 md:px-6 md:py-6 lg:px-8 lg:py-8">
          <div className="mx-auto max-w-7xl">
            {moduleCode === 'RH' && <PendingEvaluationsBanner />}
            {/* Suspense propio del layout: mientras se descarga el chunk de una
                pagina lazy, el sidebar y la barra superior siguen visibles en
                lugar de que el Suspense raiz reemplace toda la pantalla. */}
            <Suspense
              fallback={
                <div className="flex items-center justify-center py-16 text-sm text-[var(--unilabor-neutral)]">
                  <Loader2 className="mr-2 animate-spin" size={18} /> Cargando pantalla...
                </div>
              }
            >
              <RouteTransition>
                <Outlet />
              </RouteTransition>
            </Suspense>
          </div>
        </div>
      </main>
      <BackToTop />
    </div>
  );
};
