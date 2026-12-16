import type { AttendanceBranch } from '../../../api/service.api-attendance-common';
import { EmployeePicker } from '../punches/EmployeePicker';
import { inputClass, labelClass } from '../punches/formStyles';
import { RESULT_FILTER_OPTIONS } from './dayHelpers';
import { pastDateBounds } from '../shared/format';
import { Toggle } from '../shared/Toggle';
import { DateField } from '../../DateField';

export interface DaysFilterValues {
  from: string;
  to: string;
  branch: string;
  employee: string;
  result: string;
  unauthorized: string;
}

interface DaysFiltersProps {
  values: DaysFilterValues;
  branches: AttendanceBranch[];
  rangeError: string | null;
  onChange: (patch: Partial<DaysFilterValues>) => void;
}

export const DaysFilters = ({ values, branches, rangeError, onChange }: DaysFiltersProps) => (
  <div className="rounded-2xl border border-[rgba(15,23,42,0.08)] bg-white/88 p-4 shadow-xl shadow-[rgba(15,23,42,0.08)]">
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
      <label>
        <span className={labelClass}>Desde</span>
        <DateField {...pastDateBounds()} inputClassName={inputClass} value={values.from} onChange={(value) => onChange({ from: value })} />
      </label>
      <label>
        <span className={labelClass}>Hasta</span>
        <DateField {...pastDateBounds()} inputClassName={inputClass} value={values.to} onChange={(value) => onChange({ to: value })} />
      </label>
      <label>
        <span className={labelClass}>Sucursal</span>
        <select className={inputClass} value={values.branch} onChange={(e) => onChange({ branch: e.target.value })}>
          <option value="">Todas</option>
          {branches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
        </select>
      </label>
      <div className="lg:col-span-2">
        <span className={labelClass}>Colaborador</span>
        <EmployeePicker value={values.employee} onChange={(employee) => onChange({ employee })} placeholder="Todos los colaboradores" emptyLabel="Todos los colaboradores" />
      </div>
      <label>
        <span className={labelClass}>Resultado</span>
        <select className={inputClass} value={values.result} onChange={(e) => onChange({ result: e.target.value })}>
          {RESULT_FILTER_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
      <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[var(--unilabor-ink)]">
        <Toggle checked={values.result === 'incident'} onChange={(next) => onChange({ result: next ? 'incident' : '' })} />
        Solo con incidencias
      </label>
      <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[var(--unilabor-ink)]">
        <Toggle checked={values.unauthorized === '1'} onChange={(next) => onChange({ unauthorized: next ? '1' : '' })} />
        Solo con excedente sin autorizar
      </label>
      {rangeError ? <p role="alert" className="ml-auto text-xs font-semibold text-[#d03b3b]">{rangeError}</p> : null}
    </div>
  </div>
);
