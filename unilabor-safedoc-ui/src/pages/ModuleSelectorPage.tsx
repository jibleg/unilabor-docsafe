import { ArrowUpRight, LogOut, Sparkles } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../store/useAuthStore';
import { AuroraBackground } from '../components/brand/AuroraBackground';
import { moduleGradient, moduleVisuals } from '../components/brand/moduleVisuals';
import type { ModuleAccess, ModuleCode } from '../types/models';
import { getModuleHomePath } from '../utils/modules';
import { confirmAction } from '../utils/confirm';

const greeting = (date: Date): string => {
  const hour = date.getHours();
  if (hour < 12) return 'Buenos días';
  if (hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
};

const ModuleCard = ({
  moduleAccess,
  index,
  lastUsed,
  reduce,
  onSelect,
}: {
  moduleAccess: ModuleAccess;
  index: number;
  lastUsed: boolean;
  reduce: boolean;
  onSelect: (moduleCode: ModuleCode) => void;
}) => {
  const visual = moduleVisuals[moduleAccess.code];
  const Icon = visual.icon;
  const gradient = moduleGradient(visual);

  return (
    <motion.button
      type="button"
      onClick={() => onSelect(moduleAccess.code)}
      initial={reduce ? false : { opacity: 0, y: 28, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.5, delay: reduce ? 0 : 0.12 + index * 0.08, ease: [0.22, 1, 0.36, 1] }}
      whileHover={reduce ? undefined : { y: -6 }}
      whileTap={{ scale: 0.98 }}
      className="group relative flex min-h-[15.5rem] w-full flex-col overflow-hidden rounded-3xl border border-white/70 bg-white/75 p-6 text-left shadow-[0_18px_50px_-20px_rgba(15,23,42,0.35)] backdrop-blur-xl transition-shadow duration-300 focus:outline-none focus-visible:ring-4 focus-visible:ring-[rgba(30,115,180,0.35)]"
      style={{ ['--glow' as string]: visual.glow }}
      aria-label={`Entrar a ${visual.name ?? moduleAccess.name}`}
    >
      {/* Barra de color superior y resplandor al pasar el raton */}
      <span className="absolute inset-x-0 top-0 h-1.5" style={{ background: gradient }} aria-hidden="true" />
      <span
        className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full opacity-40 blur-3xl transition-opacity duration-500 group-hover:opacity-80"
        style={{ background: visual.glow }}
        aria-hidden="true"
      />
      {/* Icono grande decorativo */}
      <Icon
        className="pointer-events-none absolute -bottom-6 -right-4 h-36 w-36 opacity-[0.06] transition-transform duration-700 group-hover:-rotate-6 group-hover:scale-110"
        style={{ color: visual.to }}
        strokeWidth={1.5}
        aria-hidden="true"
      />
      {/* Reflejo que cruza el card */}
      {!reduce ? (
        <span
          className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/60 to-transparent opacity-0 transition-all duration-700 group-hover:left-[120%] group-hover:opacity-100"
          aria-hidden="true"
        />
      ) : null}

      <div className="relative flex items-start justify-between gap-3">
        <motion.span
          className="flex h-14 w-14 items-center justify-center rounded-2xl text-white shadow-lg"
          style={{ background: gradient, boxShadow: `0 12px 28px -8px ${visual.glow}` }}
          whileHover={reduce ? undefined : { rotate: [0, -8, 8, 0], transition: { duration: 0.5 } }}
        >
          <Icon size={26} strokeWidth={2} aria-hidden="true" />
        </motion.span>
        <div className="flex flex-col items-end gap-1.5">
          {lastUsed ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[rgba(15,23,42,0.08)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--color-brand-700)]">
              <Sparkles size={11} aria-hidden="true" /> Último usado
            </span>
          ) : null}
          <span className="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white" style={{ background: gradient }}>
            {moduleAccess.role}
          </span>
        </div>
      </div>

      <p className="relative mt-5 text-[11px] font-bold uppercase tracking-[0.24em]" style={{ color: visual.to }}>
        {visual.eyebrow}
      </p>
      <h2 className="relative mt-1.5 text-2xl font-black leading-tight text-[var(--unilabor-ink)]">{visual.name ?? moduleAccess.name}</h2>
      <p className="relative mt-2.5 text-sm leading-6 text-[var(--unilabor-neutral)]">{visual.description}</p>

      <div className="relative mt-auto flex items-center justify-between pt-5">
        <span className="text-sm font-semibold" style={{ color: visual.to }}>
          Entrar al módulo
        </span>
        <span
          className="flex h-10 w-10 items-center justify-center rounded-full text-white shadow-md transition-transform duration-300 group-hover:rotate-45 group-hover:scale-110"
          style={{ background: gradient }}
          aria-hidden="true"
        >
          <ArrowUpRight size={18} />
        </span>
      </div>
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

  return (
    <div className="relative min-h-screen overflow-hidden bg-[linear-gradient(160deg,#f8fbfd_0%,#eef4fb_45%,#e6eef8_100%)] px-6 py-10 text-[var(--unilabor-ink)]">
      <AuroraBackground reduce={reduce} />

      <div className="relative mx-auto max-w-6xl">
        <motion.header
          initial={reduce ? false : { opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between"
        >
          <div className="max-w-2xl">
            <div className="flex items-center gap-3">
              <img src="/icono-UNILABOR.png" alt="UNILABOR" className="h-11 w-11 rounded-2xl bg-white p-1.5 shadow-md" />
              <p className="text-xs font-bold uppercase tracking-[0.28em] text-[var(--color-brand-500)]">SafeDoc · UNILABOR</p>
            </div>
            <h1 className="mt-6 text-4xl font-black leading-tight sm:text-5xl">
              <span className="text-[var(--color-brand-700)]">{greeting(now)}, </span>
              <span className="bg-gradient-to-r from-[#1e73b4] via-[#8b5cf6] to-[#ec4899] bg-clip-text text-transparent">{firstName}</span>
            </h1>
            <p className="mt-3 text-base leading-7 text-[var(--unilabor-neutral)]">
              Elige el espacio de trabajo con el que deseas continuar.
            </p>
          </div>
          <div className="flex items-stretch gap-3">
            <div className="rounded-2xl border border-white/70 bg-white/70 px-4 py-3 text-right shadow-sm backdrop-blur">
              <p className="text-xs font-semibold text-[var(--unilabor-neutral)]">{today}</p>
              <p className="mt-0.5 text-sm font-bold text-[var(--color-brand-700)]">{availableModules.length} módulos disponibles</p>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="group inline-flex items-center gap-2.5 rounded-2xl bg-gradient-to-br from-rose-500 to-red-600 px-5 text-sm font-bold text-white shadow-[0_12px_28px_-10px_rgba(225,29,72,0.65)] transition duration-200 hover:-translate-y-0.5 hover:from-rose-600 hover:to-red-700 hover:shadow-[0_16px_32px_-10px_rgba(225,29,72,0.75)] focus:outline-none focus-visible:ring-4 focus-visible:ring-rose-500/35 active:translate-y-0"
            >
              <LogOut size={18} strokeWidth={2.4} className="transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
              Cerrar sesión
            </button>
          </div>
        </motion.header>

        <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 xl:grid-cols-3">
          {availableModules.map((moduleAccess, index) => (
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
      </div>
    </div>
  );
};
