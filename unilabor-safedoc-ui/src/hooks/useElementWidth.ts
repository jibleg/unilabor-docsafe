import { useLayoutEffect, useRef, useState } from 'react';

const FALLBACK_WIDTH = 640;

/** Ancho real de un elemento: dibujada a esa medida, una gráfica conserva el tamaño del texto en cualquier tarjeta. */
export const useElementWidth = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(FALLBACK_WIDTH);
  // Antes de pintar: con el ancho provisional, la gráfica se vería estirada un instante y la tarjeta daría un salto.
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    const initial = ref.current.clientWidth;
    if (initial > 0) setWidth(initial);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (entry && entry.contentRect.width > 0) setWidth(entry.contentRect.width);
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
};
