import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Loader2, Pencil, Tags, X } from 'lucide-react';
import { useEscapeStack } from '../../attendance/schedule/ModalShell';
import { QualityPrimaryButton } from '../ui/QualityPageHeader';
import { QUALITY, qGhostButton, qInput, qLabel, qualityGradient } from '../ui/qualityStyles';

interface CategoryFormModalProps {
  /** null = alta; con nombre = edición. */
  initialName: string | null;
  saving: boolean;
  onClose: () => void;
  onSubmit: (name: string) => void;
}

/** Modal emergente de Calidad para crear o renombrar una categoría. */
export const CategoryFormModal = ({ initialName, saving, onClose, onSubmit }: CategoryFormModalProps) => {
  const editing = initialName !== null;
  const [name, setName] = useState(initialName ?? '');
  useEscapeStack(onClose, saving);
  const unchanged = editing && name.trim() === initialName?.trim();

  return createPortal(
    <div
      className="module-switch-fade fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={editing ? 'Editar categoría' : 'Nueva categoría'}
      onClick={() => !saving && onClose()}
    >
      <form
        className="myv-rise w-full max-w-md overflow-hidden rounded-3xl bg-white/95 shadow-2xl ring-1 ring-white/60 backdrop-blur-xl"
        style={{ boxShadow: `0 40px 80px -30px ${QUALITY.glow}` }}
        onClick={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          if (!saving && !unchanged) onSubmit(name);
        }}
      >
        <div className="relative isolate overflow-hidden px-6 pb-6 pt-5 text-white" style={{ background: qualityGradient(125) }}>
          <span className="q-aurora pointer-events-none absolute -right-12 -top-16 -z-10 h-44 w-44 rounded-full bg-cyan-200/35 blur-2xl" aria-hidden />
          <Tags className="myv-float pointer-events-none absolute -bottom-4 right-6 -z-10 text-white/10" size={96} strokeWidth={1.2} aria-hidden />
          <div className="flex items-start justify-between gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/30 backdrop-blur">
              {editing ? <Pencil size={19} /> : <Tags size={20} />}
            </span>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-full p-1.5 text-white/80 transition hover:bg-white/15 hover:text-white disabled:opacity-40"
              aria-label="Cerrar"
            >
              <X size={18} />
            </button>
          </div>
          <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/70">Calidad · Categorías</p>
          <h2 className="text-xl font-semibold tracking-tight">{editing ? 'Editar categoría' : 'Nueva categoría'}</h2>
          <p className="mt-1 text-sm text-white/80">
            {editing ? 'El nuevo nombre se verá en todos los documentos de esta categoría.' : 'Se usará para clasificar los documentos del SGC.'}
          </p>
        </div>

        <div className="space-y-5 px-6 py-5">
          <div>
            <label className={qLabel} htmlFor="category-name">
              Nombre
            </label>
            <input
              id="category-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              onFocus={(event) => event.target.select()}
              autoFocus
              maxLength={120}
              className={qInput}
              placeholder="Ejemplo: Microbiología"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} disabled={saving} className={qGhostButton}>
              Cancelar
            </button>
            <QualityPrimaryButton type="submit" disabled={saving || unchanged || name.trim().length === 0}>
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />}
              {saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Crear categoría'}
            </QualityPrimaryButton>
          </div>
        </div>
      </form>
    </div>,
    document.body,
  );
};
