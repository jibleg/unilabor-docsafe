import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, CalendarRange, Plus } from 'lucide-react';
import { createCalendarDays, listCalendarDays, listPositionKeys, retireCalendarDay } from '../../../../api/service.api-vacations';
import type { AttendanceBranch } from '../../../../api/service.api-attendance-common';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import { MultiSelectFilter } from '../../../MultiSelectFilter';
import type { CalendarMarkRow, GridDay, MarkKind, Semester } from '../../../../types/vacations';
import { confirmAction } from '../../../../utils/confirm';
import { notifyError, notifySuccess } from '../../../../utils/notify';
import { cardClass, iconButtonClass, inputClass, labelClass, primaryButtonClass, secondaryButtonClass } from '../../employees/ui';
import { SemesterCalendar } from '../SemesterCalendar';
import { MARK_LABELS, fmtDate } from '../vacationFormat';
import { PrivilegesQuotasPanel } from './PrivilegesQuotasPanel';

interface CatalogTabProps {
  semester: Semester;
  branches: AttendanceBranch[];
  canManage: boolean;
  onChanged: () => void;
}

const KINDS: MarkKind[] = ['dg_blocked', 'blocked', 'position_blocked', 'evaluation', 'collective'];

const shiftDate = (date: string, days: number): string => {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
};
const clamp = (date: string, min: string, max: string): string => (date < min ? min : date > max ? max : date);

/** Fechas de un rango (inclusivo) para resaltarlo en el calendario. */
const rangeDates = (from: string, to: string): Set<string> => {
  const result = new Set<string>();
  for (let date = from; date <= to && result.size < 400; date = shiftDate(date, 1)) result.add(date);
  return result;
};

