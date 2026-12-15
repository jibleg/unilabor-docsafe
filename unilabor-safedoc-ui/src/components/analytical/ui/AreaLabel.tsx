import type { ReactNode } from 'react';
import { areaStyle } from './areaStyles';

/** Recuadro de color con el ícono del área. */
export const AreaIcon = ({ area, size = 'md' }: { area: string; size?: 'md' | 'lg' }) => {
  const { icon: Icon, solid } = areaStyle(area);
  return (
    <span className={`inline-flex shrink-0 items-center justify-center text-white ${solid} ${size === 'lg' ? 'h-9 w-9 rounded-xl' : 'h-6 w-6 rounded-lg'}`} aria-hidden>
      <Icon size={size === 'lg' ? 18 : 14} />
    </span>
  );
};

interface HeadingProps {
  area: string;
  /** Analitos del grupo. */
  count?: number;
  /** Acciones a la derecha («Elegir todos»). */
  actions?: ReactNode;
  /** El contenedor ya trae el fondo (renglón de tabla o franja completa). */
  bare?: boolean;
}

/** Encabezado de un grupo de analitos del área. */
export const AreaHeading = ({ area, count, actions, bare = false }: HeadingProps) => {
  const { text, tint } = areaStyle(area);
  return (
    <div className={`flex min-w-0 items-center gap-2.5 ${bare ? '' : `rounded-xl px-2.5 py-2 ${tint}`}`}>
      <AreaIcon area={area} />
      <span className={`min-w-0 truncate text-sm font-semibold normal-case tracking-normal ${text}`}>{area}</span>
      {count !== undefined && (
        <span className={`shrink-0 text-xs font-medium normal-case tabular-nums tracking-normal ${text}`}>
          {count} {count === 1 ? 'analito' : 'analitos'}
        </span>
      )}
      {actions && <span className="ml-auto shrink-0">{actions}</span>}
    </div>
  );
};

/** Área dentro de un renglón o encabezado: etiqueta con su ícono y color. */
export const AreaTag = ({ area }: { area: string }) => {
  const { icon: Icon, text, tint } = areaStyle(area);
  return (
    <span className={`inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 align-middle text-xs font-semibold ${text} ${tint}`}>
      <Icon size={12} className="shrink-0" aria-hidden />
      <span className="truncate">{area}</span>
    </span>
  );
};
