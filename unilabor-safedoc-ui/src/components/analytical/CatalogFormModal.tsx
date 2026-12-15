import { BookMarked, Layers } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { createAnalyticalCatalogItem, updateAnalyticalCatalogItem, type AnalyticalCatalogItem, type SimpleCatalogKind } from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { notifyError, notifySuccess } from '../../utils/notify';
import { QualityModal } from '../quality/ui/QualityModal';
import { qLabel } from '../quality/ui/qualityStyles';
import { AnalyticalPrimaryButton } from './ui/analyticalUi';
import { ANALYTICAL, EYEBROW, MODAL_HEIGHT_SMALL, aGhostButton, aInput } from './ui/analyticalStyles';
import { AreaHeading } from './ui/AreaLabel';

interface Props {
  kind: SimpleCatalogKind;
  /** null = alta. */
  item: AnalyticalCatalogItem | null;
  onClose: () => void;
  onSaved: () => void;
}

const FORM_ID = 'analytical-catalog-form';

const TEXT = {
  areas: { icon: Layers, noun: 'área', placeholder: 'Ej. Uroanálisis' },
  sources: { icon: BookMarked, noun: 'fuente', placeholder: 'Ej. Ricos 2014' },
};

/** Alta o edición de un área o de una fuente de especificación. */
export const CatalogFormModal = ({ kind, item, onClose, onSaved }: Props) => {
  const { icon, noun, placeholder } = TEXT[kind];
  const [name, setName] = useState(item?.name ?? '');
  const [saving, setSaving] = useState(false);
  const clean = name.trim();
  const canSave = clean.length >= 2 && clean !== item?.name;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!canSave || saving) return;
    setSaving(true);
    try {
      if (item) await updateAnalyticalCatalogItem(kind, item.id, { name: clean });
      else await createAnalyticalCatalogItem(kind, clean);
      notifySuccess(item ? 'Cambios guardados.' : `Se agregó «${clean}».`);
      onSaved();
    } catch (error) {
      notifyError(getApiErrorMessage(error, `No se pudo guardar ${kind === 'areas' ? 'el área' : 'la fuente'}.`));
      setSaving(false);
    }
  };

  return (
    <QualityModal
      icon={icon}
      eyebrow={EYEBROW}
      accent={ANALYTICAL}
      title={item ? `Editar ${noun}` : `Nueva ${noun}`}
      onClose={onClose}
      busy={saving}
      heightClass={MODAL_HEIGHT_SMALL}
      footer={
        <>
          <button type="button" className={aGhostButton} onClick={onClose} disabled={saving}>Cancelar</button>
          <AnalyticalPrimaryButton type="submit" form={FORM_ID} disabled={!canSave || saving}>{saving ? 'Guardando…' : 'Guardar'}</AnalyticalPrimaryButton>
        </>
      }
    >
      <form id={FORM_ID} className="space-y-4" onSubmit={(event) => void submit(event)}>
        <label className="block">
          <span className={qLabel}>Nombre</span>
          <input className={aInput} value={name} maxLength={80} placeholder={placeholder} autoFocus onChange={(e) => setName(e.target.value)} />
        </label>
        {kind === 'areas' && clean.length >= 2 && (
          <div>
            <span className={qLabel}>Así se verá</span>
            <AreaHeading area={clean} />
          </div>
        )}
      </form>
    </QualityModal>
  );
};
