import { useMemo, useState } from 'react';
import { Loader2, PencilLine, Plus } from 'lucide-react';
import type { HelpdeskCatalogs, HelpdeskLifecycleEvent, HelpdeskLifecycleEventPayload } from '../../types/models';
import { DateField } from '../DateField';
import { SearchableSelect } from '../SearchableSelect';

interface LifecycleEventFormProps {
  catalogs: HelpdeskCatalogs;
  saving: boolean;
  onSubmit: (payload: HelpdeskLifecycleEventPayload) => void;
  /** Evento a corregir: precarga los campos y bloquea el tipo (define efectos sobre el activo). */
  initialEvent?: HelpdeskLifecycleEvent | null;
}

const inputClass =
  'w-full rounded-xl border border-[rgba(15,23,42,0.14)] bg-white px-3 py-2 text-sm text-[var(--unilabor-ink)] outline-none focus:border-[var(--color-brand-300)]';
const labelClass = 'mb-1 block text-xs font-semibold text-[var(--unilabor-neutral)]';

const todayIso = () => new Date().toISOString().slice(0, 10);

export const LifecycleEventForm = ({ catalogs, saving, onSubmit, initialEvent = null }: LifecycleEventFormProps) => {
  const isEdit = initialEvent !== null;
  const [eventTypeId, setEventTypeId] = useState<number | ''>(initialEvent?.event_type_id ?? '');
  const [eventDate, setEventDate] = useState(initialEvent?.event_date ?? todayIso());
  const [title, setTitle] = useState(initialEvent?.title ?? '');
  const [description, setDescription] = useState(initialEvent?.description ?? '');
  const [supplierId, setSupplierId] = useState<number | ''>(initialEvent?.supplier_id ?? '');
  const [provider, setProvider] = useState(initialEvent?.performed_by_provider ?? '');
  const [cost, setCost] = useState(
    initialEvent?.cost !== null && initialEvent?.cost !== undefined ? String(initialEvent.cost) : '',
  );
  const [disposalReasonId, setDisposalReasonId] = useState<number | ''>(initialEvent?.disposal_reason_id ?? '');
  const [toLocationId, setToLocationId] = useState<number | ''>(initialEvent?.to_location_id ?? '');
  const [calibrationCert, setCalibrationCert] = useState(initialEvent?.calibration_certificate_no ?? '');
  const [calibrationDue, setCalibrationDue] = useState(initialEvent?.calibration_due_on ?? '');
  const [notes, setNotes] = useState(initialEvent?.notes ?? '');

  const selectedCode = useMemo(
    () => catalogs.lifecycle_event_types.find((t) => t.id === eventTypeId)?.code ?? '',
    [catalogs.lifecycle_event_types, eventTypeId],
  );

  const isCalibration = selectedCode === 'CALIBRATION';
  const isRelocation = selectedCode === 'RELOCATION';
  const isDecommission = selectedCode === 'DECOMMISSION';
  const showSupplier = ['ACQUISITION', 'MAINTENANCE', 'CALIBRATION'].includes(selectedCode);

  const submit = () => {
    if (!eventTypeId || !eventDate || !title.trim()) {
      return;
    }
    onSubmit({
      event_type_id: Number(eventTypeId),
      event_date: eventDate,
      title: title.trim(),
      description: description.trim() || null,
      supplier_id: showSupplier && supplierId ? Number(supplierId) : null,
      performed_by_provider: provider.trim() || null,
      cost: cost ? Number(cost) : null,
      disposal_reason_id: isDecommission && disposalReasonId ? Number(disposalReasonId) : null,
      from_location_id: initialEvent?.from_location_id ?? null,
      performed_by_employee_id: initialEvent?.performed_by_employee_id ?? null,
      maintenance_order_id: initialEvent?.maintenance_order_id ?? null,
      ticket_id: initialEvent?.ticket_id ?? null,
      currency: initialEvent?.currency ?? null,
      to_location_id: isRelocation && toLocationId ? Number(toLocationId) : null,
      calibration_certificate_no: isCalibration ? calibrationCert.trim() || null : null,
      calibration_due_on: isCalibration ? calibrationDue || null : null,
      notes: notes.trim() || null,
    });
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div>
          <label className={labelClass}>Tipo de evento *</label>
          <select
            className={`${inputClass} disabled:cursor-not-allowed disabled:opacity-60`}
            value={eventTypeId}
            disabled={isEdit}
            title={isEdit ? 'El tipo de un evento registrado no puede cambiarse' : undefined}
            onChange={(e) => setEventTypeId(e.target.value ? Number(e.target.value) : '')}
          >
            <option value="">Selecciona...</option>
            {catalogs.lifecycle_event_types.map((t) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>Fecha del evento *</label>
          <DateField inputClassName={inputClass} value={eventDate} onChange={(value) => setEventDate(value)} />
        </div>
      </div>

      <div>
        <label className={labelClass}>Titulo *</label>
        <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ej. Compra inicial, Mantenimiento preventivo..." />
      </div>

      <div>
        <label className={labelClass}>Descripcion</label>
        <textarea className={inputClass} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>

      {showSupplier ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div>
            <label className={labelClass}>Proveedor</label>
            <SearchableSelect
              value={supplierId === '' ? '' : String(supplierId)}
              onChange={(value) => setSupplierId(value ? Number(value) : '')}
              options={catalogs.suppliers.map((s) => ({ value: String(s.id), label: s.name }))}
              placeholder="Sin proveedor del catalogo"
              emptyLabel="Sin proveedor del catalogo"
              searchPlaceholder="Buscar proveedor"
            />
          </div>
          <div>
            <label className={labelClass}>Tecnico / Proveedor (texto)</label>
            <input className={inputClass} value={provider} onChange={(e) => setProvider(e.target.value)} placeholder="Nombre del tecnico externo" />
          </div>
          <div>
            <label className={labelClass}>Costo (MXN)</label>
            <input type="number" min="0" step="0.01" className={inputClass} value={cost} onChange={(e) => setCost(e.target.value)} />
          </div>
        </div>
      ) : null}

      {isCalibration ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <label className={labelClass}>No. de certificado de calibracion</label>
            <input className={inputClass} value={calibrationCert} onChange={(e) => setCalibrationCert(e.target.value)} />
          </div>
          <div>
            <label className={labelClass}>Vigencia / proxima calibracion</label>
            <DateField inputClassName={inputClass} value={calibrationDue} onChange={(value) => setCalibrationDue(value)} />
          </div>
        </div>
      ) : null}

      {isRelocation ? (
        <div>
          <label className={labelClass}>Nueva ubicacion</label>
          <SearchableSelect
            value={toLocationId === '' ? '' : String(toLocationId)}
            onChange={(value) => setToLocationId(value ? Number(value) : '')}
            options={catalogs.locations.map((l) => ({ value: String(l.id), label: l.name }))}
            placeholder="Selecciona ubicacion..."
            emptyLabel="Sin ubicacion"
            searchPlaceholder="Buscar ubicacion"
          />
        </div>
      ) : null}

      {isDecommission && !isEdit ? (
        <div>
          <label className={labelClass}>Motivo de baja</label>
          <select className={inputClass} value={disposalReasonId} onChange={(e) => setDisposalReasonId(e.target.value ? Number(e.target.value) : '')}>
            <option value="">Selecciona motivo...</option>
            {catalogs.disposal_reasons.map((r) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
          <p className="mt-1 text-xs text-[var(--unilabor-neutral)]">Al registrar la baja el sistema generara el acta en PDF y dara de baja el equipo.</p>
        </div>
      ) : null}

      <div>
        <label className={labelClass}>Observaciones</label>
        <textarea className={inputClass} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      <button
        type="button"
        onClick={submit}
        disabled={saving || !eventTypeId || !title.trim()}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--color-brand-700)] px-3 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
      >
        {saving ? <Loader2 size={16} className="animate-spin" /> : isEdit ? <PencilLine size={16} /> : <Plus size={16} />}
        {isEdit ? 'Guardar cambios' : 'Registrar evento'}
      </button>
    </div>
  );
};
