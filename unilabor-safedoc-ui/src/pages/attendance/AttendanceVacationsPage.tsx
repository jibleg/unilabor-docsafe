import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, ClipboardList, FileUp, GanttChart, LayoutDashboard, Loader2, RefreshCw, Settings2, Tags, Users } from 'lucide-react';
import { createSemester, getSummary, listSemesters } from '../../api/service.api-vacations';
import { listAttendanceBranches, type AttendanceBranch } from '../../api/service.api-attendance-common';
import { getApiErrorMessage } from '../../api/service.parsers';
import { cardClass, iconButtonClass, inputClass } from '../../components/attendance/employees/ui';
import { CalendarTab } from '../../components/attendance/vacations/board/CalendarTab';
import { CatalogTab } from '../../components/attendance/vacations/board/CatalogTab';
import { EmployeeDrawer } from '../../components/attendance/vacations/board/EmployeeDrawer';
import { DayCardTab } from '../../components/attendance/vacations/board/DayCardTab';
import { EmployeesTab } from '../../components/attendance/vacations/board/EmployeesTab';
import { ImportWizard } from '../../components/attendance/vacations/import/ImportWizard';
import { attendanceGradient, gradientButtonClass } from '../../components/attendance/vacations/import/importUi';
import { RequestsTab } from '../../components/attendance/vacations/board/RequestsTab';
import { ResolveDrawer } from '../../components/attendance/vacations/board/ResolveDrawer';
import { SemesterButtonGroup } from '../../components/attendance/vacations/board/SemesterButtonGroup';
import { SemestersTab } from '../../components/attendance/vacations/board/SemestersTab';
import { SummaryTab } from '../../components/attendance/vacations/board/SummaryTab';
import type { DashboardSummary, Semester } from '../../types/vacations';
import { notifyError } from '../../utils/notify';
import { useHasPermission } from '../../utils/permissions';

type Tab = 'summary' | 'requests' | 'calendar' | 'employees' | 'days' | 'semesters' | 'catalog' | 'import';

const TABS: Array<[Tab, string, typeof LayoutDashboard]> = [
  ['summary', 'Resumen', LayoutDashboard],
  ['requests', 'Solicitudes', ClipboardList],
  ['calendar', 'Calendario', CalendarDays],
  ['employees', 'Colaboradores', Users],
  ['days', 'Por días', GanttChart],
  ['semesters', 'Semestre', Settings2],
  ['catalog', 'Catálogo', Tags],
];
/** «Importar» no va en la barra: se abre con el botón junto al selector de sucursales (solo RH con control total). */

/** Elige el semestre con ventana abierta; si no, el vigente o el proximo. */
const pickDefault = (semesters: Semester[], today: string): Semester | undefined =>
  semesters.find((item) => item.window_status === 'open') ??
  semesters.find((item) => item.start_date <= today && item.end_date >= today) ??
  [...semesters].sort((a, b) => a.start_date.localeCompare(b.start_date)).find((item) => item.start_date > today) ??
  semesters[0];

/**
 * Tablero integral de vacaciones: RH tiene aqui el control total (ventanas,
 * resolucion, cambios, calendarizacion, catalogo y reportes) y el seguimiento
 * general y por colaborador.
 */
