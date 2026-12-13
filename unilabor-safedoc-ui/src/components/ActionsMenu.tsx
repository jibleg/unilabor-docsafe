import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical } from 'lucide-react';
import { MENU_WIDTH, VIEWPORT_MARGIN, resolveMenuPosition } from './actionsMenuPosition';

export interface ActionMenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}

export const ActionsMenu = ({ items }: { items: ActionMenuItem[] }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const handlePointer = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };
    const handleDismiss = () => setOpen(false);
    document.addEventListener('mousedown', handlePointer);
    window.addEventListener('scroll', handleDismiss, true);
    window.addEventListener('resize', handleDismiss);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      window.removeEventListener('scroll', handleDismiss, true);
      window.removeEventListener('resize', handleDismiss);
    };
  }, [open]);

  // Se reposiciona con el menu ya en el DOM: antes de pintarlo no se conoce su
  // alto, que depende de cuantas acciones tenga la fila.
  useLayoutEffect(() => {
    if (!open || !menuRef.current || !buttonRef.current) {
      return;
    }
    const menuRect = menuRef.current.getBoundingClientRect();
    const buttonRect = buttonRef.current.getBoundingClientRect();
    const next = resolveMenuPosition(buttonRect, menuRect.height, {
      width: window.innerWidth,
      height: window.innerHeight,
    });

    setPos((current) =>
      current.top === next.top && current.left === next.left ? current : next,
    );
  }, [open]);

  const toggle = () => {
    if (!open && buttonRef.current) {
      // Posicion tentativa; el efecto de arriba la corrige si no cabe.
      const rect = buttonRef.current.getBoundingClientRect();
      setPos({ top: rect.bottom + 4, left: Math.max(VIEWPORT_MARGIN, rect.right - MENU_WIDTH) });
    }
    setOpen((current) => !current);
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-label="Acciones"
        className="inline-flex items-center justify-center rounded-lg border border-[rgba(15,23,42,0.12)] bg-white/90 p-1.5 text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)]"
      >
        <MoreVertical size={16} />
      </button>
      {open
        ? createPortal(
            <div
              ref={menuRef}
              style={{
                position: 'fixed',
                top: pos.top,
                left: pos.left,
                width: MENU_WIDTH,
                maxHeight: `calc(100vh - ${VIEWPORT_MARGIN * 2}px)`,
              }}
              className="z-50 overflow-y-auto rounded-xl border border-[rgba(15,23,42,0.12)] bg-white py-1 shadow-2xl shadow-[rgba(15,23,42,0.18)]"
            >
              {items.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false);
                    item.onClick();
                  }}
                  className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium transition disabled:opacity-50 ${
                    item.danger
                      ? 'text-[#b02a2a] hover:bg-[rgba(190,40,40,0.08)]'
                      : 'text-[var(--unilabor-ink)] hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)]'
                  }`}
                >
                  {item.icon}
                  {item.label}
                </button>
              ))}
            </div>,
            document.body,
          )
        : null}
    </>
  );
};
