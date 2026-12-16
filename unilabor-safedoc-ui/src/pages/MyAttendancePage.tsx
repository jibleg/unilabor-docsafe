import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, HelpCircle, Loader2, MessageSquareWarning } from 'lucide-react';
import { downloadAttendanceFile } from '../api/service.api-attendance-common';
import { getMyMonth, MY_ATTENDANCE_PDF, type MyMonth } from '../api/service.api-my-attendance';
import { getApiErrorMessage } from '../api/service.parsers';
import { StatusPill } from '../components/attendance/clarifications/ClarificationSummary';
import { KIND_LABEL } from '../components/attendance/clarifications/clarificationHelpers';
import { MonthCalendar } from '../components/attendance/clarifications/MonthCalendar';
import { MyAttendanceHero } from '../components/attendance/clarifications/MyAttendanceHero';
import { MyDayDrawer } from '../components/attendance/clarifications/MyDayDrawer';
import { secondaryButtonClass } from '../components/attendance/employees/ui';
import { formatDate, todayIso } from '../components/attendance/shared/format';
import { MySection } from '../components/attendance/vacations/my/MySection';
import { notifyError } from '../utils/notify';

/** Mi asistencia: el colaborador consulta su registro de jornada y pide aclaraciones a RH. */
export const MyAttendancePage = () => {
  const [month, setMonth] = useState(() => todayIso().slice(0, 7));
  const [data, setData] = useState<MyMonth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const load = useCallback(
    (target: string) =>
      getMyMonth(target)
        .then((result) => {
          setData(result);
          setError('');
        })
        .catch((err) => setError(getApiErrorMessage(err, 'No se pudo cargar tu asistencia.')))
        .finally(() => setLoading(false)),
    [],
  );

  useEffect(() => {
    void load(month);
  }, [load, month]);

  const changeMonth = (next: string) => {
    setLoading(true);
    setMonth(next);
  };

  if (!data) {
    return loading ? (
      <p className="flex items-center gap-2 text-sm text-[var(--unilabor-neutral)]"><Loader2 size={16} className="animate-spin" aria-hidden="true" /> Cargando tu asistencia…</p>
    ) : (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
        {error}
        <button type="button" className={secondaryButtonClass} onClick={() => { setLoading(true); void load(month); }}>Reintentar</button>
      </div>
    );
  }

  const download = async () => {
    setDownloading(true);
    try {
      await downloadAttendanceFile(MY_ATTENDANCE_PDF, { month: data.month }, `Mi-asistencia-${data.month}.pdf`);
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo generar tu registro.'));
    } finally {
      setDownloading(false);
    }
  };
  const { days, day_type } = data.clarification_rule;

  return (
    <div className="space-y-5">
      <MyAttendanceHero data={data} month={month} loading={loading} downloading={downloading} onMonth={changeMonth} onDownload={() => void download()} />
      {error ? <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p> : null}
      {!data.profile.enabled ? <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Tu control de asistencia aún no está activo. Consulta a Recursos Humanos.</p> : null}

      <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
        <MySection icon={CalendarDays} colors={['#fb7185', '#e11d48']} title="Mis registros" subtitle="Toca un día para ver el detalle" delay={120}>
          <div className={loading ? 'opacity-60 transition' : 'transition'}><MonthCalendar data={data} onSelect={setSelected} /></div>
        </MySection>
        <div className="space-y-4">
          <MySection icon={MessageSquareWarning} colors={['#fbbf24', '#ea580c']} title="Mis aclaraciones" delay={200}>
            {data.clarifications.length === 0 ? <p className="text-sm text-slate-500">Sin aclaraciones.</p> : (
              <ul className="max-h-80 space-y-2 overflow-y-auto">
                {data.clarifications.map((item) => (
                  <li key={item.id}>
                    <button type="button" onClick={() => setSelected(item.work_date)} className="flex w-full items-center justify-between gap-2 rounded-xl border border-[rgba(15,23,42,0.1)] px-3 py-2 text-left transition hover:bg-slate-50">
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-[var(--unilabor-ink)]">{formatDate(item.work_date)}</span>
                        <span className="block truncate text-xs text-slate-500">{item.response ?? KIND_LABEL[item.kind]}</span>
                      </span>
                      <StatusPill status={item.status} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </MySection>
          <MySection icon={HelpCircle} colors={['#38bdf8', '#1e73b4']} title="¿Cómo funciona?" delay={260}>
            <ul className="list-disc space-y-1.5 pl-4 text-sm text-[var(--unilabor-ink)]">
              <li>Registra tu entrada y tu salida en el reloj. Cada día se cierra durante la madrugada siguiente.</li>
              <li>Si algo no coincide, abre el día y pide una aclaración. Tienes {days} días {day_type === 'business' ? 'hábiles' : 'naturales'}.</li>
              <li>Recursos Humanos te responde aquí y por correo. Tu registro original siempre se conserva.</li>
            </ul>
          </MySection>
        </div>
      </div>

      <MyDayDrawer
        date={selected}
        month={data}
        onClose={() => setSelected(null)}
        onSent={() => {
          setSelected(null);
          void load(month);
        }}
      />
    </div>
  );
};
