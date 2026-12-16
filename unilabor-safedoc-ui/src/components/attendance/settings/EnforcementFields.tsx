import { DateField } from '../../DateField';
import { inputClass } from '../devices/ModalShell';
import { todayIso } from '../shared/format';
import { Toggle } from '../shared/Toggle';
import { suggestedEnforcement } from './settingsHelpers';

interface EnforcementFieldsProps {
  /** AAAA-MM-DD, o null si la falta de firma no bloquea. */
  value: string | null;
  onChange: (value: string | null) => void;
}

/** Si la falta de firma bloquea las solicitudes de vacaciones y desde qué día. */
export const EnforcementFields = ({ value, onChange }: EnforcementFieldsProps) => (
  <div className="space-y-3 rounded-2xl border border-[rgba(15,23,42,0.1)] p-4">
    <Toggle checked={value !== null} onChange={(on) => onChange(on ? suggestedEnforcement() : null)} label="Bloquear solicitudes de vacaciones sin firma" />
    {value !== null ? (
      <div>
        <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]" htmlFor="privacy-enforced-from">Bloquear desde</label>
        <DateField id="privacy-enforced-from" required min={todayIso()} className="max-w-[14rem]" inputClassName={inputClass} value={value} onChange={(next) => onChange(next || value)} />
      </div>
    ) : (
      <p className="text-xs text-slate-500">Se pedirá la firma, pero podrán solicitar sin ella.</p>
    )}
  </div>
);
