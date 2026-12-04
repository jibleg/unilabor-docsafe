import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bell, FileBadge, Loader2, RefreshCw } from 'lucide-react';
import { cancelMine, getMyCalendar, getMyNotices, getMyVacations, readMyNotices, VACATION_PATHS } from '../api/service.api-vacations';
import { downloadAttendanceFile, openAttendanceFile } from '../api/service.api-attendance-common';
import { getApiErrorMessage } from '../api/service.parsers';
import { DrawerShell } from '../components/attendance/schedule/DrawerShell';
import { cardClass, iconButtonClass } from '../components/attendance/employees/ui';
import { AnnualSummaryCard } from '../components/attendance/vacations/my/AnnualSummaryCard';
import { MyRequestPanel, type MyKind } from '../components/attendance/vacations/my/MyRequestPanel';
import { YearSemestersTable } from '../components/attendance/vacations/my/YearSemestersTable';
import { RequestsTable } from '../components/attendance/vacations/RequestsTable';
import { SemesterCalendar } from '../components/attendance/vacations/SemesterCalendar';
import { WINDOW_LABELS, fmtDate, isDgBlocked, toggleInSet, windowRangeText } from '../components/attendance/vacations/vacationFormat';
import type { GridDay, MyCalendar, MyVacationsOverview, VacationNotice } from '../types/vacations';
import { confirmAction } from '../utils/confirm';
import { notifyError, notifySuccess } from '../utils/notify';

/**
 * Mis vacaciones: saldo, cupo de cada semestre, calendario con los dias
 * bloqueados que me aplican y la solicitud REH-REG-016 con firma grafica.
 * Al abrir la pagina, los avisos quedan entregados (en una asignacion directa
 * de RH esa entrega es la aceptacion).
 */
