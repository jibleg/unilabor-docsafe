import { motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, Ban, BadgeCheck, CalendarRange, Calculator, Users, type LucideIcon } from 'lucide-react';
import type { VacationImportPreview } from '../../../../types/vacationImport';
import type { Decisions, ImportPlan } from './importPlan';
import { fmtDays } from './importUi';

interface StepSummaryProps {
  preview: VacationImportPreview;
  plan: ImportPlan;
  decisions: Decisions;
}

interface Kpi {
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
  color: string;
}

/** Paso 4: lo que se va a importar, con los efectos sobre el año (calculo, ventanas, importaciones previas). */
export const StepSummary = ({ preview, plan, decisions }: StepSummaryProps) => {
  const reduce = useReducedMotion();
  const { context } = preview;
  const needsCalc = context.semesters.some((semester) => !semester.calculated);
  const openWindows = context.semesters.filter((semester) => semester.window_status === 'open');

  const kpis: Kpi[] = [
    { label: 'Colaboradores', value: String(plan.toImport.length), hint: `de ${preview.rows.length} filas`, icon: Users, color: '#be185d' },
    { label: 'Ene–Jun', value: fmtDays(plan.totals.h1), hint: `${plan.totals.canRequestH1} podrán solicitar`, icon: CalendarRange, color: '#1e73b4' },
    { label: 'Jul–Dic', value: fmtDays(plan.totals.h2), hint: `${plan.totals.canRequestH2} podrán solicitar`, icon: CalendarRange, color: '#7c3aed' },
    { label: 'Criterio especial', value: String(plan.special.length), hint: 'aceptados con motivo', icon: BadgeCheck, color: '#059669' },
    { label: 'Excluidas', value: String(plan.excluded.length), hint: 'conservan su cálculo', icon: Ban, color: '#64748b' },
  ];

  const notes: Array<{ icon: LucideIcon; text: string; tone: string }> = [];
  if (needsCalc) notes.push({ icon: Calculator, tone: 'bg-sky-50 text-sky-800', text: `${preview.year} aún no tiene sus vacaciones calculadas: antes de importar se correrá «Calcular vacaciones» del año.` });
  if (context.already_fixed > 0) notes.push({ icon: AlertTriangle, tone: 'bg-amber-50 text-amber-800', text: `${context.already_fixed} colaborador(es) ya tienen días fijados por una importación anterior: se reemplazan con este archivo.` });
  for (const semester of openWindows) notes.push({ icon: AlertTriangle, tone: 'bg-amber-50 text-amber-800', text: `La ventana de ${semester.half === 1 ? 'Ene–Jun' : 'Jul–Dic'} ${preview.year} está abierta: el libre cambia para quien ya está solicitando.` });
  if (preview.not_in_file.length > 0) notes.push({ icon: Users, tone: 'bg-slate-50 text-slate-700', text: `${preview.not_in_file.length} colaborador(es) activo(s) no vienen en el archivo: conservan su cálculo (${preview.not_in_file.slice(0, 4).map((item) => item.full_name).join(', ')}${preview.not_in_file.length > 4 ? '…' : ''}).` });
  notes.push({ icon: BadgeCheck, tone: 'bg-emerald-50 text-emerald-800', text: 'Semana Santa ya viene descontada en Ene–Jun: el «Libre» de cada colaborador quedará igual al archivo. Ajustes y días movidos por RH se conservan.' });

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {kpis.map((kpi, index) => (
          <motion.div
            key={kpi.label}
            initial={reduce ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.06 }}
            className="rounded-2xl p-4 text-white shadow-md"
            style={{ background: kpi.color }}
          >
            <kpi.icon size={18} className="opacity-80" aria-hidden="true" />
            <p className="mt-2 text-3xl font-black leading-none">{kpi.value}</p>
            <p className="mt-1 text-xs font-bold uppercase tracking-wide">{kpi.label}</p>
            <p className="text-[11px] opacity-80">{kpi.hint}</p>
          </motion.div>
        ))}
      </div>

      <ul className="space-y-2">
        {notes.map((note) => (
          <li key={note.text} className={`flex items-start gap-2 rounded-xl px-3 py-2 text-sm ${note.tone}`}>
            <note.icon size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {note.text}
          </li>
        ))}
      </ul>

      {plan.special.length + plan.excluded.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2">
          {plan.special.length > 0 ? (
            <div className="rounded-2xl border border-emerald-200 p-3">
              <h4 className="mb-1 text-xs font-bold uppercase text-emerald-700">Criterio especial</h4>
              <ul className="space-y-1 text-xs">
                {plan.special.map((row) => {
                  const decision = decisions[row.row_number];
                  return (
                    <li key={row.row_number}>
                      <b>{row.employee?.full_name}</b> · {fmtDays(row.values.h1)} / {fmtDays(row.values.h2)}
                      {decision?.action === 'accept' ? <span className="text-[var(--unilabor-neutral)]"> — {decision.reason}</span> : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          {plan.excluded.length > 0 ? (
            <div className="rounded-2xl border border-slate-200 p-3">
              <h4 className="mb-1 text-xs font-bold uppercase text-slate-600">Excluidas</h4>
              <ul className="space-y-1 text-xs">
                {plan.excluded.map((row) => <li key={row.row_number}>Fila {row.row_number} · {row.employee?.full_name ?? row.name ?? row.email}</li>)}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
