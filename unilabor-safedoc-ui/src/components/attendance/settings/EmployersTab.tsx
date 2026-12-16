import { useCallback, useEffect, useState } from 'react';
import { Building2, Pencil, Plus, UserRound } from 'lucide-react';
import { listEmployers, PERSON_TYPE_LABEL, type Employer } from '../../../api/service.api-attendance-employers';
import { primaryButtonClass } from '../devices/ModalShell';
import { EmployerDrawer } from './EmployerDrawer';
import { TabStatus } from './TabStatus';

/** Patrones que aparecen en el registro de jornada. */
export const EmployersTab = () => {
  const [employers, setEmployers] = useState<Employer[] | null>(null);
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState<Employer | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(
    () =>
      listEmployers()
        .then((data) => {
          setEmployers(data);
          setError(false);
        })
        .catch(() => setError(true)),
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  if (!employers) return <TabStatus loading={!error} error={error} onRetry={() => void load()} label="Cargando patrones…" />;

  const edit = (employer: Employer | null) => {
    setEditing(employer);
    setOpen(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" className={primaryButtonClass} onClick={() => edit(null)}>
          <Plus size={16} /> Nuevo patrón
        </button>
      </div>
      {employers.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-[rgba(15,23,42,0.2)] p-10 text-center text-sm text-slate-500">Aún no hay patrones.</p>
      ) : (
        <ul className="divide-y divide-[rgba(15,23,42,0.08)] rounded-3xl border border-[rgba(15,23,42,0.1)] bg-white/90">
          {employers.map((employer) => {
            const Icon = employer.person_type === 'individual' ? UserRound : Building2;
            return (
              <li key={employer.id} className={`flex items-center gap-3 px-4 py-3 ${employer.is_active ? '' : 'opacity-60'}`}>
                <Icon size={20} className="shrink-0 text-[var(--color-brand-700)]" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[var(--unilabor-ink)]" title={employer.legal_name}>{employer.legal_name}</p>
                  <p className="text-xs text-slate-500">
                    {PERSON_TYPE_LABEL[employer.person_type]} · {employer.tax_id} · {employer.employer_registration ?? 'Sin registro patronal'}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-semibold text-slate-600">
                  {employer.is_active ? `${employer.employee_count} ${employer.employee_count === 1 ? 'colaborador' : 'colaboradores'}` : 'Inactivo'}
                </span>
                <button type="button" aria-label={`Editar ${employer.legal_name}`} title="Editar" onClick={() => edit(employer)}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[rgba(15,23,42,0.14)] text-[var(--color-brand-700)] hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)]">
                  <Pencil size={14} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <EmployerDrawer
        open={open}
        employer={editing}
        onClose={() => setOpen(false)}
        onSaved={() => {
          setOpen(false);
          void load();
        }}
      />
    </div>
  );
};
