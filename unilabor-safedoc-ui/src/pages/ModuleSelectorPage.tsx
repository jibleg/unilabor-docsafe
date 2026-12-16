import { History, LogOut } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/useAuthStore';
import { AuroraBackground } from '../components/brand/AuroraBackground';
import { BrandWordmark } from '../components/brand/BrandWordmark';
import { MODULE_ORDER, moduleVisuals } from '../components/brand/moduleVisuals';
import type { ModuleAccess, ModuleCode } from '../types/models';
import { prefetchModule } from '../utils/modulePrefetch';
import { getModuleHomePath } from '../utils/modules';
import { confirmAction } from '../utils/confirm';

const greeting = (date: Date): string => {
  const hour = date.getHours();
  if (hour < 12) return 'Buenos días';
  if (hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
};

interface CardProps {
  moduleAccess: ModuleAccess;
  index: number;
  lastUsed: boolean;
  reduce: boolean;
  onSelect: (moduleCode: ModuleCode) => void;
}

/** Tarjeta compacta: icono, título y nombre del módulo, en su color. */
const ModuleCard = ({ moduleAccess, index, lastUsed, reduce, onSelect }: CardProps) => {
  const visual = moduleVisuals[moduleAccess.code];
  const Icon = visual.icon;
  const name = visual.name ?? moduleAccess.name;
  const gradient = `linear-gradient(135deg, ${visual.from}, ${visual.to})`;
  const prefetch = () => prefetchModule(moduleAccess.code);

  return (
    <motion.button
      type="button"
      onClick={() => onSelect(moduleAccess.code)}
      onMouseEnter={prefetch}
      onFocus={prefetch}
      onTouchStart={prefetch}
      initial={reduce ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: reduce ? 0 : index * 0.04, ease: [0.22, 1, 0.36, 1] }}
      className="group relative flex h-full w-full flex-col overflow-hidden rounded-2xl border border-[color-mix(in_srgb,var(--mod)_22%,white)] bg-white p-3 pb-4 text-left focus:outline-none focus-visible:border-[var(--mod)] focus-visible:ring-4 focus-visible:ring-[color-mix(in_srgb,var(--mod)_25%,transparent)] sm:p-4 sm:pb-5"
      style={{ ['--mod' as string]: visual.to }}
      aria-label={`Entrar a ${name}`}
    >
      {/* Tinte desde la esquina, icono de fondo (trazo de 2 px reales, sin escalar) y barra que se llena al señalar la tarjeta. */}
      <span className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_110%_at_100%_0%,color-mix(in_srgb,var(--mod)_26%,white)_0%,transparent_68%)] opacity-70 transition-opacity duration-300 group-hover:opacity-100" aria-hidden="true" />
      <Icon
        className="pointer-events-none absolute -bottom-5 -right-4 h-24 w-24 text-[var(--mod)] opacity-[0.12] transition duration-500 group-hover:-rotate-12 group-hover:scale-110 group-hover:opacity-25 motion-reduce:transform-none [&_*]:[vector-effect:non-scaling-stroke] sm:h-28 sm:w-28"
        strokeWidth={2}
        aria-hidden="true"
      />
      <span
        className="pointer-events-none absolute bottom-0 left-0 h-1 w-12 rounded-tr-full transition-[width] duration-500 ease-out group-hover:w-full group-focus-visible:w-full"
        style={{ background: gradient }}
        aria-hidden="true"
      />

      <span
        className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white transition-transform duration-200 group-hover:scale-105 sm:h-11 sm:w-11"
        style={{ background: gradient, boxShadow: `0 8px 18px -6px ${visual.glow}` }}
        aria-hidden="true"
      >
        <Icon size={22} />
      </span>
      <span className="relative mt-4 flex items-center gap-1.5 text-base font-semibold leading-tight text-slate-900">
        {visual.shortTitle ?? visual.eyebrow}
        {lastUsed ? <span title="Último usado" className="text-slate-500"><History size={14} aria-hidden="true" /></span> : null}
      </span>
      <span className="relative mt-1 block text-sm leading-snug text-slate-600">{name}</span>
    </motion.button>
  );
};

