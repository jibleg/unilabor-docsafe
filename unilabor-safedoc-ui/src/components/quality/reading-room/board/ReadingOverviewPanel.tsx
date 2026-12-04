import type { ReactNode } from 'react';
import { AlarmClock, AlertTriangle, BookOpenCheck, CalendarRange, ChevronRight, FileText, Gauge, PenLine, Users } from 'lucide-react';
import type { ReadingBoard, ReadingStatusCounts } from '../../../../types/models';
import { useCountUp } from '../../../attendance/vacations/my/useCountUp';
import { ProgressRing } from '../../dashboard/ProgressRing';
import { QualityStatTile } from '../../ui/QualityStatTile';
import { qCard, qChip, qualityGradient, rise } from '../../ui/qualityStyles';
import { StatusLegend, StatusStackBar } from './StatusStackBar';
import {
  compareByAttention,
  formatDay,
  openCount,
  signedRate,
  sumCounts,
  summarizeByArea,
  type CollaboratorSituation,
} from './readingBoard.helpers';

interface ReadingOverviewPanelProps {
  board: ReadingBoard;
  onOpenArea: (area: string) => void;
  onOpenSituation: (situation: CollaboratorSituation) => void;
  onOpenCollaborator: (userId: string) => void;
  onOpenDocument: (publicationId: number) => void;
}

const ATTENTION_LIMIT = 6;
const LIST_STAGGER = 12;

const SectionTitle = ({ icon, children, aside }: { icon: ReactNode; children: ReactNode; aside?: ReactNode }) => (
  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
    <h2 className="flex items-center gap-2 text-sm font-semibold tracking-tight text-slate-900">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-500/10 text-teal-700 ring-1 ring-teal-600/15 transition duration-300 group-hover:scale-110">
        {icon}
      </span>
      {children}
    </h2>
    {aside}
  </div>
);

