import type { ReactNode } from 'react';
import { AlarmClock, AlertTriangle, BookOpenCheck, ChevronRight, FileText, PenLine, Users } from 'lucide-react';
import type { ReadingBoard, ReadingStatusCounts } from '../../../../types/models';
import { moduleVisuals } from '../../../brand/moduleVisuals';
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

const QUALITY = moduleVisuals.QUALITY;
const ATTENTION_LIMIT = 6;

const card = 'rounded-2xl border border-[rgba(0,65,106,0.08)] bg-white/92 p-4 shadow-sm';

interface KpiProps {
  label: string;
  value: number;
  hint: string;
  icon: ReactNode;
  tone: string;
  onClick?: () => void;
}

const Kpi = ({ label, value, hint, icon, tone, onClick }: KpiProps) => (
  <button
    type="button"
    onClick={onClick}
    disabled={!onClick}
    title={hint}
    className={`${card} flex items-start gap-3 text-left transition enabled:hover:border-[var(--color-brand-300)] enabled:hover:shadow-md disabled:cursor-default`}
  >
    <span className={`rounded-xl p-2 ${tone}`}>{icon}</span>
    <span className="min-w-0">
      <span className="block text-2xl font-bold leading-none tabular-nums text-[var(--unilabor-ink)]">{value.toLocaleString('es-MX')}</span>
      <span className="mt-1 block text-xs font-semibold text-[var(--unilabor-neutral)]">{label}</span>
    </span>
  </button>
);

const SectionTitle = ({ children, aside }: { children: ReactNode; aside?: ReactNode }) => (
  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
    <h2 className="text-sm font-bold text-[var(--color-brand-700)]">{children}</h2>
    {aside}
  </div>
);