export const ModuleSelectorPage = () => {
  const navigate = useNavigate();
  const reduce = useReducedMotion() ?? false;
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const availableModules = useAuthStore((state) => state.availableModules);
  const activeModule = useAuthStore((state) => state.activeModule);
  const setActiveModule = useAuthStore((state) => state.setActiveModule);
  const logout = useAuthStore((state) => state.logout);

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  if (availableModules.length === 0) {
    return <Navigate to="/login" replace state={{ message: 'Tu cuenta no tiene modulos habilitados.' }} />;
  }

  if (availableModules.length === 1) {
    const uniqueModule = availableModules[0].code;
    if (activeModule !== uniqueModule) {
      setActiveModule(uniqueModule);
    }
    return <Navigate to={getModuleHomePath(uniqueModule)} replace />;
  }

  const displayName =
    [user?.full_name, user?.name, user?.email, 'Usuario']
      .map((value) => (typeof value === 'string' ? value.trim() : ''))
      .find((value) => value.length > 0) ?? 'Usuario';
  const firstName = displayName.includes('@') ? displayName : displayName.split(/\s+/).slice(0, 2).join(' ');
  const now = new Date();
  const longDate = now.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const today = longDate.charAt(0).toUpperCase() + longDate.slice(1);

  const handleSelectModule = (moduleCode: ModuleCode) => {
    setActiveModule(moduleCode);
    // Entra con una entrada nueva del historial: «Atras» desde el modulo vuelve
    // a este selector y «Adelante» regresa al modulo.
    navigate(getModuleHomePath(moduleCode));
  };

  // Sin sesion, el `!token` de arriba manda a /login reemplazando esta entrada.
  const handleLogout = async () => {
    const confirmed = await confirmAction('Cerrar sesión', '¿Seguro que deseas cerrar sesión?', 'Cerrar sesión');
    if (confirmed) logout();
  };

  const modules = [...availableModules].sort((a, b) => MODULE_ORDER.indexOf(a.code) - MODULE_ORDER.indexOf(b.code));

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-[linear-gradient(160deg,#f8fbfd_0%,#eef4fb_45%,#e6eef8_100%)] px-3 py-5 text-slate-900 sm:px-6">
      <AuroraBackground reduce={reduce} />
      <header className="relative mx-auto flex w-full max-w-5xl items-center justify-between gap-3">
        <BrandWordmark reduce={reduce} />
        <button
          type="button"
          onClick={() => void handleLogout()}
          title="Cerrar sesión"
          aria-label="Cerrar sesión"
          className="group relative inline-flex h-[42px] items-center gap-2.5 overflow-hidden rounded-full border border-rose-200 bg-white pl-1.5 pr-4 text-sm font-semibold text-rose-800 transition-colors duration-300 hover:border-rose-600 hover:text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-rose-500/30"
        >
          {/* Al señalarlo, el color del icono se extiende a todo el botón. */}
          <span className="absolute left-1.5 h-[30px] w-[30px] rounded-full bg-gradient-to-br from-rose-500 to-rose-700 transition-transform duration-500 ease-out group-hover:scale-[12] motion-reduce:transition-none" aria-hidden="true" />
          <span className="relative flex h-[30px] w-[30px] items-center justify-center text-white" aria-hidden="true">
            <LogOut size={15} strokeWidth={2.4} className="transition-transform duration-300 group-hover:translate-x-0.5" />
          </span>
          <span className="relative">Cerrar</span>
        </button>
      </header>

      <main className="relative mx-auto my-auto w-full max-w-5xl py-8">
        <p className="text-sm text-slate-600">{today}</p>
        <h1 className="mt-1 text-2xl font-bold leading-tight sm:text-4xl">
          <span className="text-[var(--color-brand-700)]">{greeting(now)}, </span>
          <span className="bg-gradient-to-r from-[#1e73b4] via-[#8b5cf6] to-[#ec4899] bg-clip-text text-transparent">{firstName}</span>
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">Elige el espacio de trabajo con el que deseas continuar.</p>
        <div className="mt-6 grid gap-2 min-[360px]:grid-cols-2 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {modules.map((moduleAccess, index) => (
            <ModuleCard
              key={moduleAccess.code}
              moduleAccess={moduleAccess}
              index={index}
              lastUsed={moduleAccess.code === activeModule}
              reduce={reduce}
              onSelect={handleSelectModule}
            />
          ))}
        </div>
      </main>
    </div>
  );
};
