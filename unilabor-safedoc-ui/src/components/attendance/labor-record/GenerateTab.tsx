import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileCheck2, Loader2 } from 'lucide-react';
import { listAttendanceBranches, type AttendanceBranch } from '../../../api/service.api-attendance-common';
import { listEmployers, type Employer } from '../../../api/service.api-attendance-employers';
import { emitLaborRecord, previewLaborRecord, type RecordExport, type RecordPreview, type RecordScope } from '../../../api/service.api-attendance-labor-record';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { DateField } from '../../DateField';
import { EmployeePicker, type PickedEmployee } from '../employees/EmployeePicker';
import { cardClass, inputClass, labelClass, primaryButtonClass } from '../employees/ui';
import { TabStatus } from '../settings/TabStatus';
import { addDaysIso, ATTENDANCE_MIN_DATE, formatDate, todayIso } from '../shared/format';
import { DownloadButtons } from './DownloadButtons';
import { NOTICE_TEXT, previousMonth } from './recordHelpers';

const fieldClass = `${inputClass} h-[42px]`;

/** Alcance, vista previa con lo que falta y emisión del documento. */
export const GenerateTab = () => {
  const yesterday = addDaysIso(todayIso(), -1);
  const [employers, setEmployers] = useState<Employer[] | null>(null);
  const [branches, setBranches] = useState<AttendanceBranch[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [employerId, setEmployerId] = useState('');
  const [range, setRange] = useState(() => {
    const month = previousMonth(todayIso());
    return month.from < ATTENDANCE_MIN_DATE ? { from: ATTENDANCE_MIN_DATE, to: yesterday } : month;
  });
  const [branchId, setBranchId] = useState('');
  const [employee, setEmployee] = useState<PickedEmployee | null>(null);
  const [preview, setPreview] = useState<{ key: string; data: RecordPreview | null; error: string } | null>(null);
  const [emitting, setEmitting] = useState(false);
  const [issued, setIssued] = useState<{ key: string; record: RecordExport } | null>(null);

  useEffect(() => {
    void Promise.all([listEmployers(), listAttendanceBranches()])
      .then(([employerList, branchList]) => {
        const active = employerList.filter((item) => item.is_active);
        setEmployers(active);
        setEmployerId((current) => current || (active.length === 1 ? String(active[0]!.id) : ''));
        setBranches(branchList);
        setLoadError(false);
      })
      .catch(() => setLoadError(true));
  }, [attempt]);

  const scope = useMemo<RecordScope | null>(
    () =>
      employerId && range.from && range.to && range.from <= range.to
        ? {
            employer_id: Number(employerId),
            from: range.from,
            to: range.to,
            ...(branchId ? { branch_id: Number(branchId) } : {}),
            ...(employee ? { employee_id: employee.id } : {}),
          }
        : null,
    [employerId, range, branchId, employee],
  );
  const key = JSON.stringify(scope);

  useEffect(() => {
    if (!scope) return;
    let active = true;
    previewLaborRecord(scope)
      .then((data) => active && setPreview({ key, data, error: '' }))
      .catch((err) => active && setPreview({ key, data: null, error: getApiErrorMessage(err, 'No se pudo revisar el periodo.') }));
    return () => {
      active = false;
    };
  }, [scope, key]);

  if (!employers) return <TabStatus loading={!loadError} error={loadError} onRetry={() => setAttempt((value) => value + 1)} label="Cargando…" />;
  if (employers.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-[rgba(15,23,42,0.2)] p-10 text-center text-sm text-slate-500">
        Registra primero los patrones en Parámetros → Patrones.
      </p>
    );
  }

  const current = scope && preview?.key === key ? preview : null;
  const data = current?.data ?? null;
  const record = issued?.key === key ? issued.record : null;

  const emit = async () => {
    if (!scope) return;
    setEmitting(true);
    try {
      const created = await emitLaborRecord(scope);
      setIssued({ key, record: created });
      notifySuccess(`Documento ${created.folio} emitido.`);
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo emitir el documento.'));
    } finally {
      setEmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className={`${cardClass} grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))_minmax(0,1.4fr)]`}>
        <div>
          <label className={labelClass} htmlFor="lr-employer">Patrón</label>
          <select id="lr-employer" className={fieldClass} value={employerId} onChange={(event) => setEmployerId(event.target.value)}>
            <option value="">Elige…</option>
            {employers.map((item) => <option key={item.id} value={item.id}>{item.legal_name}</option>)}
          </select>
        </div>
        <div>
          <label className={labelClass} htmlFor="lr-from">Desde</label>
          <DateField id="lr-from" min={ATTENDANCE_MIN_DATE} max={yesterday} inputClassName={fieldClass} value={range.from} onChange={(from) => setRange((value) => ({ ...value, from }))} />
        </div>
        <div>
          <label className={labelClass} htmlFor="lr-to">Hasta</label>
          <DateField id="lr-to" min={range.from || ATTENDANCE_MIN_DATE} max={yesterday} inputClassName={fieldClass} value={range.to} onChange={(to) => setRange((value) => ({ ...value, to }))} />
        </div>
        <div>
          <label className={labelClass} htmlFor="lr-branch">Sucursal</label>
          <select id="lr-branch" className={fieldClass} value={branchId} onChange={(event) => setBranchId(event.target.value)}>
            <option value="">Todas</option>
            {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select>
        </div>
        <div className="[&_input]:h-[42px]">
          <span className={labelClass}>Colaborador</span>
          <EmployeePicker onlyEnabled={false} placeholder="Todos" value={employee} onChange={setEmployee} />
        </div>
      </div>

      {!scope ? (
        <p className="rounded-2xl border border-dashed border-[rgba(15,23,42,0.2)] p-10 text-center text-sm text-slate-500">Elige el patrón y el periodo.</p>
      ) : !current ? (
        <TabStatus loading error={false} onRetry={() => undefined} label="Revisando el periodo…" />
      ) : current.error || !data ? (
        <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">{current.error}</p>
      ) : (
        <div className={`${cardClass} space-y-4`}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-[var(--unilabor-ink)]">
              <strong>{data.people}</strong> {data.people === 1 ? 'colaborador' : 'colaboradores'} · <strong>{data.days}</strong> días ·{' '}
              <strong>{data.worked_hours.toFixed(1)}</strong> h trabajadas · <strong>{data.overtime_hours.toFixed(1)}</strong> h extra
              <span className="block text-xs text-slate-500">{formatDate(scope.from)} – {formatDate(scope.to)}</span>
            </p>
            {record ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700"><CheckCircle2 size={16} aria-hidden /> {record.folio}</span>
                <DownloadButtons record={record} />
              </div>
            ) : (
              <button type="button" className={primaryButtonClass} disabled={emitting || data.people === 0} onClick={() => void emit()}>
                {emitting ? <Loader2 size={16} className="animate-spin" /> : <FileCheck2 size={16} aria-hidden />} Emitir documento
              </button>
            )}
          </div>
          {data.notices.length > 0 ? (
            <ul className="space-y-2" aria-label="Datos por completar">
              {data.notices.map((notice) => (
                <li key={notice.code} className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                  <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />
                  <span className="min-w-0">
                    <strong>{NOTICE_TEXT[notice.code](notice.count)}</strong>
                    {notice.names.length > 0 ? (
                      <span className="block text-xs">
                        {notice.names.join(', ')}{notice.code !== 'pending_review' && notice.count > notice.names.length ? ` y ${notice.count - notice.names.length} más` : ''}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 size={16} aria-hidden /> Datos completos.</p>
          )}
        </div>
      )}
    </div>
  );
};
