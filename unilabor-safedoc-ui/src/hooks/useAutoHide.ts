import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Visible al montar y oculto tras `delayMs` sin uso. `hold` lo muestra y detiene
 * la cuenta (cursor o foco encima); `release` la reinicia al salir.
 */
export const useAutoHide = (delayMs: number) => {
  const [open, setOpen] = useState(true);
  const timer = useRef<number | undefined>(undefined);

  const release = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(false), delayMs);
  }, [delayMs]);

  const hold = useCallback(() => {
    window.clearTimeout(timer.current);
    setOpen(true);
  }, []);

  useEffect(() => {
    release();
    return () => window.clearTimeout(timer.current);
  }, [release]);

  return { open, hold, release };
};
