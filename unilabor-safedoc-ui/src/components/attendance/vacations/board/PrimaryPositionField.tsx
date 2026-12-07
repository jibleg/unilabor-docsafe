import { useState } from 'react';
import { setPrimaryPosition } from '../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import { SearchableSelect, type SearchableOption } from '../../../SearchableSelect';
import { notifyError, notifySuccess } from '../../../../utils/notify';

interface PrimaryPositionFieldProps {
  employeeId: number;
  employeeName: string;
  positionId: number | null;
  /** Nombre del puesto que se muestra si no se puede editar. */
  positionLabel: string | null;
  options: SearchableOption[];
  editable: boolean;
  onSaved: () => void;
}

/**
 * Puesto principal del colaborador (uno, del catalogo). La regla de vacaciones
 * «nadie mas del mismo puesto a la vez» se revisa con este puesto en todas las
 * sucursales. Se guarda al elegirlo.
 */
export const PrimaryPositionField = ({ employeeId, employeeName, positionId, positionLabel, options, editable, onSaved }: PrimaryPositionFieldProps) => {
  const [saving, setSaving] = useState(false);
  if (!editable) {
    return positionId ? <span>{positionLabel}</span> : <span className="text-amber-700">Sin puesto principal</span>;
  }
  const save = async (value: string) => {
    setSaving(true);
    try {
      await setPrimaryPosition(employeeId, value ? Number(value) : null);
      notifySuccess(value ? `Puesto principal de ${employeeName} guardado.` : `Se quitó el puesto principal de ${employeeName}.`);
      onSaved();
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo guardar el puesto principal.'));
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className={`max-w-[16rem] ${positionId ? '' : 'rounded-xl ring-1 ring-amber-400'}`} onClick={(event) => event.stopPropagation()}>
      <SearchableSelect
        value={positionId ? String(positionId) : ''}
        options={options}
        onChange={(value) => void save(value)}
        placeholder="Sin puesto principal"
        emptyLabel="Sin puesto principal"
        searchPlaceholder="Buscar puesto…"
        disabled={saving}
        size="compact"
      />
    </div>
  );
};
