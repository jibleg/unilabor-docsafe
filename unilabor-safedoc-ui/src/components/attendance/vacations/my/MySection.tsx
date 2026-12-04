import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

interface MySectionProps {
  icon: LucideIcon;
  /** Degradado del chip del icono: [desde, hasta]. */
  colors: [string, string];
  title?: string;
  subtitle?: string;
  /** Retardo de la animacion de entrada (ms), para escalonar secciones. */
  delay?: number;
  className?: string;
  children: ReactNode;
}

const IconChip = ({ icon: Icon, colors, className = '' }: { icon: LucideIcon; colors: [string, string]; className?: string }) => (
  <span
    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-lg ${className}`}
    style={{ background: `linear-gradient(135deg, ${colors[0]}, ${colors[1]})`, boxShadow: `0 8px 18px -8px ${colors[1]}` }}
    aria-hidden="true"
  >
    <Icon size={18} />
  </span>
);

/** Tarjeta de seccion de Mis vacaciones: franja de color arriba, chip de icono con degradado y entrada animada. */
export const MySection = ({ icon: Icon, colors, title, subtitle, delay = 0, className = '', children }: MySectionProps) => (
  <section
    className={`myv-rise relative overflow-hidden rounded-3xl border border-white/70 bg-white/95 p-5 shadow-xl shadow-[rgba(0,65,106,0.08)] ${className}`}
    style={{ animationDelay: `${delay}ms` }}
  >
    <span className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, ${colors[0]}, ${colors[1]})` }} aria-hidden="true" />
    <span
      className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full opacity-[0.08] blur-2xl"
      style={{ background: colors[0] }}
      aria-hidden="true"
    />
    {title ? (
      <div className="mb-3 flex items-center gap-3">
        <IconChip icon={Icon} colors={colors} />
        <div>
          <h2 className="text-sm font-bold text-[var(--unilabor-ink)]">{title}</h2>
          {subtitle ? <p className="text-[11px] text-[var(--unilabor-neutral)]">{subtitle}</p> : null}
        </div>
      </div>
    ) : (
      // Sin titulo (el contenido trae el suyo): el chip va en la esquina.
      <IconChip icon={Icon} colors={colors} className="absolute right-4 top-4" />
    )}
    {/* Sin titulo, el contenido deja libre la esquina del chip. */}
    {title ? children : <div className="[&>*>*:first-child]:pr-12">{children}</div>}
  </section>
);
