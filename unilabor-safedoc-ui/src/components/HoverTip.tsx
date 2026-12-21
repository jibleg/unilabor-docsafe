import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface HoverTipProps {
  content: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Tooltip oscuro como el de los iconos de modulo (ModuleSwitcher), pero pintado
 * en el body con posicion fija: asi no lo recorta un contenedor con scroll
 * (modales, drawers). Aparece arriba del texto al pasar el cursor o enfocarlo.
 */
export const HoverTip = ({ content, children, className = '' }: HoverTipProps) => {
  const [anchor, setAnchor] = useState<{ left: number; top: number } | null>(null);
  const show = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    setAnchor({ left: rect.left, top: rect.top });
  };
  return (
    <span
      className={`cursor-help underline decoration-dotted underline-offset-2 ${className}`}
      tabIndex={0}
      onMouseEnter={(event) => show(event.currentTarget)}
      onMouseLeave={() => setAnchor(null)}
      onFocus={(event) => show(event.currentTarget)}
      onBlur={() => setAnchor(null)}
    >
      {children}
      {anchor
        ? createPortal(
            <span
              role="tooltip"
              className="pointer-events-none fixed z-[70] block max-w-xs -translate-y-full rounded-lg bg-slate-900 px-2.5 py-1.5 text-left text-xs font-medium text-white shadow-lg"
              style={{ left: Math.max(8, Math.min(anchor.left, window.innerWidth - 328)), top: anchor.top - 8 }}
            >
              {content}
              <span className="absolute -bottom-1 left-4 h-2 w-2 rotate-45 bg-slate-900" aria-hidden="true" />
            </span>,
            document.body,
          )
        : null}
    </span>
  );
};
