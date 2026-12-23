import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarCheck2, ClipboardList, Layers, Loader2, PieChart } from 'lucide-react';
import { cancelMine, getMyCalendar, getMyNotices, getMyVacations, readMyNotices, VACATION_PATHS } from '../api/service.api-vacations';
import { downloadAttendanceFile, openAttendanceFile } from '../api/service.api-attendance-common';
import { getApiErrorMessage } from '../api/service.parsers';
import { DrawerShell } from '../components/attendance/schedule/DrawerShell';
import { AnnualSummaryCard } from '../components/attendance/vacations/my/AnnualSummaryCard';
import { AuthorizedDaysPanel } from '../components/attendance/vacations/my/AuthorizedDaysPanel';
import { MySection } from '../components/attendance/vacations/my/MySection';
import { MyVacationsHero } from '../components/attendance/vacations/my/MyVacationsHero';
import { MyPrivacyDrawer } from '../components/attendance/vacations/my/MyPrivacyDrawer';
import { PrivacyNoticeCard } from '../components/attendance/vacations/my/PrivacyNoticeCard';
import { RequestLauncher } from '../components/attendance/vacations/my/RequestLauncher';
import { RequestWizard } from '../components/attendance/vacations/my/wizard/RequestWizard';
import { requestPeriod } from '../components/attendance/vacations/my/wizard/wizardLogic';
import { YearSemestersTable } from '../components/attendance/vacations/my/YearSemestersTable';
import { RequestsTable } from '../components/attendance/vacations/RequestsTable';
import type { MyCalendar, MyVacationsOverview, VacationNotice } from '../types/vacations';
import { confirmAction } from '../utils/confirm';
import { notifyError, notifySuccess } from '../utils/notify';

/**
 * Mis vacaciones: saldo, la solicitud REH-REG-016 paso a paso en un modal
 * (semestre, dias en el calendario, revision, firma y envio), resumen anual y mis
 * solicitudes. Al abrir la pagina, los avisos quedan entregados (en una
 * asignacion directa de RH esa entrega es la aceptacion).
 */

export const MyVacationsPage = () => {
  const [overview, setOverview] = useState<MyVacationsOverview | null>(null);
  const [notices, setNotices] = useState<VacationNotice[]>([]);
  const [noticesOpen, setNoticesOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [calendar, setCalendar] = useState<MyCalendar | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [data, list] = await Promise.all([getMyVacations(), getMyNotices()]);
      setOverview(data);
      setNotices(list);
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

  // El periodo lo habilita RH: el colaborador no elige semestre.
  const period = useMemo(() => (overview ? requestPeriod(overview.semesters, overview.today) : null), [overview]);
  const semesterId = period?.item.semester.id ?? null;

  useEffect(() => {
    if (!semesterId) return;
    void getMyCalendar(semesterId)
      .then(setCalendar)
      .catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo cargar el calendario.')));
  }, [semesterId, overview]);

  const approved = useMemo(() => new Set(calendar?.approved ?? []), [calendar]);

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
  // Constancia del año de vacaciones vigente (desde el arranque; hoy 2027).
  const year = overview.year_summaries.current_year;
  const currentYear = overview.year_summaries.years.find((item) => item.year === overview.year_summaries.current_year);
  const semesters = overview.semesters.map((item) => item.semester);
  const nextVacation = [...approved].filter((date) => date > overview.today).sort()[0] ?? null;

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
        onPrivacy={overview.privacy.signed_at ? () => setPrivacyOpen(true) : undefined}
        onNotices={() => void openNotices()}
        onCertificate={() =>
          void downloadAttendanceFile(VACATION_PATHS.myCertificate, { year }, `Constancia-vacaciones-${year}.pdf`).catch((err) =>
            notifyError(getApiErrorMessage(err, 'No se pudo generar la constancia.')),
          )
        }
        onRefresh={() => void load()}
      />

      {overview.pending_privacy_notice ? (
        <PrivacyNoticeCard key={overview.pending_privacy_notice.id} notice={overview.pending_privacy_notice} onSigned={load} />
      ) : null}
      <RequestLauncher overview={overview} onStart={() => setRequesting(true)} />
      {requesting ? (
        <RequestWizard
          overview={overview}
          semesterId={semesterId}
          requestOpen={period?.open ?? false}
          calendar={calendar?.semester.id === semesterId ? calendar : null}
          onSubmitted={() => void load()}
          onClose={() => setRequesting(false)}
        />
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[380px_1fr]">
        <MySection icon={PieChart} colors={['#34d399', '#059669']} delay={380}>
          <AnnualSummaryCard years={overview.year_summaries.years} currentYear={overview.year_summaries.current_year} />
        </MySection>
        <MySection icon={Layers} colors={['#a78bfa', '#7c3aed']} title="Mis vacaciones por semestre" delay={440}>
          <YearSemestersTable years={overview.year_summaries.years} currentYear={overview.year_summaries.current_year} />
        </MySection>
      </div>

      <MySection icon={CalendarCheck2} colors={['#38bdf8', '#0284c7']} title="Mis días autorizados" delay={470}>
        <AuthorizedDaysPanel incidents={overview.incidents} semesters={semesters} initialSemesterId={semesterId} today={overview.today} />
      </MySection>

      <MySection icon={ClipboardList} colors={['#fbbf24', '#ea580c']} title="Mis solicitudes" subtitle={`${overview.requests.length} en total`} delay={500}>
        <RequestsTable
          items={overview.requests}
          onPdf={(item) => void openAttendanceFile(VACATION_PATHS.myRequestPdf(item.id)).catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo abrir el PDF.')))}
          onCancel={(item) => void cancelRequest(item.id, item.folio)}
          empty="Aún no envías solicitudes."
        />
      </MySection>

      <MyPrivacyDrawer open={privacyOpen} withdrawnAt={overview.privacy.biometrics_withdrawn_at} onClose={() => setPrivacyOpen(false)} onGranted={load} />

      <DrawerShell open={noticesOpen} title="Avisos de Recursos Humanos" onClose={() => setNoticesOpen(false)}>
        <div className="space-y-2">
          {notices.length === 0 ? <p className="text-sm text-[var(--unilabor-neutral)]">Sin avisos.</p> : null}
          {notices.map((notice) => (
            <div key={notice.id} className="rounded-xl border border-[rgba(15,23,42,0.1)] p-3">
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
