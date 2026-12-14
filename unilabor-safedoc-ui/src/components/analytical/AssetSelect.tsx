import type { AssetOption } from '../../api/service.api-analytical';
import { SearchableSelect } from '../SearchableSelect';

interface Props {
  assets: AssetOption[];
  value: string;
  onChange: (value: string) => void;
}

/** Equipo de la sucursal: lista larga (cientos de activos), por eso lleva buscador. */
export const AssetSelect = ({ assets, value, onChange }: Props) => (
  <SearchableSelect
    tone="analytical"
    value={value}
    onChange={onChange}
    options={assets.map((asset) => ({ value: String(asset.id), label: asset.label }))}
    placeholder="Sin equipo especificado"
    emptyLabel="Sin equipo especificado"
    searchPlaceholder="Buscar equipo"
  />
);