const WeeklySignatures = ({ weeks }: { weeks: ReadingBoard['signed_by_week'] }) => {
  const max = Math.max(1, ...weeks.map((week) => week.total));
  const total = weeks.reduce((sum, week) => sum + week.total, 0);
  return (
    <div>
      <p className="mb-2 text-xs text-[var(--unilabor-neutral)]">
        {total.toLocaleString('es-MX')} firmas en {weeks.length} semanas
      </p>
      <div className="flex h-32 items-end gap-1.5" role="img" aria-label={weeks.map((week) => `Semana del ${formatDay(`${week.week_start}T12:00:00`)}: ${week.total}`).join('. ')}>
        {weeks.map((week) => (
          <div key={week.week_start} className="group flex h-full flex-1 flex-col justify-end" title={`Semana del ${formatDay(`${week.week_start}T12:00:00`)}: ${week.total} firma(s)`}>
            <span className="mb-1 text-center text-[10px] font-semibold tabular-nums text-[var(--unilabor-neutral)] opacity-0 transition group-hover:opacity-100">{week.total}</span>
            <div
              className="w-full rounded-t-[4px] transition-opacity group-hover:opacity-80"
              style={{ height: `${(week.total / max) * 100}%`, minHeight: week.total > 0 ? 3 : 0, background: QUALITY.from }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-[var(--unilabor-neutral)]">
        <span>{weeks[0] ? formatDay(`${weeks[0].week_start}T12:00:00`) : ''}</span>
        <span>Esta semana</span>
      </div>
    </div>
  );
};

const RateBadge = ({ counts }: { counts: ReadingStatusCounts }) => (
  <span className="w-11 shrink-0 text-right text-xs font-bold tabular-nums text-[var(--color-brand-700)]">{signedRate(counts)}%</span>
);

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
      <div className={`${card} py-10 text-center`}>
        <BookOpenCheck className="mx-auto text-[var(--color-brand-500)]" size={28} />
        <p className="mt-2 text-sm text-[var(--unilabor-neutral)]">No hay lecturas asignadas con este origen.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-[minmax(260px,1.1fr)_2fr]">
        <section
          className="rounded-2xl p-5 text-white shadow-md"
          style={{ background: `linear-gradient(135deg, ${QUALITY.from}, ${QUALITY.to})`, boxShadow: `0 12px 28px -14px ${QUALITY.glow}` }}
        >
          <p className="text-xs font-semibold uppercase tracking-wide text-white/80">Avance general</p>
          <p className="mt-2 text-5xl font-bold leading-none tabular-nums">{rate}%</p>
          <p className="mt-2 text-sm text-white/90">
            {totals.signed.toLocaleString('es-MX')} de {totals.total.toLocaleString('es-MX')} lecturas firmadas
          </p>
          <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/25">
            <div className="h-full rounded-full bg-white" style={{ width: `${rate}%` }} />
          </div>
          <p className="mt-3 text-xs text-white/85">
            {withReadings} colaborador(es) con lecturas
            {withoutReadings > 0 ? ` · ${withoutReadings} sin ninguna asignada` : ''}
          </p>
        </section>

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi
            label="Vencidas"
            value={totals.expired}
            hint="Lecturas cuyo plazo terminó sin firma: ver a quién"
            icon={<AlertTriangle size={18} />}
            tone="bg-rose-100 text-rose-700"
            onClick={totals.expired > 0 ? () => onOpenSituation('expired') : undefined}
          />
          <Kpi
            label={`Vencen en ≤${board.due_soon_hours} h`}
            value={totals.due_soon}
            hint="Lecturas activas a punto de vencer: ver a quién"
            icon={<AlarmClock size={18} />}
            tone="bg-amber-100 text-amber-700"
            onClick={totals.due_soon > 0 ? () => onOpenSituation('due_soon') : undefined}
          />
          <Kpi
            label="Falta firmar"
            value={totals.read}
            hint="Terminaron de leer pero no han firmado"
            icon={<PenLine size={18} />}
            tone="bg-sky-100 text-sky-700"
            onClick={openCount(totals) > 0 ? () => onOpenSituation('open') : undefined}
          />
          <Kpi
            label="En lectura / sin iniciar"
            value={totals.in_progress + totals.pending}
            hint={`${totals.in_progress} en lectura · ${totals.pending} sin iniciar`}
            icon={<FileText size={18} />}
            tone="bg-slate-100 text-slate-700"
            onClick={openCount(totals) > 0 ? () => onOpenSituation('open') : undefined}
          />
          <div className={`${card} col-span-2 md:col-span-4`}>
            <StatusStackBar counts={totals} height={14} label="Todas las lecturas" />
            <div className="mt-2">
              <StatusLegend />
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
        <section className={card}>
          <SectionTitle aside={<span className="text-xs text-[var(--unilabor-neutral)]">{areas.length} área(s)</span>}>Avance por área</SectionTitle>
          <ul className="space-y-1">
            {areas.map((area) => (
              <li key={area.area}>
                <button
                  type="button"
                  onClick={() => onOpenArea(area.area)}
                  title={`Ver los colaboradores de ${area.area}`}
                  className="grid w-full grid-cols-[minmax(120px,1fr)_minmax(120px,2fr)_auto_auto] items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-[rgba(0,65,106,0.04)]"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-[var(--color-brand-700)]">{area.area}</span>
                    <span className="block text-[11px] text-[var(--unilabor-neutral)]">
                      {area.people} persona(s) · {area.counts.total} lectura(s)
                    </span>
                  </span>
                  <StatusStackBar counts={area.counts} label={area.area} />
                  <RateBadge counts={area.counts} />
                  <span className="flex w-16 justify-end">
                    {area.counts.expired > 0 ? (
                      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-rose-800" title="Vencidas">
                        {area.counts.expired} venc.
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <div className="space-y-4">
          <section className={card}>
            <SectionTitle>Firmas por semana</SectionTitle>
            <WeeklySignatures weeks={board.signed_by_week} />
          </section>

          <section className={card}>
            <SectionTitle aside={<Users size={15} className="text-[var(--unilabor-neutral)]" />}>Colaboradores que requieren atención</SectionTitle>
            {attentionPeople.length === 0 ? (
              <p className="text-xs text-[var(--unilabor-neutral)]">Nadie tiene lecturas vencidas ni por vencer.</p>
            ) : (
              <ul className="divide-y divide-[rgba(0,65,106,0.06)]">
                {attentionPeople.map((person) => (
                  <li key={person.user_id}>
                    <button
                      type="button"
                      onClick={() => onOpenCollaborator(person.user_id)}
                      className="flex w-full items-center gap-2 py-2 text-left hover:text-[var(--color-brand-500)]"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-[var(--color-brand-700)]">{person.full_name}</span>
                        <span className="block truncate text-[11px] text-[var(--unilabor-neutral)]">{person.area ?? 'Sin área'}</span>
                      </span>
                      {person.counts.expired > 0 ? (
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-rose-800">{person.counts.expired} venc.</span>
                      ) : null}
                      {person.counts.due_soon > 0 ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-amber-800">{person.counts.due_soon} por vencer</span>
                      ) : null}
                      <ChevronRight size={14} className="text-[var(--unilabor-neutral)]" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <section className={card}>
        <SectionTitle aside={<span className="text-xs text-[var(--unilabor-neutral)]">Publicaciones abiertas con más pendientes</span>}>Documentos que requieren atención</SectionTitle>
        {attentionDocuments.length === 0 ? (
          <p className="text-xs text-[var(--unilabor-neutral)]">Todas las publicaciones abiertas están firmadas.</p>
        ) : (
          <ul className="grid gap-2 md:grid-cols-2">
            {attentionDocuments.map((doc) => (
              <li key={doc.publication_id}>
                <button
                  type="button"
                  onClick={() => onOpenDocument(doc.publication_id)}
                  className="w-full rounded-xl border border-[rgba(0,65,106,0.08)] px-3 py-2.5 text-left hover:border-[var(--color-brand-300)]"
                >
                  <span className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-[var(--color-brand-700)]" title={doc.title}>
                      {doc.title}
                    </span>
                    <RateBadge counts={doc.counts} />
                  </span>
                  <span className="mt-2 block">
                    <StatusStackBar counts={doc.counts} height={8} label={doc.title} />
                  </span>
                  <span className="mt-1.5 block text-[11px] text-[var(--unilabor-neutral)]">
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
