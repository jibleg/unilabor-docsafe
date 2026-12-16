import { ChevronLeft, ChevronRight, Download, Fingerprint, Loader2, MapPin, UserRound } from 'lucide-react';
import type { MyMonth } from '../../../api/service.api-my-attendance';
import { useUserAvatar } from '../../../hooks/useUserAvatar';
import { ATTENDANCE_COLORS } from '../vacations/my/vacationPalette';
import { shiftMonth } from './clarificationHelpers';

interface Props {
  data: MyMonth;
  month: string;
  loading: boolean;
  downloading: boolean;
  onMonth: (month: string) => void;
  onDownload: () => void;
}

const glassButton =
  'inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-white/15 text-white ring-1 ring-white/30 backdrop-blur transition hover:bg-white/25 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40';

const monthName = (month: string) => {
  const [year, index] = month.split('-').map(Number) as [number, number];
  const text = new Date(year, index - 1, 1).toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** Encabezado de Mi asistencia: quién soy y el resumen del mes, con el estilo de Mis vacaciones. */
export const MyAttendanceHero = ({ data, month, loading, downloading, onMonth, onDownload }: Props) => {
  const { avatarUrl } = useUserAvatar();
  const { profile, summary } = data;
  const facts: Array<[string, string]> = [
    ['Días trabajados', String(summary.worked_days)],
    ['Horas ordinarias', summary.ordinary_hours.toFixed(1)],
    ['Horas extra', summary.overtime_hours.toFixed(1)],
    ['Faltas', String(summary.absences)],
    ['Retardos', String(summary.late)],
    ['En revisión', String(summary.pending_clarifications)],
  ];
  return (
    <header
      className="myv-rise relative overflow-hidden rounded-3xl p-6 text-white shadow-2xl sm:p-8"
      style={{ background: `linear-gradient(125deg, ${ATTENDANCE_COLORS[0]} 0%, ${ATTENDANCE_COLORS[1]} 70%)`, boxShadow: `0 24px 48px -24px ${ATTENDANCE_COLORS[1]}` }}
    >
      <Fingerprint className="pointer-events-none absolute -bottom-6 right-6 text-white/10" size={190} aria-hidden="true" />
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/20 ring-2 ring-white/50">
            {avatarUrl ? <img src={avatarUrl} alt="" className="h-full w-full object-cover" /> : <UserRound size={30} aria-hidden="true" />}
          </span>
          <div className="min-w-0">
            <h1 className="text-2xl font-extrabold leading-tight sm:text-3xl">{profile.full_name}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-white/85">
              {profile.position ? <span>{profile.position}</span> : null}
              {profile.branch_name ? <span className="inline-flex items-center gap-1"><MapPin size={13} aria-hidden="true" /> {profile.branch_name}</span> : null}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className={glassButton} aria-label="Mes anterior" disabled={loading || month <= data.first_month} onClick={() => onMonth(shiftMonth(month, -1))}><ChevronLeft size={18} /></button>
          <p className="min-w-40 text-center text-sm font-bold" aria-live="polite">{monthName(month)}</p>
          <button type="button" className={glassButton} aria-label="Mes siguiente" disabled={loading || month >= data.today.slice(0, 7)} onClick={() => onMonth(shiftMonth(month, 1))}><ChevronRight size={18} /></button>
          <button type="button" className={glassButton} aria-label="Descargar el mes en PDF" title="Descargar el mes en PDF" disabled={downloading || data.days.length === 0} onClick={onDownload}>
            {downloading ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
          </button>
        </div>
      </div>
      <dl className="relative mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {facts.map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/20 backdrop-blur">
            <dd className="text-2xl font-black tabular-nums">{value}</dd>
            <dt className="text-xs text-white/85">{label}</dt>
          </div>
        ))}
      </dl>
    </header>
  );
};
