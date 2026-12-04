import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, ClipboardList, Layers, Loader2, PieChart, Send } from 'lucide-react';
import { cancelMine, getMyCalendar, getMyNotices, getMyVacations, readMyNotices, VACATION_PATHS } from '../api/service.api-vacations';
import { downloadAttendanceFile, openAttendanceFile } from '../api/service.api-attendance-common';
import { getApiErrorMessage } from '../api/service.parsers';
import { DrawerShell } from '../components/attendance/schedule/DrawerShell';
import { AnnualSummaryCard } from '../components/attendance/vacations/my/AnnualSummaryCard';
import { MyRequestPanel, type MyKind } from '../components/attendance/vacations/my/MyRequestPanel';
import { MySection } from '../components/attendance/vacations/my/MySection';
import { MyVacationsHero } from '../components/attendance/vacations/my/MyVacationsHero';
import { SemesterTile } from '../components/attendance/vacations/my/SemesterTile';
import { ATTENDANCE_COLORS, HALF_COLORS } from '../components/attendance/vacations/my/vacationPalette';
import { YearSemestersTable } from '../components/attendance/vacations/my/YearSemestersTable';
import { RequestsTable } from '../components/attendance/vacations/RequestsTable';
import { SemesterCalendar } from '../components/attendance/vacations/SemesterCalendar';
import { isDgBlocked, toggleInSet } from '../components/attendance/vacations/vacationFormat';
import type { GridDay, MyCalendar, MyVacationsOverview, VacationNotice } from '../types/vacations';
import { confirmAction } from '../utils/confirm';
import { notifyError, notifySuccess } from '../utils/notify';

/**
 * Mis vacaciones: saldo, cupo de cada semestre, calendario con los dias
 * bloqueados que me aplican y la solicitud REH-REG-016 con firma grafica.
 * Al abrir la pagina, los avisos quedan entregados (en una asignacion directa
 * de RH esa entrega es la aceptacion).
 */
const withoutDate = (set: Set<string>, date: string): Set<string> => {
  if (!set.has(date)) return set;
  const next = new Set(set);
  next.delete(date);
  return next;
};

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
  const nextVacation = [...approved].filter((date) => date > overview.today).sort()[0] ?? null;
  const half = current?.semester.half ?? 1;

  return (
    <div className="space-y-5">
      <MyVacationsHero
        fullName={overview.profile.full_name}
        hireDate={overview.hire_date}
        privileged={overview.privileged}
        year={year}
        summary={currentYear}
        nextVacation={nextVacation}
        unreadNotices={overview.unread_notices}
        loading={loading}
        onNotices={() => void openNotices()}
        onCertificate={() =>
          void downloadAttendanceFile(VACATION_PATHS.myCertificate, { year }, `Constancia-vacaciones-${year}.pdf`).catch((err) =>
            notifyError(getApiErrorMessage(err, 'No se pudo generar la constancia.')),
          )
        }
        onRefresh={() => void load()}
      />

      <div className={`grid gap-4 md:grid-cols-2 ${overview.semesters.length >= 3 ? 'xl:grid-cols-3' : ''}`}>
        {overview.semesters.map(({ semester, allotment }, index) => (
          <SemesterTile
            key={semester.id}
            semester={semester}
            allotment={allotment}
            selected={semester.id === current?.semester.id}
            delay={120 + index * 90}
            onSelect={() => {
              setSemesterId(semester.id);
              clear();
            }}
          />
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <MySection
          icon={CalendarDays}
          colors={HALF_COLORS[half]}
          title={`Calendario ${current?.semester.label ?? ''}`}
          subtitle="Toca los días que quieres y envíalos a RH desde el panel."
          delay={260}
        >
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
        </MySection>
        <MySection icon={Send} colors={ATTENDANCE_COLORS} title="Tu solicitud" subtitle="Formato REH-REG-016 con tu firma." delay={320} className="xl:sticky xl:top-4 xl:self-start">
          {current && !current.semester.window_open_today && !overview.privileged ? (
            <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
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
            onUnselect={(date) => {
              setAddDays((set) => withoutDate(set, date));
              setRemoveDays((set) => withoutDate(set, date));
            }}
            onClear={clear}
            onSubmitted={() => {
              clear();
              void load();
            }}
          />
        </MySection>
      </div>

      <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
        <MySection icon={PieChart} colors={['#34d399', '#059669']} delay={380}>
          <AnnualSummaryCard years={overview.year_summaries.years} currentYear={overview.year_summaries.current_year} />
        </MySection>
        <MySection icon={Layers} colors={['#a78bfa', '#7c3aed']} title="Mis vacaciones por semestre" delay={440}>
          <YearSemestersTable years={overview.year_summaries.years} currentYear={overview.year_summaries.current_year} />
        </MySection>
      </div>

      <MySection icon={ClipboardList} colors={['#fbbf24', '#ea580c']} title="Mis solicitudes" subtitle={`${overview.requests.length} en total`} delay={500}>
        <RequestsTable
          items={overview.requests}
          onPdf={(item) => void openAttendanceFile(VACATION_PATHS.myRequestPdf(item.id)).catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo abrir el PDF.')))}
          onCancel={(item) => void cancelRequest(item.id, item.folio)}
          empty="Aún no envías solicitudes."
        />
      </MySection>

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
