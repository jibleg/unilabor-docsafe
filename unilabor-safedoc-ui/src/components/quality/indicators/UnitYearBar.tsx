import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { IndicatorBranch } from '../../../api/service.api-quality-indicators';
import { QualitySegmented } from '../ui/QualitySegmented';
import { branchLabel } from './indicatorFormat';

const FIRST_YEAR = 2026;
const YEAR_BUTTON = 'h-full px-2.5 text-slate-600 transition hover:bg-teal-50 hover:text-teal-800 disabled:opacity-30';

export const YearNav = ({ year, onYear }: { year: number; onYear: (year: number) => void }) => (
  <div className="flex h-[42px] items-center rounded-xl border border-slate-200 bg-white" role="group" aria-label="Año">
    <button type="button" className={`${YEAR_BUTTON} rounded-l-xl`} aria-label="Año anterior" disabled={year <= FIRST_YEAR} onClick={() => onYear(year - 1)}>
      <ChevronLeft size={16} />
    </button>
    <span className="px-1 text-sm font-semibold tabular-nums text-slate-800">{year}</span>
    <button type="button" className={`${YEAR_BUTTON} rounded-r-xl`} aria-label="Año siguiente" disabled={year >= new Date().getFullYear()} onClick={() => onYear(year + 1)}>
      <ChevronRight size={16} />
    </button>
  </div>
);

interface Props {
  branches: IndicatorBranch[];
  branchId: string;
  year: number;
  onBranch: (branchId: string) => void;
  onYear: (year: number) => void;
}

/** Unidad y año que se consultan. */
export const UnitYearBar = ({ branches, branchId, year, onBranch, onYear }: Props) => (
  <div className="flex flex-wrap items-center gap-3">
    <div className="max-w-full overflow-x-auto whitespace-nowrap [&>*]:w-max">
      <QualitySegmented
        size="field"
        ariaLabel="Unidad"
        value={branchId}
        onChange={(value) => value !== branchId && onBranch(value)}
        options={branches.map((branch) => ({ value: String(branch.id), label: branchLabel(branch.name), title: branch.name }))}
      />
    </div>
    <YearNav year={year} onYear={onYear} />
  </div>
);
