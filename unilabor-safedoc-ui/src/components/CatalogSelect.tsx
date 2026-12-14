import type { HelpdeskCatalogItem } from '../types/models';
import { SearchableSelect } from './SearchableSelect';

interface CatalogSelectProps {
  label: string;
  value: string;
  options: HelpdeskCatalogItem[];
  onChange: (value: string) => void;
}

/** Con más de 10 opciones el catálogo lleva buscador. */
const SEARCHABLE_FROM = 11;

const LABEL_CLASS = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]';

export const CatalogSelect = ({ label, value, options, onChange }: CatalogSelectProps) =>
  options.length >= SEARCHABLE_FROM ? (
    <div>
      <span className={LABEL_CLASS}>{label}</span>
      <SearchableSelect
        value={value}
        onChange={onChange}
        options={options.map((option) => ({ value: String(option.id), label: option.name }))}
        placeholder="Sin seleccionar"
        emptyLabel="Sin seleccionar"
        searchPlaceholder={`Buscar ${label.toLowerCase()}`}
      />
    </div>
  ) : (
    <label className="block">
      <span className={LABEL_CLASS}>{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-xl border border-[rgba(15,23,42,0.12)] bg-[rgba(248,250,252,0.95)] px-3 py-2.5 text-sm text-[var(--unilabor-ink)] outline-none transition focus:border-[var(--color-brand-300)] focus:ring-2 focus:ring-[color-mix(in_srgb,var(--color-brand-300)_20%,transparent)]"
      >
        <option value="">Sin seleccionar</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </label>
  );
