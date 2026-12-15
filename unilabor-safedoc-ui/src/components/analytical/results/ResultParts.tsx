import { AlertTriangle, ChevronDown, ChevronRight, History } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { MEAN_SOURCE_LABELS, type Conclusion, type ControlRuleContext, type SheetItem } from '../../../api/service.api-analytical';
import { FollowupStatusPill } from '../followup/FollowupParts';
import { SigmaValue, VerdictBadge } from '../PerformanceParts';
import { changeTotal, historyButton, monthLabel, num, ruleText } from '../ui/analyticalStyles';
import type { AttentionRow } from './attention';

// Piezas de la ficha lateral de un analito en un mes: las usan Resultados y el tablero.

/** Apartado de la ficha lateral. */
export const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="space-y-2">
    <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
    {children}
  </section>
);

interface SummaryProps {
  sigma: number;
  sigmaLabel: string;
  verdict: Conclusion;
  rule: string;
  control: ControlRuleContext | null;
}

/** Resultado del mes: sigma, dictamen y regla de control. */
export const ResultSummary = ({ sigma, sigmaLabel, verdict, rule, control }: SummaryProps) => (
  <div className="space-y-3">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <p className="text-3xl leading-none"><SigmaValue sigma={sigma} /></p>
      <p className="text-sm text-slate-600">Sigma · {sigmaLabel}</p>
      <VerdictBadge verdict={verdict} />
    </div>
    <div className="text-sm text-slate-600">
      <p>
        Regla{control ? ` desde ${monthLabel(control.applies_from)}` : ''}:{' '}
        <span className="font-semibold text-slate-900">{rule}</span>
      </p>
      {control?.previous && (
        <p className="mt-0.5 text-xs text-slate-500">
          {control.changed ? `En ${monthLabel(control.previous.month)} era ${ruleText(control.previous)}` : `Igual que en ${monthLabel(control.previous.month)}`}
          {' · '}
          {control.policy_label}
        </p>
      )}
      {control && !control.previous && <p className="mt-0.5 text-xs text-slate-500">{control.policy_label}</p>}
    </div>
  </div>
);

/** Avisos del mes; el que tiene seguimiento lo abre. */
export const Attention = ({ rows, onOpenFollowup }: { rows: AttentionRow[]; onOpenFollowup: (id: number) => void }) => {
  if (!rows.length) return null;
  return (
    <Section title="Avisos">
      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
        {rows.map(({ key, message, followup }) => (
          <li key={key}>
            {followup ? (
              <button
                type="button"
                className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left text-sm text-slate-700 transition hover:bg-lime-50/60"
                title="Abrir el seguimiento"
                onClick={() => onOpenFollowup(followup.id)}
              >
                <span className="min-w-0 flex-1">{message}</span>
                <FollowupStatusPill status={followup.status} />
                <ChevronRight size={15} className="shrink-0 text-slate-300" aria-hidden />
              </button>
            ) : (
              <p className="flex items-start gap-2 px-3.5 py-2.5 text-sm text-slate-700">
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-500" /> {message}
              </p>
            )}
          </li>
        ))}
      </ul>
    </Section>
  );
};

/** Lo capturado por nivel; cerrado de inicio porque solo se consulta para rastrear un dato. */
export const CaptureData = ({ item, onOpenHistory }: { item: SheetItem; onOpenHistory: (item: SheetItem) => void }) => {
  const [open, setOpen] = useState(false);
  if (!item.levels.length) return null;
  const corrections = changeTotal(item);
  return (
    <section className="border-t border-slate-100 pt-4">
      <button type="button" aria-expanded={open} className="flex w-full items-center justify-between text-sm font-semibold text-slate-900" onClick={() => setOpen((v) => !v)}>
        Datos de captura
        <ChevronDown size={16} className={`text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          <ul className="space-y-2.5 text-sm text-slate-700">
            {item.levels.map((level) => (
              <li key={level.level}>
                <p>
                  <span className="font-medium text-slate-900">Nivel {level.level}</span> · media {num(level.mean, 3)}, grupo {num(level.group_mean, 3)}
                </p>
                <p className="text-xs text-slate-500">
                  {MEAN_SOURCE_LABELS[level.mean_source]}
                  {level.group_n !== null ? ` (n=${level.group_n})` : ''}
                  {level.lot ? ` · lote ${level.lot}` : ''} · capturó {level.captured_by_name ?? '—'}
                </p>
              </li>
            ))}
          </ul>
          <button type="button" className={historyButton} onClick={() => onOpenHistory(item)}>
            <History size={13} /> {corrections ? `${corrections} corrección(es)` : 'Historial de captura'}
          </button>
        </div>
      )}
    </section>
  );
};
