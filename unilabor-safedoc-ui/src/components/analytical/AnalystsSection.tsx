import { UserCog } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  listAnalystCandidates,
  setBranchAnalyteAnalysts,
  type AnalystCandidate,
  type BranchAnalyte,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { notifyError, notifySuccess } from '../../utils/notify';
import { AnalyticalPrimaryButton, AnalyticalToggle } from './ui/analyticalUi';

interface Props {
  branchAnalyte: BranchAnalyte;
  canManage: boolean;
  onChanged: () => void;
}

/** Químicos que capturan este analito en esta sucursal. */
export const AnalystsSection = ({ branchAnalyte, canManage, onChanged }: Props) => {
  const [candidates, setCandidates] = useState<AnalystCandidate[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(branchAnalyte.analysts.map((a) => a.user_id)));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!canManage) return;
    listAnalystCandidates()
      .then(setCandidates)
      .catch((error) => notifyError(getApiErrorMessage(error, 'No se pudieron cargar los químicos.')));
  }, [canManage]);

  const original = new Set(branchAnalyte.analysts.map((a) => a.user_id));
  const dirty = original.size !== selected.size || [...selected].some((id) => !original.has(id));

  const toggle = (userId: string, next: boolean) =>
    setSelected((prev) => {
      const copy = new Set(prev);
      if (next) copy.add(userId);
      else copy.delete(userId);
      return copy;
    });

  const save = async () => {
    setSaving(true);
    try {
      await setBranchAnalyteAnalysts(branchAnalyte.id, [...selected]);
      notifySuccess('Químicos actualizados.');
      onChanged();
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudieron guardar los químicos.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <UserCog size={16} className="text-lime-700" /> Químicos que capturan
        </h3>
        {canManage && dirty && (
          <AnalyticalPrimaryButton onClick={save} disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</AnalyticalPrimaryButton>
        )}
      </div>
      {!canManage ? (
        branchAnalyte.analysts.length ? (
          <div className="flex flex-wrap gap-1.5">
            {branchAnalyte.analysts.map((a) => (
              <span key={a.user_id} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">{a.full_name}</span>
            ))}
          </div>
        ) : (
          <p className="text-xs text-slate-500">Sin químicos asignados.</p>
        )
      ) : candidates === null ? (
        <p className="text-xs text-slate-500">Cargando…</p>
      ) : !candidates.length ? (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-800">
          Nadie tiene el rol «Desempeño analítico · Químico». Asígnelo en Administración → Roles y permisos.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-100 bg-white/70">
          {candidates.map((candidate) => (
            <li key={candidate.user_id} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-slate-800">{candidate.full_name}</p>
                <p className="truncate text-xs text-slate-500">{candidate.email}</p>
              </div>
              <AnalyticalToggle
                checked={selected.has(candidate.user_id)}
                label={selected.has(candidate.user_id) ? 'Asignado' : 'No asignado'}
                onChange={(next) => toggle(candidate.user_id, next)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
