import { useEffect, useRef, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Al cambiar de pantalla: barra fina en el color del modulo y aparicion suave del
 * contenido. Solo anima la opacidad (no transform), para que los modales y
 * drawers `fixed` de la pagina nunca queden anclados a este contenedor.
 * No remonta la pagina: conserva su estado.
 */
export const RouteTransition = ({ children }: { children: ReactNode }) => {
  const { pathname } = useLocation();
  const contentRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const elements = [contentRef.current, barRef.current];
    for (const element of elements) {
      if (!element) continue;
      const name = element === barRef.current ? 'sd-route-bar' : 'sd-page-in';
      element.classList.remove(name);
      // Reinicia la animacion de CSS sin remontar el arbol.
      void element.offsetWidth;
      element.classList.add(name);
    }
    // Solo la llegada a la pantalla se anima: lo que se monte despues (modales,
    // drawers, filas nuevas) aparece con su propia transicion, sin retraso.
    const timer = window.setTimeout(() => contentRef.current?.classList.remove('sd-page-in'), 900);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  return (
    <>
      <div ref={barRef} className="sd-route-bar pointer-events-none fixed inset-x-0 top-0 z-[70] h-[3px] bg-[var(--mod)]" aria-hidden="true" />
      <div ref={contentRef}>
        {children}
      </div>
    </>
  );
};
