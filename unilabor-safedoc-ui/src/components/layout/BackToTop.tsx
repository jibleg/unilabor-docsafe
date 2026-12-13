import { ArrowUp } from 'lucide-react';
import { useEffect, useState } from 'react';

/** Boton flotante para volver al inicio de la pagina en pantallas largas. */
export const BackToTop = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 600);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!visible) return null;
  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className="sd-pop fixed bottom-24 right-6 z-40 inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--mod)] text-white shadow-lg transition hover:bg-[var(--mod-strong)]"
      title="Volver arriba"
      aria-label="Volver arriba"
    >
      <ArrowUp size={18} aria-hidden="true" />
    </button>
  );
};