export const MyVacationsPage = () => {
  const [overview, setOverview] = useState<MyVacationsOverview | null>(null);
  const [notices, setNotices] = useState<VacationNotice[]>([]);
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [semesterId, setSemesterId] = useState<number | null>(null);
  const [calendar, setCalendar] = useState<MyCalendar | null>(null);
  const [kind, setKind] = useState<MyKind>('request');
  const [addDays, setAddDays] = useState<Set<string>>(new Set());
  const [removeDays, setRemoveDays] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [data, list] = await Promise.all([getMyVacations(), getMyNotices()]);
      setOverview(data);
      setNotices(list);
      setSemesterId(
        (current) =>
          current ??
          (data.semesters.find((item) => item.semester.window_status === 'open') ??
            data.semesters.find((item) => item.semester.window_status !== 'draft') ??
            data.semesters[0])?.semester.id ??
          null,
      );
      setError('');
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudieron cargar tus vacaciones.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!semesterId) return;
    void getMyCalendar(semesterId)
      .then(setCalendar)
      .catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo cargar el calendario.')));
  }, [semesterId, overview]);

  const kinds = useMemo<Array<[MyKind, string]>>(() => {
    const list: Array<[MyKind, string]> = [['request', 'Solicitud']];
    if (overview?.privileged) list.push(['privileged_change', 'Cambio con privilegio']);
    else list.push(['force_majeure', 'Cambio por fuerza mayor']);
    return list;
  }, [overview?.privileged]);

  const approved = useMemo(() => new Set(calendar?.approved ?? []), [calendar]);
  const collective = useMemo(() => new Set(calendar?.collective ?? []), [calendar]);
  const pending = useMemo(() => new Set(calendar?.pending ?? []), [calendar]);
  const clear = () => {
    setAddDays(new Set());
    setRemoveDays(new Set());
  };

  const onDayClick = (date: string, day: GridDay) => {
    if (collective.has(date) || pending.has(date)) return;
    if (isDgBlocked(day) && !approved.has(date) && !overview?.privileged) {
      return notifyError('Día bloqueado por Dirección General: solo un colaborador con privilegio puede solicitarlo.');
    }
    if (approved.has(date)) {
      if (kind === 'request') return notifyError('Ese día ya es vacaciones aprobadas: para quitarlo elige un cambio.');
      setRemoveDays((set) => toggleInSet(set, date));
      return;
    }
    setAddDays((set) => toggleInSet(set, date));
  };

  const openNotices = async () => {
    setNoticesOpen(true);
    if (overview?.unread_notices) {
      await readMyNotices().catch(() => undefined);
      setOverview((current) => (current ? { ...current, unread_notices: 0 } : current));
    }
  };

  const cancelRequest = async (id: number, folio: string | null) => {
    if (!(await confirmAction('Retirar solicitud', `Se retirará la solicitud ${folio ?? ''}. RH ya no la revisará.`, 'Retirar'))) return;
    try {
      await cancelMine(id);
      notifySuccess('Solicitud retirada.');
      await load();
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo retirar la solicitud.'));
    }
  };

  if (loading && !overview) {
    return (
      <p className="flex items-center gap-2 text-sm text-[var(--unilabor-neutral)]">
        <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Cargando tus vacaciones…
      </p>
    );
  }
  if (error && !overview) return <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{error}</p>;
  if (!overview) return null;
  const current = overview.semesters.find((item) => item.semester.id === semesterId) ?? overview.semesters[0];
  // Constancia del año de vacaciones vigente (desde el arranque; hoy 2027).
  const year = overview.year_summaries.current_year;
  const currentYear = overview.year_summaries.years.find((item) => item.year === overview.year_summaries.current_year);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[var(--color-brand-700)]">Mis vacaciones</h1>
          <p className="text-xs text-[var(--unilabor-neutral)]">
            {overview.profile.full_name} · Ingreso {fmtDate(overview.hire_date)} {overview.privileged ? '· Con privilegio de anticipación corta' : ''}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" className={`${iconButtonClass} relative`} title="Avisos de Recursos Humanos" onClick={() => void openNotices()}>
            <Bell size={16} aria-hidden="true" />
            {overview.unread_notices ? (
              <span className="absolute -right-1 -top-1 rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">{overview.unread_notices}</span>
            ) : null}
          </button>
          <button
            type="button"
            className={iconButtonClass}
            title={`Constancia anual de vacaciones ${year} (art. 81)`}
            onClick={() => void downloadAttendanceFile(VACATION_PATHS.myCertificate, { year }, `Constancia-vacaciones-${year}.pdf`).catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo generar la constancia.')))}
          >
            <FileBadge size={16} aria-hidden="true" />
          </button>
          <button type="button" className={iconButtonClass} title="Actualizar" onClick={() => void load()}>
            <RefreshCw size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className={cardClass}>
          <p className="text-xs uppercase text-[var(--unilabor-neutral)]">Saldo {overview.year_summaries.current_year}</p>
          <p className="text-2xl font-bold text-[var(--color-brand-700)]">{currentYear?.available_days ?? 0}</p>
          <p className="text-[11px] text-[var(--unilabor-neutral)]">
            Días de {overview.year_summaries.current_year} que aún puedes solicitar. Cada año inicia en 0.
          </p>
        </div>
        {overview.semesters.map(({ semester, allotment }) => (
          <button
            key={semester.id}
            type="button"
            onClick={() => {
              setSemesterId(semester.id);
              clear();
            }}
            className={`${cardClass} text-left transition ${semester.id === current?.semester.id ? 'ring-2 ring-[var(--color-brand-500)]' : ''}`}
          >
            <p className="text-xs uppercase text-[var(--unilabor-neutral)]">{semester.label}</p>
            {allotment?.eligible ? (
              <>
                <p className="text-2xl font-bold text-[var(--color-brand-700)]">{allotment.available_days} libres</p>
                <p className="text-[11px] text-[var(--unilabor-neutral)]">
                  Cupo {allotment.quota_days + allotment.carried_in_days + allotment.adjustment_days + allotment.transfer_days} · usado {allotment.used_days} · en análisis {allotment.pending_days}
                  {allotment.collective_days ? ` · colectivos ${allotment.collective_days}` : ''}
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-[var(--unilabor-neutral)]">
                {allotment ? 'Sin vacaciones en este semestre: aún no cumples un año de servicio.' : 'Recursos Humanos aún no abre la ventana de este semestre.'}
              </p>
            )}
            <p className="mt-1 text-[11px] font-semibold text-[var(--color-brand-600)]">
              Ventana: {WINDOW_LABELS[semester.window_status]}
              {semester.window_opens_on ? ` · ${windowRangeText(semester)}` : ''}
            </p>
          </button>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <div className={cardClass}>
          {calendar ? (
            <SemesterCalendar
              days={calendar.days}
              approved={approved}
              collective={collective}
              pending={pending}
              addSelected={addDays}
              removeSelected={removeDays}
              onDayClick={onDayClick}
              minDate={overview.today}
            />
          ) : (
            <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          )}
        </div>
        <div className={cardClass}>
          {current && !current.semester.window_open_today && !overview.privileged ? (
            <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
              La ventana de solicitud de este semestre no está abierta. Fuera de ella solo un colaborador con privilegio puede solicitar vacaciones; tú
              puedes hacer cambios por fuerza mayor.
            </p>
          ) : null}
          <MyRequestPanel
            kind={kind}
            kinds={kinds}
            onKindChange={(value) => {
              setKind(value);
              clear();
            }}
            addDays={addDays}
            removeDays={removeDays}
            onClear={clear}
            onSubmitted={() => {
              clear();
              void load();
            }}
          />
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
        <div className={cardClass}>
          <AnnualSummaryCard years={overview.year_summaries.years} currentYear={overview.year_summaries.current_year} />
        </div>
        <div className={cardClass}>
          <h2 className="mb-2 text-sm font-bold text-[var(--color-brand-700)]">Mis vacaciones por semestre</h2>
          <YearSemestersTable years={overview.year_summaries.years} currentYear={overview.year_summaries.current_year} />
        </div>
      </div>

      <div className={cardClass}>
        <h2 className="mb-2 text-sm font-bold text-[var(--color-brand-700)]">Mis solicitudes</h2>
        <RequestsTable
          items={overview.requests}
          onPdf={(item) => void openAttendanceFile(VACATION_PATHS.myRequestPdf(item.id)).catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo abrir el PDF.')))}
          onCancel={(item) => void cancelRequest(item.id, item.folio)}
          empty="Aún no envías solicitudes."
        />
      </div>

      <DrawerShell open={noticesOpen} title="Avisos de Recursos Humanos" onClose={() => setNoticesOpen(false)}>
        <div className="space-y-2">
          {notices.length === 0 ? <p className="text-sm text-[var(--unilabor-neutral)]">Sin avisos.</p> : null}
          {notices.map((notice) => (
            <div key={notice.id} className="rounded-xl border border-[rgba(0,65,106,0.1)] p-3">
              <p className="text-sm font-semibold text-[var(--color-brand-700)]">{notice.title}</p>
              <p className="mt-1 text-xs text-[var(--unilabor-ink)]">{notice.body}</p>
              <p className="mt-1 text-[10px] text-[var(--unilabor-neutral)]">{new Date(notice.created_at).toLocaleString('es-MX')}</p>
            </div>
          ))}
        </div>
      </DrawerShell>
    </div>
  );
};
