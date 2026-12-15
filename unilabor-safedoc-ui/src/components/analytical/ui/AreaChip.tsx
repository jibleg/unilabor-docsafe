import { X } from 'lucide-react';
import { areaStyle } from './areaStyles';

/** Área por la que se llegó filtrando desde otra página; se quita con la X. */
export const AreaChip = ({ area, onClear }: { area: string; onClear: () => void }) => {
  const { icon: Icon, text, tint } = areaStyle(area);
  return (
    <span className={`inline-flex h-[42px] items-center gap-2 rounded-xl pl-3.5 pr-2 text-sm font-semibold ${text} ${tint}`}>
      <Icon size={16} aria-hidden />
      {area}
      <button type="button" className="rounded-md p-1 transition hover:bg-white/80" onClick={onClear} aria-label={`Quitar el filtro ${area}`} title="Ver todas las áreas">
        <X size={14} />
      </button>
    </span>
  );
};