/** Catalogo anual de dias del REH-REG-014 (bloqueos del DG, colectivos, bloqueados, por puesto, evaluaciones) y reglas de cupo. */
export const CatalogTab = ({ semester, branches, canManage, onChanged }: CatalogTabProps) => {
  const [marks, setMarks] = useState<CalendarMarkRow[]>([]);
  const [grid, setGrid] = useState<GridDay[]>([]);
  const [positions, setPositions] = useState<Array<{ value: string; label: string }>>([]);
  const [form, setForm] = useState({ day_date: '', end_date: '', kind: 'dg_blocked' as MarkKind, label: '' });
  const selected = useMemo(() => (form.day_date ? rangeDates(form.day_date, form.end_date || form.day_date) : new Set<string>()), [form.day_date, form.end_date]);

  /** Clic en el calendario: el primero fija «Del», el segundo «Al»; un tercero reinicia. */
  const pickDay = (date: string) =>
    setForm((current) => {
      if (!current.day_date || current.end_date) return { ...current, day_date: date, end_date: '' };
      return date < current.day_date ? { ...current, day_date: date, end_date: current.day_date } : { ...current, end_date: date === current.day_date ? '' : date };
    });
  /** Semana (domingo a sabado) o mes completo del dia «Del», dentro del semestre. */
  const fillWeek = () => {
    if (!form.day_date) return;
    const start = shiftDate(form.day_date, -new Date(`${form.day_date}T12:00:00Z`).getUTCDay());
    setForm({ ...form, day_date: clamp(start, semester.start_date, semester.end_date), end_date: clamp(shiftDate(start, 6), semester.start_date, semester.end_date) });
  };
  const fillMonth = () => {
    if (!form.day_date) return;
    const first = `${form.day_date.slice(0, 7)}-01`;
    const next = new Date(`${first}T12:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const last = shiftDate(next.toISOString().slice(0, 10), -1);
    setForm({ ...form, day_date: clamp(first, semester.start_date, semester.end_date), end_date: clamp(last, semester.start_date, semester.end_date) });
  };
  const [positionKeys, setPositionKeys] = useState<string[]>([]);
  const [branchIds, setBranchIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    void listCalendarDays(semester.start_date, semester.end_date)
      .then((data) => {
        setMarks(data.marks);
        setGrid(data.grid);
      })
      .catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo cargar el catálogo.')));
  }, [semester]);
  useEffect(load, [load]);
  useEffect(() => {
    void listPositionKeys()
      .then((list) => setPositions(list.map((item) => ({ value: item.key, label: `${item.label} (${item.employees})` }))))
      .catch(() => setPositions([]));
  }, []);

  const add = async () => {
    setSaving(true);
    try {
      const created = await createCalendarDays({
        day_date: form.day_date,
        end_date: form.end_date || undefined,
        kind: form.kind,
        label: form.label.trim(),
        position_keys: form.kind === 'position_blocked' ? positionKeys : undefined,
        branch_ids: branchIds.length && branchIds.length < branches.length ? branchIds.map(Number) : undefined,
      });
      notifySuccess(`${created.length} día(s) agregados al catálogo.`);
      setForm((current) => ({ ...current, day_date: '', end_date: '', label: '' }));
      load();
      onChanged();
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo guardar.'));
    } finally {
      setSaving(false);
    }
  };

  const retire = async (mark: CalendarMarkRow) => {
    if (!(await confirmAction('Retirar día del catálogo', `${fmtDate(mark.date)} · ${mark.label}. No afecta vacaciones ya registradas.`, 'Retirar'))) return;
    try {
      await retireCalendarDay(mark.id);
      load();
      onChanged();
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo retirar.'));
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className={cardClass}>
          <SemesterCalendar days={grid} addSelected={canManage ? selected : undefined} onDayClick={canManage ? pickDay : undefined} />
          {canManage ? (
            <p className="mt-2 text-[11px] text-[var(--unilabor-neutral)]">Para agregar: haz clic en el primer día y luego en el último del rango (o usa «Toda la semana» / «Todo el mes»).</p>
          ) : null}
          <p className="mt-2 text-[11px] text-[var(--unilabor-neutral)]">
            Los festivos se capturan en Parámetros → Festivos. El día hábil antes y después de cada festivo se bloquea solo (se ajusta en Parámetros → Vacaciones).
          </p>
        </div>
        <div className={cardClass}>
          {canManage ? (
            <div className="space-y-2">
              <h2 className="text-sm font-bold text-[var(--color-brand-700)]">Agregar al catálogo</h2>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelClass} htmlFor="cat-from">Del</label>
                  <input id="cat-from" type="date" className={inputClass} min={semester.start_date} max={semester.end_date} value={form.day_date} onChange={(event) => setForm({ ...form, day_date: event.target.value })} />
                </div>
                <div>
                  <label className={labelClass} htmlFor="cat-to">Al (opcional)</label>
                  <input id="cat-to" type="date" className={inputClass} min={form.day_date || semester.start_date} max={semester.end_date} value={form.end_date} onChange={(event) => setForm({ ...form, end_date: event.target.value })} />
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={secondaryButtonClass} disabled={!form.day_date} onClick={fillWeek} title="Del domingo al sábado de la semana del día «Del»">
                  <CalendarRange size={14} aria-hidden="true" /> Toda la semana
                </button>
                <button type="button" className={secondaryButtonClass} disabled={!form.day_date} onClick={fillMonth} title="Del primero al último día del mes del día «Del»">
                  <CalendarRange size={14} aria-hidden="true" /> Todo el mes
                </button>
              </div>
              <div>
                <label className={labelClass} htmlFor="cat-kind">Tipo</label>
                <select id="cat-kind" className={inputClass} value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value as MarkKind })}>
                  {KINDS.map((kind) => <option key={kind} value={kind}>{MARK_LABELS[kind]}</option>)}
                </select>
              </div>
              <div>
                <label className={labelClass} htmlFor="cat-label">Descripción</label>
                <input
                  id="cat-label"
                  className={inputClass}
                  value={form.label}
                  maxLength={200}
                  placeholder={form.kind === 'dg_blocked' ? 'Ej. Instrucción del DG: auditoría de la ema' : 'Ej. Evaluación ema, Semana Santa'}
                  onChange={(event) => setForm({ ...form, label: event.target.value })}
                />
              </div>
              {form.kind === 'dg_blocked' ? (
                <p className="rounded-lg bg-violet-50 px-3 py-2 text-[11px] text-violet-900">
                  Por instrucción del Director General. Ningún colaborador podrá solicitar estos días, ni con privilegio; solo RH o el Director General los
                  autorizan directamente (asignación directa o movimiento por autoridad).
                </p>
              ) : null}
              {form.kind === 'position_blocked' ? (
                <div>
                  <span className={labelClass}>Puestos</span>
                  <MultiSelectFilter values={positionKeys} options={positions} onChange={setPositionKeys} allLabel="Elige puestos" searchable searchPlaceholder="Buscar puesto…" />
                </div>
              ) : null}
              <div>
                <span className={labelClass}>Sucursales (vacío = todas)</span>
                <MultiSelectFilter
                  values={branchIds.length ? branchIds : branches.map((branch) => String(branch.id))}
                  options={branches.map((branch) => ({ value: String(branch.id), label: branch.name }))}
                  onChange={setBranchIds}
                  defaultValues={branches.map((branch) => String(branch.id))}
                  allLabel="Todas"
                />
              </div>
              <button type="button" className={`${primaryButtonClass} w-full`} disabled={saving || !form.day_date || form.label.trim().length < 3} onClick={() => void add()}>
                <Plus size={15} aria-hidden="true" /> Agregar
              </button>
            </div>
          ) : null}
          <h2 className="mb-1 mt-4 text-sm font-bold text-[var(--color-brand-700)]">Días del semestre</h2>
          <ul className="max-h-72 space-y-1 overflow-y-auto text-xs">
            {marks.map((mark) => (
              <li key={mark.id} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-[rgba(191,212,230,0.15)]">
                <span>
                  <b>{fmtDate(mark.date)}</b> · {MARK_LABELS[mark.kind]} · {mark.label}
                  {mark.positionKeys ? <span className="block text-[10px] text-[var(--unilabor-neutral)]">{mark.positionKeys.join(', ')}</span> : null}
                </span>
                {canManage ? (
                  <button type="button" className={iconButtonClass} title="Retirar del catálogo" onClick={() => void retire(mark)}>
                    <Archive size={13} aria-hidden="true" />
                  </button>
                ) : null}
              </li>
            ))}
            {marks.length === 0 ? <li className="text-[var(--unilabor-neutral)]">Sin días en el catálogo.</li> : null}
          </ul>
        </div>
      </div>
      <PrivilegesQuotasPanel positions={positions} canManage={canManage} onChanged={onChanged} />
    </div>
  );
};
