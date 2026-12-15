import { ChevronRight, ListChecks } from 'lucide-react';
import { QualityModal } from '../../quality/ui/QualityModal';
import { VerdictBadge } from '../PerformanceParts';
import { ANALYTICAL, EYEBROW, MODAL_HEIGHT, monthLabel } from '../ui/analyticalStyles';
import { EmptyState } from '../ui/analyticalUi';
import { fixed } from './dashboardStyles';
import { SIGMA_BAND_COLOR, scopeDetail, type ScopeAnalyte, type ScopeDetailKind } from './overviewModel';
import { AreaTag } from '../ui/AreaLabel';

const TITLE: Record<ScopeDetailKind, string> = {
  acceptable: 'Analitos aceptables y no aceptables',
  sigmaBelow4: 'Analitos con sigma menor a 4',
  evaluated: 'Analitos evaluados y sin evaluar',
};

interface Props {
  kind: ScopeDetailKind;
  analytes: ScopeAnalyte[];
  /** AAAA-MM */
  month: string;
  onSelect: (analyte: ScopeAnalyte) => void;
  onClose: () => void;
}

/** Analitos que forman la cifra de una tarjeta del tablero; cada uno abre su evolución. */
export const ScopeDetailModal = ({ kind, analytes, month, onSelect, onClose }: Props) => {
  const rows = scopeDetail(analytes, month, kind);
  return (
    <QualityModal
      icon={ListChecks}
      eyebrow={EYEBROW}
      accent={ANALYTICAL}
      title={TITLE[kind]}
      subtitle={monthLabel(month)}
      onClose={onClose}
      widthClass="max-w-2xl"
      heightClass={MODAL_HEIGHT}
      closeOnBackdrop
    >
      {!rows.length ? (
        <EmptyState icon={ListChecks} title="Ningún analito en este caso" />
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.map((analyte) => {
            const cell = analyte.months[month];
            return (
              <li key={analyte.branch_analyte_id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left transition hover:bg-lime-50/60"
                  onClick={() => onSelect(analyte)}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-slate-900">{analyte.analyte_name}</span>
                    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-slate-500">
                      <AreaTag area={analyte.area_name} />
                      <span className="truncate">{analyte.branch_name}</span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3 text-sm tabular-nums text-slate-800">
                    {cell ? (
                      <>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="h-2.5 w-2.5 rounded-full" style={{ background: SIGMA_BAND_COLOR[cell.sigma_label] }} aria-hidden />
                          σ {fixed(cell.sigma)}
                        </span>
                        <VerdictBadge verdict={cell.verdict} />
                      </>
                    ) : (
                      <span className="text-slate-500">Sin evaluar</span>
                    )}
                    <ChevronRight size={15} className="text-slate-300" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </QualityModal>
  );
};
