import { AnimatePresence, motion } from 'motion/react';
import { AlertOctagon, BadgeCheck, Ban, Info, RefreshCcw, Scale, Undo2 } from 'lucide-react';
import type { ImportRow } from '../../../../types/vacationImport';
import { MIN_REASON, isDecided, type Decisions, type RowDecision } from './importPlan';
import { LEVEL_STYLE, fmtDays } from './importUi';

interface StepObservationsProps {
  rows: ImportRow[];
  decisions: Decisions;
  onDecide: (rowNumber: number, decision: RowDecision | null) => void;
  /** Volver al paso 1 para cargar el archivo corregido. */
  onReload: () => void;
}

const RowTitle = ({ row }: { row: ImportRow }) => (
  <p className="text-sm font-semibold text-[var(--unilabor-ink)]">
    <span className="mr-1.5 rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">Fila {row.row_number}</span>
    {row.employee?.full_name ?? (row.name || 'Sin nombre')}
    <span className="ml-1.5 text-xs font-normal text-[var(--unilabor-neutral)]">{row.email}</span>
  </p>
);

const card = 'rounded-2xl border bg-white p-3 shadow-sm';

/** Paso 3: observaciones que RH debe resolver (errores y sumas que no cuadran) y avisos informativos. */
export const StepObservations = ({ rows, decisions, onDecide, onReload }: StepObservationsProps) => {
  const errors = rows.filter((row) => row.status === 'error');
  const reviews = rows.filter((row) => row.status === 'review');
  const notes = rows.filter((row) => row.status !== 'error' && row.issues.some((issue) => issue.level === 'warning' || issue.level === 'info'));
  const pendingErrors = errors.filter((row) => !isDecided(row, decisions[row.row_number]));

  if (errors.length + reviews.length + notes.length === 0) {
    return (
      <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center gap-2 py-12 text-center">
        <BadgeCheck size={44} className="text-emerald-500" aria-hidden="true" />
        <p className="text-base font-bold text-[var(--unilabor-ink)]">Todo cuadra</p>
        <p className="text-sm text-[var(--unilabor-neutral)]">Ninguna fila tiene observaciones.</p>
      </motion.div>
    );
  }

  return (
    <div className="space-y-5">
      {errors.length > 0 ? (
        <section className="space-y-2">
          <header className="flex flex-wrap items-center gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-rose-700"><AlertOctagon size={16} aria-hidden="true" /> Errores ({errors.length})</h3>
            <span className="text-xs text-[var(--unilabor-neutral)]">Corrige el archivo y vuelve a cargarlo, o excluye la fila (conserva su cálculo actual).</span>
            <div className="ml-auto flex gap-2">
              <button type="button" onClick={onReload} className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-50">
                <RefreshCcw size={13} aria-hidden="true" /> Cargar corregido
              </button>
              {pendingErrors.length > 0 ? (
                <button type="button" onClick={() => pendingErrors.forEach((row) => onDecide(row.row_number, { action: 'exclude' }))} className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700">
                  <Ban size={13} aria-hidden="true" /> Excluir {pendingErrors.length}
                </button>
              ) : null}
            </div>
          </header>
          <AnimatePresence initial={false}>
            {errors.map((row) => {
              const excluded = decisions[row.row_number]?.action === 'exclude';
              return (
                <motion.div key={row.row_number} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={`${card} ${excluded ? 'border-slate-200 opacity-60' : 'border-rose-200'}`}>
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <RowTitle row={row} />
                      <ul className="mt-1 space-y-0.5 text-xs text-rose-700">
                        {row.issues.filter((issue) => issue.level === 'error').map((issue) => <li key={`${issue.field}-${issue.code}`}>• {issue.message}</li>)}
                      </ul>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDecide(row.row_number, excluded ? null : { action: 'exclude' })}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${excluded ? 'border border-slate-200 bg-white text-slate-600' : 'bg-rose-100 text-rose-700 hover:bg-rose-200'}`}
                    >
                      {excluded ? <><Undo2 size={13} aria-hidden="true" /> Excluida</> : <><Ban size={13} aria-hidden="true" /> Excluir</>}
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </AnimatePresence>
        </section>
      ) : null}

      {reviews.length > 0 ? (
        <section className="space-y-2">
          <header className="flex flex-wrap items-center gap-2">
            <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-700"><Scale size={16} aria-hidden="true" /> No cuadran ({reviews.length})</h3>
            <span className="text-xs text-[var(--unilabor-neutral)]">Total − Semana Santa ≠ Ene–Jun + Jul–Dic. Acéptalo como criterio especial con su motivo, o exclúyelo.</span>
          </header>
          {reviews.map((row) => {
            const decision = decisions[row.row_number];
            const accepted = decision?.action === 'accept';
            const excluded = decision?.action === 'exclude';
            const { total, h1, h2 } = row.values;
            const reasonOk = accepted && decision.reason.trim().length >= MIN_REASON;
            return (
              <motion.div key={row.row_number} layout className={`${card} ${excluded ? 'border-slate-200 opacity-60' : reasonOk ? 'border-emerald-300' : 'border-amber-300'}`}>
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <RowTitle row={row} />
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
                      <span className="rounded-lg bg-slate-100 px-2 py-1">Total {fmtDays(total)} − S. Santa {fmtDays(row.holy_week_days)} = <b>{fmtDays((total ?? 0) - (row.holy_week_days ?? 0))}</b></span>
                      <span className="text-[var(--unilabor-neutral)]">vs</span>
                      <span className="rounded-lg bg-slate-100 px-2 py-1">Ene–Jun {fmtDays(h1)} + Jul–Dic {fmtDays(h2)} = <b>{fmtDays((h1 ?? 0) + (h2 ?? 0))}</b></span>
                      <span className={`rounded-full px-2 py-0.5 font-bold ${LEVEL_STYLE.review.chip}`}>{(row.difference ?? 0) > 0 ? '+' : ''}{fmtDays(row.difference)} día(s)</span>
                    </div>
                  </div>
                  <div className="inline-flex shrink-0 overflow-hidden rounded-lg border border-[rgba(0,65,106,0.12)] text-xs font-semibold">
                    <button type="button" onClick={() => onDecide(row.row_number, accepted ? null : { action: 'accept', reason: '' })} className={`inline-flex items-center gap-1 px-2.5 py-1 ${accepted ? 'bg-emerald-500 text-white' : 'bg-white text-emerald-700 hover:bg-emerald-50'}`}>
                      <BadgeCheck size={13} aria-hidden="true" /> Criterio especial
                    </button>
                    <button type="button" onClick={() => onDecide(row.row_number, excluded ? null : { action: 'exclude' })} className={`inline-flex items-center gap-1 border-l border-[rgba(0,65,106,0.12)] px-2.5 py-1 ${excluded ? 'bg-slate-500 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>
                      <Ban size={13} aria-hidden="true" /> Excluir
                    </button>
                  </div>
                </div>
                <AnimatePresence>
                  {accepted ? (
                    <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                      <input
                        autoFocus
                        className="mt-2 w-full rounded-xl border border-emerald-200 bg-emerald-50/40 px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-emerald-200"
                        placeholder="Motivo (p. ej. acuerdo individual con RH: +1 día)"
                        maxLength={300}
                        value={decision.reason}
                        onChange={(event) => onDecide(row.row_number, { action: 'accept', reason: event.target.value })}
                      />
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </section>
      ) : null}

      {notes.length > 0 ? (
        <section className="space-y-2">
          <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-sky-700"><Info size={16} aria-hidden="true" /> Avisos ({notes.length})</h3>
          <ul className="grid gap-2 md:grid-cols-2">
            {notes.map((row) => (
              <li key={row.row_number} className={`${card} border-sky-100`}>
                <RowTitle row={row} />
                <ul className="mt-1 space-y-0.5 text-xs">
                  {row.issues.filter((issue) => issue.level === 'warning' || issue.level === 'info').map((issue) => (
                    <li key={`${issue.field}-${issue.code}`} className={issue.level === 'warning' ? 'text-orange-700' : 'text-sky-700'}>• {issue.message}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
};
