import { useEffect } from 'react';

// Bloqueo del scroll de la página mientras haya un modal o drawer abierto.
// Lleva la cuenta de los superpuestos para que, al cerrarse uno encima de
// otro, la página no se desbloquee antes de tiempo. Usa <html> para no chocar
// con los componentes que ya ajustan body.style.overflow por su cuenta.
let locks = 0;
let savedOverflow = '';
let savedPaddingRight = '';

const lock = () => {
  const root = document.documentElement;
  if (locks === 0) {
    savedOverflow = root.style.overflow;
    savedPaddingRight = root.style.paddingRight;
    // Compensa el ancho de la barra para que el contenido no "salte" al ocultarla.
    const scrollbar = window.innerWidth - root.clientWidth;
    if (scrollbar > 0) root.style.paddingRight = `${scrollbar}px`;
    root.style.overflow = 'hidden';
  }
  locks += 1;
};

const unlock = () => {
  locks = Math.max(0, locks - 1);
  if (locks === 0) {
    const root = document.documentElement;
    root.style.overflow = savedOverflow;
    root.style.paddingRight = savedPaddingRight;
  }
};

/** Mientras `active` sea verdadero, la página de fondo no se desplaza. */
export const useScrollLock = (active = true): void => {
  useEffect(() => {
    if (!active || typeof document === 'undefined') return undefined;
    lock();
    return unlock;
  }, [active]);
};