export const AttendanceVacationsPage = () => {
  const canManage = useHasPermission('ATTENDANCE.VACATIONS.MANAGE');
  const canEditHireDate = useHasPermission('ATTENDANCE.SCHEDULES.WRITE');
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'summary';
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [semesterId, setSemesterId] = useState<number | null>(null);
  const [branches, setBranches] = useState<AttendanceBranch[]>([]);
  const [branchId, setBranchId] = useState('');
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [employeeId, setEmployeeId] = useState<number | null>(null);
  const [requestId, setRequestId] = useState<number | null>(null);
  const today = useMemo(() => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' }), []);
  const currentYear = Number(today.slice(0, 4));
  /** En el encabezado solo el año anterior, el actual y el siguiente. */
  const inRange = useCallback((item: Semester) => item.year >= currentYear - 1 && item.year <= currentYear + 1, [currentYear]);

  const loadSemesters = useCallback(async () => {
    try {
      const list = await listSemesters();
      setSemesters(list);
      setSemesterId((current) => current ?? pickDefault(list.filter(inRange), today)?.id ?? null);
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudieron cargar los semestres.'));
    }
  }, [today, inRange]);

  useEffect(() => {
    void listSemesters()
      .then((list) => {
        setSemesters(list);
        setSemesterId((current) => current ?? pickDefault(list.filter(inRange), today)?.id ?? null);
      })
      .catch((err) => notifyError(getApiErrorMessage(err, 'No se pudieron cargar los semestres.')));
    void listAttendanceBranches().then(setBranches).catch(() => setBranches([]));
  }, [today, inRange]);

  useEffect(() => {
    if (!semesterId) return;
    void getSummary(semesterId, branchId)
      .then(setSummary)
      .catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo cargar el resumen.')));
  }, [semesterId, branchId, reloadKey]);

  const changed = () => {
    setReloadKey((value) => value + 1);
    void loadSemesters();
  };
  const setTab = (next: Tab) => setParams((current) => {
    const copy = new URLSearchParams(current);
    copy.set('tab', next);
    return copy;
  }, { replace: true });
  const semester = semesters.find((item) => item.id === semesterId) ?? null;

  const visibleSemesters = semesters.filter(inRange);
  // Siguiente semestre por crear; solo se permite hasta el año siguiente al actual.
  const last = [...semesters].sort((a, b) => b.start_date.localeCompare(a.start_date))[0];
  const next = { year: last ? (last.half === 2 ? last.year + 1 : last.year) : currentYear, half: (last && last.half === 1 ? 2 : 1) as 1 | 2 };
  const canCreateNext = next.year <= currentYear + 1;
  const addNext = async () => {
    if (!canCreateNext) return;
    try {
      const created = await createSemester(next.year, next.half);
      await loadSemesters();
      setSemesterId(created.id);
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo crear el semestre.'));
    }
  };

  // Encabezado: todos los controles a 36 px de alto (h-9).
  const headerIconClass = `${iconButtonClass.replace('h-8 w-8', 'h-9 w-9')} shrink-0`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-[var(--color-brand-700)]">Vacaciones</h1>
        <div className="flex flex-wrap items-center gap-2">
          <SemesterButtonGroup semesters={visibleSemesters} value={semesterId} onChange={setSemesterId} />
          {canManage ? (
            <button
              type="button"
              className={headerIconClass}
              disabled={!canCreateNext}
              title={
                canCreateNext
                  ? `Crear el siguiente semestre (${next.half === 1 ? 'Ene–Jun' : 'Jul–Dic'} ${next.year})`
                  : `Ya existen los semestres hasta ${currentYear + 1}: solo se crean hasta el año siguiente al actual`
              }
              onClick={() => void addNext()}
            >
              <CalendarDays size={15} aria-hidden="true" />
            </button>
          ) : null}
          <select className={`${inputClass} h-9 max-w-[13rem]`} value={branchId} onChange={(event) => setBranchId(event.target.value)} aria-label="Sucursal">
            <option value="">Todas las sucursales</option>
            {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
          </select>
          {canManage ? (
            <button
              type="button"
              className={`${gradientButtonClass} h-9 ${tab === 'import' ? 'ring-2 ring-pink-300 ring-offset-2' : ''}`}
              style={{ background: attendanceGradient }}
              title="Importar los días de vacaciones desde el Excel de RH"
              onClick={() => setTab('import')}
            >
              <FileUp size={15} aria-hidden="true" /> Importar
            </button>
          ) : null}
          <button type="button" className={headerIconClass} title="Actualizar" onClick={changed}>
            <RefreshCw size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-[rgba(15,23,42,0.1)]">
        {TABS.map(([value, label, Icon]) => (
          <button
            key={value}
            type="button"
            onClick={() => setTab(value)}
            className={`inline-flex items-center gap-1.5 rounded-t-lg px-3 py-2 text-sm font-semibold transition ${
              tab === value ? 'border-b-2 border-[var(--color-brand-700)] text-[var(--color-brand-700)]' : 'text-[var(--unilabor-neutral)] hover:text-[var(--color-brand-700)]'
            }`}
          >
            <Icon size={15} aria-hidden="true" /> {label}
            {value === 'requests' && summary?.pending_requests ? (
              <span className="rounded-full bg-amber-500 px-1.5 text-[10px] font-bold text-white">{summary.pending_requests}</span>
            ) : null}
          </button>
        ))}
      </div>

      {tab === 'import' && canManage ? (
        <ImportWizard defaultYear={semester?.year ?? currentYear + 1} currentYear={currentYear} onImported={changed} onSeeEmployees={() => setTab('employees')} />
      ) : !semester ? (
        <div className={cardClass}><Loader2 size={18} className="animate-spin" aria-hidden="true" /></div>
      ) : (
        <>
          {tab === 'summary' && summary ? <SummaryTab summary={summary} onOpenEmployee={setEmployeeId} onGo={setTab} /> : null}
          {tab === 'requests' ? <RequestsTab semesterId={semester.id} branchId={branchId} canManage={canManage} reloadKey={reloadKey} today={summary?.today ?? today} onChanged={changed} /> : null}
          {tab === 'calendar' ? <CalendarTab semesterId={semester.id} branchId={branchId} reloadKey={reloadKey} today={summary?.today ?? today} canManage={canManage} onOpenEmployee={setEmployeeId} onOpenRequest={setRequestId} onChanged={changed} /> : null}
          {tab === 'employees' ? (
            <EmployeesTab semesterId={semester.id} year={semester.year} branchId={branchId} canEditSchedule={canEditHireDate} defaultWorkdays={summary?.readiness.default_workdays ?? null} today={today} reloadKey={reloadKey} onOpenEmployee={setEmployeeId} onChanged={changed} />
          ) : null}
          {tab === 'days' ? <DayCardTab semesterId={semester.id} year={semester.year} branchId={branchId} reloadKey={reloadKey} onOpenEmployee={setEmployeeId} /> : null}
          {tab === 'semesters' ? <SemestersTab semester={semester} branches={branches} branchId={branchId} onBranchChange={setBranchId} canManage={canManage} onChanged={changed} /> : null}
          {tab === 'catalog' ? <CatalogTab semester={semester} branches={branches} canManage={canManage} onChanged={changed} /> : null}
        </>
      )}

      <EmployeeDrawer
        employeeId={employeeId}
        semesters={semesters}
        semesterId={semesterId ?? 0}
        today={summary?.today ?? today}
        canManage={canManage}
        canEditHireDate={canEditHireDate}
        onClose={() => setEmployeeId(null)}
        onChanged={changed}
        onOpenRequest={setRequestId}
      />
      <ResolveDrawer requestId={requestId} canManage={canManage} onClose={() => setRequestId(null)} onResolved={changed} />
    </div>
  );
};
