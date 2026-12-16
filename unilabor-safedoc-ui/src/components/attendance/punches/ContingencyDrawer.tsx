import { useRef, useState, type FormEvent } from 'react';
import { FileDown, Loader2, Save } from 'lucide-react';
import type { AttendanceBranch } from '../../../api/service.api-attendance-common';
import {
  captureContingency, downloadContingencySheet, getContingencyRoster, type ContingencyPerson,
} from '../../../api/service.api-attendance-contingencies';
import { getAttendanceEmployeeOption } from '../../../api/service.api-attendance-days';
import { getApiErrorMessage } from '../../../api/service';
import { notifyError, notifySuccess, notifyWarning } from '../../../utils/notify';
import { matchesSearch } from '../../../utils/search';
import { DateField } from '../../DateField';
import { inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from '../employees/ui';
import { AttachmentPicker } from '../incidents/AttachmentPicker';
import { DrawerShell } from '../schedule/DrawerShell';
import { ATTENDANCE_MIN_DATE, todayIso } from '../shared/format';
import { CONTINGENCY_FIELDS, EMPTY_TIMES, toContingencyRows, validateContingency, type ContingencyTimes } from './contingencyHelpers';
import { EmployeePicker } from './EmployeePicker';
import { MAX_JUSTIFICATION } from './punchHelpers';

const FORM_ID = 'contingency-form';
const SEARCH_FROM = 10;

interface FormProps {
  branches: AttendanceBranch[];
  saving: boolean;
  setSaving: (value: boolean) => void;
  onDone: () => void;
}

const ContingencyForm = ({ branches, saving, setSaving, onDone }: FormProps) => {
  const [branchId, setBranchId] = useState('');
  const [date, setDate] = useState('');
  const [reason, setReason] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [people, setPeople] = useState<ContingencyPerson[]>([]);
  const [loading, setLoading] = useState(false);
  const [times, setTimes] = useState<Record<number, ContingencyTimes>>({});
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const lastBranch = useRef('');

  const pickBranch = async (next: string) => {
    lastBranch.current = next;
    setBranchId(next);
    setTimes({});
    setPeople([]);
    if (!next) return;
    setLoading(true);
    try {
      const roster = await getContingencyRoster(next);
      if (lastBranch.current === next) setPeople(roster);
    } catch (err) {
      if (lastBranch.current === next) notifyError(getApiErrorMessage(err, 'No se pudo cargar el personal de la sucursal.'));
    } finally {
      if (lastBranch.current === next) setLoading(false);
    }
  };

  const addPerson = async (id: string) => {
    if (!id || people.some((person) => String(person.id) === id)) return;
    const found = await getAttendanceEmployeeOption(Number(id));
    if (!found) return notifyError('No se pudo agregar al colaborador.');
    setPeople((list) => (list.some((person) => person.id === found.id) ? list : [...list, { id: found.id, full_name: found.full_name, number: found.device_employee_number }]));
  };

  const setTime = (id: number, key: keyof ContingencyTimes, value: string) =>
    setTimes((current) => ({ ...current, [id]: { ...(current[id] ?? EMPTY_TIMES), [key]: value } }));

  const rows = toContingencyRows(times);
  const visible = people.filter((person) => matchesSearch(search, person.full_name, person.number));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const [file] = files;
    const invalid = validateContingency({ branchId, date, reason, rows, file: file ?? null });
    setError(invalid ?? '');
    if (invalid || !file) return;
    setSaving(true);
    try {
      const result = await captureContingency({ branch_id: branchId, work_date: date, reason: reason.trim(), rows, file });
      notifySuccess(`Contingencia guardada: ${result.people} ${result.people === 1 ? 'persona' : 'personas'}, ${result.punches} registros.`);
      if (!result.recalculated) notifyWarning('No se recalcularon los días. Recalcúlalos desde Días.');
      onDone();
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudo guardar la contingencia.'));
    } finally {
      setSaving(false);
    }
  };

  const downloadSheet = () => downloadContingencySheet(branchId, date).catch(() => notifyError('No se pudo descargar la hoja.'));

  return (
    <form id={FORM_ID} className="space-y-4" onSubmit={(event) => void submit(event)}>
      <div className="grid gap-3 sm:grid-cols-3">
        <label>
          <span className={labelClass}>Sucursal</span>
          <select className={`${inputClass} h-[42px]`} value={branchId} disabled={saving} onChange={(event) => void pickBranch(event.target.value)}>
            <option value="">Selecciona</option>
            {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select>
        </label>
        <label>
          <span className={labelClass}>Fecha</span>
          <DateField inputClassName={`${inputClass} h-[42px]`} value={date} min={ATTENDANCE_MIN_DATE} max={todayIso()} onChange={setDate} />
        </label>
        <div className="flex items-end">
          <button type="button" className={`${secondaryButtonClass} h-[42px] w-full`} disabled={!branchId} onClick={() => void downloadSheet()}>
            <FileDown size={16} aria-hidden /> Hoja para imprimir
          </button>
        </div>
      </div>
      <label className="block">
        <span className={labelClass}>Motivo</span>
        <textarea className={inputClass} rows={2} maxLength={MAX_JUSTIFICATION} value={reason} onChange={(event) => setReason(event.target.value)} />
      </label>
      <div>
        <span className={labelClass}>Hoja firmada</span>
        <AttachmentPicker files={files} onChange={setFiles} max={1} />
      </div>

      {branchId ? (
        <section className="space-y-3">
          <div className="grid items-end gap-3 sm:grid-cols-2">
            {people.length > SEARCH_FROM ? (
              <input type="search" aria-label="Buscar en la lista" placeholder="Buscar en la lista" className={`${inputClass} h-[42px]`} value={search} onChange={(event) => setSearch(event.target.value)} />
            ) : <span />}
            <div className="[&_button[aria-haspopup]]:h-[42px]">
              <EmployeePicker value="" onChange={(id) => void addPerson(id)} emptyLabel="" placeholder="Agregar a otra persona" />
            </div>
          </div>
          {loading ? (
            <p className="flex items-center justify-center gap-2 p-6 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" /> Cargando personal…</p>
          ) : people.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-[rgba(15,23,42,0.2)] p-6 text-center text-sm text-slate-500">La sucursal no tiene personal habilitado.</p>
          ) : (
            <ul className="divide-y divide-[rgba(15,23,42,0.08)] rounded-2xl border border-[rgba(15,23,42,0.1)]">
              {visible.map((person) => (
                <li key={person.id} className="grid items-center gap-2 px-3 py-2 md:grid-cols-[minmax(0,1fr)_29rem]">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[var(--unilabor-ink)]" title={person.full_name}>{person.full_name}</p>
                    <p className="font-mono text-xs text-slate-500">{person.number ?? 'Sin número'}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {CONTINGENCY_FIELDS.map((field) => (
                      <label key={field.key}>
                        <span className="block truncate text-[11px] text-slate-500">{field.label}</span>
                        <input type="time" aria-label={`${field.label} de ${person.full_name}`} className={`${inputClass} h-[42px] px-2`}
                          value={times[person.id]?.[field.key] ?? ''} onChange={(event) => setTime(person.id, field.key, event.target.value)} />
                      </label>
                    ))}
                  </div>
                </li>
              ))}
              {visible.length === 0 ? <li className="p-6 text-center text-sm text-slate-500">Sin coincidencias.</li> : null}
            </ul>
          )}
          <p className="text-xs text-slate-500">{rows.length} {rows.length === 1 ? 'persona con horas' : 'personas con horas'}. Una salida menor que la entrada se registra al día siguiente.</p>
        </section>
      ) : null}
      {error ? <p role="alert" className="text-sm font-medium text-red-700">{error}</p> : null}
    </form>
  );
};

interface DrawerProps {
  open: boolean;
  branches: AttendanceBranch[];
  onClose: () => void;
  onDone: () => void;
}

/** Captura de la hoja de contingencia: varias personas a la vez, con la hora original y la hoja firmada. */
export const ContingencyDrawer = ({ open, branches, onClose, onDone }: DrawerProps) => {
  const [saving, setSaving] = useState(false);
  return (
    <DrawerShell
      open={open}
      title="Contingencia"
      subtitle="Para cuando el reloj no funcionó. Lo guardado no se edita ni se borra."
      widthClass="max-w-4xl"
      onClose={onClose}
      busy={saving}
      footer={
        <>
          <button type="button" className={secondaryButtonClass} onClick={onClose} disabled={saving}>Cancelar</button>
          <button type="submit" form={FORM_ID} className={primaryButtonClass} disabled={saving}>
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Guardar
          </button>
        </>
      }
    >
      <ContingencyForm branches={branches} saving={saving} setSaving={setSaving} onDone={onDone} />
    </DrawerShell>
  );
};
