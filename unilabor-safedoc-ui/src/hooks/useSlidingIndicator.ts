import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

/**
 * Indicador que se desliza hasta el botón activo de un grupo (pestañas,
 * selectores, filtros). El contenedor debe ser `relative` y el indicador un
 * elemento `absolute left-0 top-0` dentro de él, detrás de los botones.
 * Se posiciona por estilos directos (sin re-render) y se recoloca si el grupo
 * cambia de tamaño o se acomoda en varias líneas.
 */
export const useSlidingIndicator = (activeKey: string) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  const items = useRef(new Map<string, HTMLElement>());
  const placedOnce = useRef(false);

  /** `animate` = viajar desde la posición anterior (solo al cambiar de opción). */
  const place = useCallback(
    (animate: boolean) => {
      const indicator = indicatorRef.current;
      const target = items.current.get(activeKey);
      if (!indicator) return;
      if (!target) {
        indicator.style.opacity = '0';
        return;
      }
      // La primera vez, o si solo cambió el tamaño del grupo, se coloca sin viajar.
      const instant = !animate || !placedOnce.current;
      if (instant) indicator.style.transition = 'none';
      indicator.style.width = `${target.offsetWidth}px`;
      indicator.style.height = `${target.offsetHeight}px`;
      indicator.style.transform = `translate(${target.offsetLeft}px, ${target.offsetTop}px)`;
      indicator.style.opacity = '1';
      placedOnce.current = true;
      if (instant) {
        void indicator.offsetWidth;
        requestAnimationFrame(() => {
          indicator.style.transition = '';
        });
      }
    },
    [activeKey],
  );

  useLayoutEffect(() => {
    place(true);
  }, [place]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => place(false));
    observer.observe(container);
    return () => observer.disconnect();
  }, [place]);

  /** `ref={itemRef(key)}` en cada botón del grupo. */
  const itemRef = useCallback(
    (key: string) => (node: HTMLElement | null) => {
      if (node) items.current.set(key, node);
      else items.current.delete(key);
    },
    [],
  );

  return { containerRef, indicatorRef, itemRef };
};

/** Clases base del indicador (agrega el color/forma en cada uso). */
export const SLIDING_INDICATOR_CLASS =
  'pointer-events-none absolute left-0 top-0 opacity-0 transition-[transform,width,height,background-color,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none';