const WeeklySignatures = ({ weeks }: { weeks: ReadingBoard['signed_by_week'] }) => {
  const max = Math.max(1, ...weeks.map((week) => week.total));
  const total = weeks.reduce((sum, week) => sum + week.total, 0);
  return (
    <div>
      <p className="mb-2 text-xs text-slate-500">
        <span className="font-semibold tabular-nums text-slate-800">{total.toLocaleString('es-MX')}</span> firmas en {weeks.length} semanas
      </p>
      <div className="flex h-32 items-end gap-1.5" role="img" aria-label={weeks.map((week) => `Semana del ${formatDay(`${week.week_start}T12:00:00`)}: ${week.total}`).join('. ')}>
        {weeks.map((week, index) => (
          <div key={week.week_start} className="group/bar flex h-full flex-1 flex-col justify-end" title={`Semana del ${formatDay(`${week.week_start}T12:00:00`)}: ${week.total} firma(s)`}>
            <span className="mb-1 text-center text-[10px] font-semibold tabular-nums text-teal-700 opacity-0 transition group-hover/bar:opacity-100">{week.total}</span>
            <div
              className="myv-rise w-full origin-bottom rounded-t-md transition duration-300 group-hover/bar:brightness-110 group-hover/bar:saturate-150"
              style={{
                height: `${(week.total / max) * 100}%`,
                minHeight: week.total > 0 ? 3 : 0,
                background: qualityGradient(180),
                ...rise(Math.min(index, LIST_STAGGER), 120, 40),
              }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between border-t border-slate-100 pt-1.5 text-[10px] text-slate-400">
        <span>{weeks[0] ? formatDay(`${weeks[0].week_start}T12:00:00`) : ''}</span>
        <span>Esta semana</span>
      </div>
    </div>
  );
};

const RateBadge = ({ counts }: { counts: ReadingStatusCounts }) => (
  <span className="w-11 shrink-0 text-right text-xs font-semibold tabular-nums text-teal-700">{signedRate(counts)}%</span>
);

const ExpiredChip = ({ count }: { count: number }) => (
  <span className={`${qChip} bg-rose-50 font-semibold tabular-nums text-rose-700 ring-1 ring-rose-600/15`} title="Vencidas">
    <span className="h-1.5 w-1.5 rounded-full bg-rose-500" aria-hidden />
    {count} venc.
  </span>
);

const DueSoonChip = ({ count }: { count: number }) => (
  <span className={`${qChip} bg-amber-50 font-semibold tabular-nums text-amber-700 ring-1 ring-amber-600/15`}>
    <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden />
    {count} por vencer
  </span>
);

/** Tarjeta hero: avance general con anillo y cifra animada sobre el degradado teal. */
const OverallHero = ({ totals, rate, withReadings, withoutReadings }: { totals: ReadingStatusCounts; rate: number; withReadings: number; withoutReadings: number }) => {
  const shown = Math.round(useCountUp(rate, 1100));
  return (
    <section
      className="myv-rise relative isolate overflow-hidden rounded-3xl p-6 text-white shadow-[0_18px_40px_-18px_rgba(13,148,136,0.55)]"
      style={{ background: qualityGradient(135) }}
    >
      <span className="q-aurora pointer-events-none absolute -right-16 -top-20 -z-10 h-56 w-56 rounded-full bg-white/20 blur-3xl" aria-hidden />
      <span className="q-aurora-slow pointer-events-none absolute -bottom-24 -left-10 -z-10 h-56 w-56 rounded-full bg-emerald-300/25 blur-3xl" aria-hidden />
      <BookOpenCheck className="myv-float pointer-events-none absolute -bottom-6 right-4 -z-10 text-white/10" size={120} strokeWidth={1.2} aria-hidden />
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/75">Avance general</p>
      <div className="mt-3 flex items-center gap-5">
        <ProgressRing percent={rate} size={118} stroke={10} trackClass="stroke-white/20" color="#ffffff">
          <span className="text-3xl font-semibold leading-none tracking-tight tabular-nums">{shown}%</span>
          <span className="mt-1 text-[10px] font-medium uppercase tracking-wider text-white/75">firmado</span>
        </ProgressRing>
        <div className="min-w-0 space-y-2">
          <p className="text-sm text-white/90">
            <span className="text-xl font-semibold tabular-nums text-white">{totals.signed.toLocaleString('es-MX')}</span> de{' '}
            {totals.total.toLocaleString('es-MX')} lecturas firmadas
          </p>
          <p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-xs text-white/90 ring-1 ring-white/25 backdrop-blur">
            <Users size={13} />
            {withReadings} colaborador(es) con lecturas
          </p>
          {withoutReadings > 0 ? <p className="text-xs text-white/75">{withoutReadings} sin ninguna asignada</p> : null}
        </div>
      </div>
      <div className="mt-5 h-1.5 overflow-hidden rounded-full bg-white/20">
        <div className="myv-bar h-full rounded-full bg-white/90" style={{ width: `${rate}%` }} />
      </div>
    </section>
  );
};

/** Panorama: de lo general (totales) a las áreas, y de ahí a quién y qué requiere atención. */
export const ReadingOverviewPanel = ({
  board,
  onOpenArea,
  onOpenSituation,
  onOpenCollaborator,
  onOpenDocument,
}: ReadingOverviewPanelProps) => {
  const totals = sumCounts(board.collaborators);
  const areas = summarizeByArea(board.collaborators);
  const withReadings = board.collaborators.filter((person) => person.counts.total > 0).length;
  const withoutReadings = board.collaborators.length - withReadings;
  const attentionPeople = board.collaborators
    .filter((person) => person.counts.expired > 0 || person.counts.due_soon > 0)
    .sort(compareByAttention)
    .slice(0, ATTENTION_LIMIT);
  const attentionDocuments = board.documents
    .filter((doc) => doc.status === 'open' && openCount(doc.counts) > 0)
    .sort((left, right) => right.counts.expired - left.counts.expired || openCount(right.counts) - openCount(left.counts))
    .slice(0, ATTENTION_LIMIT);
  const rate = signedRate(totals);

  if (totals.total === 0) {
    return (
      <div className={`${qCard} myv-rise flex flex-col items-center px-6 py-12 text-center`}>
        <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-50 text-teal-600 ring-1 ring-teal-600/10">
          <BookOpenCheck size={26} />
        </span>
        <p className="mt-3 text-sm font-semibold text-slate-800">Sin lecturas</p>
        <p className="mt-1 text-sm text-slate-500">No hay lecturas asignadas con este origen.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(280px,1.1fr)_2fr]">
        <OverallHero totals={totals} rate={rate} withReadings={withReadings} withoutReadings={withoutReadings} />

        <div className="grid grid-cols-2 content-start gap-3 md:grid-cols-4">
          <div title="Lecturas cuyo plazo terminó sin firma: ver a quién">
            <QualityStatTile
              icon={AlertTriangle}
              label="Vencidas"
              value={totals.expired}
              tone="rose"
              index={0}
              onClick={totals.expired > 0 ? () => onOpenSituation('expired') : undefined}
            />
          </div>
          <div title="Lecturas activas a punto de vencer: ver a quién">
            <QualityStatTile
              icon={AlarmClock}
              label={`Vencen en ≤${board.due_soon_hours} h`}
              value={totals.due_soon}
              tone="amber"
              index={1}
              onClick={totals.due_soon > 0 ? () => onOpenSituation('due_soon') : undefined}
            />
          </div>
          <div title="Terminaron de leer pero no han firmado">
            <QualityStatTile
              icon={PenLine}
              label="Falta firmar"
              value={totals.read}
              tone="sky"
              index={2}
              onClick={openCount(totals) > 0 ? () => onOpenSituation('open') : undefined}
            />
          </div>
          <div title={`${totals.in_progress} en lectura · ${totals.pending} sin iniciar`}>
            <QualityStatTile
              icon={FileText}
              label="En lectura / sin iniciar"
              value={totals.in_progress + totals.pending}
              tone="slate"
              index={3}
              onClick={openCount(totals) > 0 ? () => onOpenSituation('open') : undefined}
            />
          </div>
          <div className={`${qCard} myv-rise col-span-2 p-4 md:col-span-4`} style={rise(4, 80, 70)}>
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500">Todas las lecturas</p>
            <StatusStackBar counts={totals} height={14} label="Todas las lecturas" />
            <div className="mt-2.5">
              <StatusLegend />
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
        <section className={`${qCard} myv-rise group p-5`} style={rise(5, 80, 70)}>
          <SectionTitle icon={<Gauge size={16} />} aside={<span className="text-xs text-slate-500">{areas.length} área(s)</span>}>
            Avance por área
          </SectionTitle>
          <ul className="space-y-0.5">
            {areas.map((area, index) => (
              <li key={area.area} className="myv-rise" style={rise(Math.min(index, LIST_STAGGER), 200, 40)}>
                <button
                  type="button"
                  onClick={() => onOpenArea(area.area)}
                  title={`Ver los colaboradores de ${area.area}`}
                  className="group/row grid w-full grid-cols-[minmax(120px,1fr)_minmax(120px,2fr)_auto_auto] items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-teal-50/50"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-slate-800 transition-colors group-hover/row:text-teal-800">{area.area}</span>
                    <span className="block text-[11px] text-slate-500">
                      {area.people} persona(s) · {area.counts.total} lectura(s)
                    </span>
                  </span>
                  <StatusStackBar counts={area.counts} label={area.area} />
                  <RateBadge counts={area.counts} />
                  <span className="flex w-16 justify-end">{area.counts.expired > 0 ? <ExpiredChip count={area.counts.expired} /> : null}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <div className="space-y-4">
          <section className={`${qCard} myv-rise group p-5`} style={rise(6, 80, 70)}>
            <SectionTitle icon={<CalendarRange size={16} />}>Firmas por semana</SectionTitle>
            <WeeklySignatures weeks={board.signed_by_week} />
          </section>

          <section className={`${qCard} myv-rise group p-5`} style={rise(7, 80, 70)}>
            <SectionTitle icon={<Users size={16} />}>Colaboradores que requieren atención</SectionTitle>
            {attentionPeople.length === 0 ? (
              <p className="rounded-xl bg-emerald-50/70 px-3 py-2.5 text-xs text-emerald-700 ring-1 ring-emerald-600/10">Nadie tiene lecturas vencidas ni por vencer.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {attentionPeople.map((person, index) => (
                  <li key={person.user_id} className="myv-rise" style={rise(index, 260, 50)}>
                    <button
                      type="button"
                      onClick={() => onOpenCollaborator(person.user_id)}
                      className="group/row -mx-2 flex w-[calc(100%+1rem)] items-center gap-2 rounded-xl px-2 py-2 text-left transition-colors hover:bg-teal-50/50"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-slate-800 transition-colors group-hover/row:text-teal-800">{person.full_name}</span>
                        <span className="block truncate text-[11px] text-slate-500">{person.area ?? 'Sin área'}</span>
                      </span>
                      {person.counts.expired > 0 ? <ExpiredChip count={person.counts.expired} /> : null}
                      {person.counts.due_soon > 0 ? <DueSoonChip count={person.counts.due_soon} /> : null}
                      <ChevronRight size={14} className="text-slate-400 transition group-hover/row:translate-x-0.5 group-hover/row:text-teal-600" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <section className={`${qCard} myv-rise group p-5`} style={rise(8, 80, 70)}>
        <SectionTitle icon={<FileText size={16} />} aside={<span className="text-xs text-slate-500">Publicaciones abiertas con más pendientes</span>}>
          Documentos que requieren atención
        </SectionTitle>
        {attentionDocuments.length === 0 ? (
          <p className="rounded-xl bg-emerald-50/70 px-3 py-2.5 text-xs text-emerald-700 ring-1 ring-emerald-600/10">Todas las publicaciones abiertas están firmadas.</p>
        ) : (
          <ul className="grid gap-2.5 md:grid-cols-2">
            {attentionDocuments.map((doc, index) => (
              <li key={doc.publication_id} className="myv-rise" style={rise(index, 320, 50)}>
                <button
                  type="button"
                  onClick={() => onOpenDocument(doc.publication_id)}
                  className="group/doc w-full rounded-xl border border-slate-200/70 bg-white/60 px-3.5 py-3 text-left transition duration-200 hover:-translate-y-0.5 hover:border-teal-300/70 hover:bg-white hover:shadow-[0_10px_24px_-16px_rgba(13,148,136,0.45)]"
                >
                  <span className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800 transition-colors group-hover/doc:text-teal-800" title={doc.title}>
                      {doc.title}
                    </span>
                    <RateBadge counts={doc.counts} />
                  </span>
                  <span className="mt-2 block">
                    <StatusStackBar counts={doc.counts} height={8} label={doc.title} />
                  </span>
                  <span className="mt-1.5 block text-[11px] text-slate-500">
                    {openCount(doc.counts)} sin firmar
                    {doc.counts.expired > 0 ? ` · ${doc.counts.expired} vencida(s)` : ''}
                    {doc.counts.due_soon > 0 ? ` · ${doc.counts.due_soon} por vencer` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
