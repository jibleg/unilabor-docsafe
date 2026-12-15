import { Pencil, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { listWestgardPolicies, type WestgardPolicy, type WestgardTier } from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import { notifyError } from '../../utils/notify';
import { qCard } from '../quality/ui/qualityStyles';
import { WestgardPolicyDrawer } from './WestgardPolicyDrawer';
import { AnalyticalPrimaryButton, EmptyState } from './ui/analyticalUi';
import { aIconButton, monthLabel, num, thisMonth } from './ui/analyticalStyles';

interface Props {
  canManage: boolean;
}

/** La primera versión (sembrada) rige desde siempre: se muestra así en vez de «ene 2000». */
const sinceLabel = (policy: WestgardPolicy, oldest: boolean) => (oldest ? 'Desde el inicio' : `Desde ${monthLabel(policy.valid_from)}`);

const TierTable = ({ tiers, levelCount }: { tiers: WestgardTier[]; levelCount: 2 | 3 }) => {
  const rows = tiers.filter((tier) => tier.level_count === levelCount);
  const lowest = rows.filter((tier) => tier.min_sigma !== null).at(-1)?.min_sigma ?? undefined;
  return (
    <div className="overflow-hidden rounded-xl border border-slate-100">
      <p className="bg-slate-50/80 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500">{levelCount} niveles</p>
      <table className="w-full text-xs">
        <tbody className="divide-y divide-slate-100 text-slate-700">
          {rows.map((tier) => (
            <tr key={`${tier.min_sigma}`}>
              <td className="w-20 px-3 py-1.5 tabular-nums text-slate-500">
                {tier.min_sigma !== null
                  ? `≥ ${num(tier.min_sigma, tier.min_sigma % 1 ? 2 : 0)}`
                  : lowest === undefined
                    ? 'Toda sigma'
                    : `< ${num(lowest, lowest % 1 ? 2 : 0)}`}
              </td>
              <td className="px-3 py-1.5 font-medium">{tier.rules}</td>
              <td className="w-20 px-3 py-1.5 text-right tabular-nums text-slate-500">N{tier.n} R{tier.r}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/** Versiones de la tabla sigma → reglas de control (ANA-PRC-003). */
export const WestgardPoliciesPanel = ({ canManage }: Props) => {
  const [policies, setPolicies] = useState<WestgardPolicy[]>([]);
  const [loading, setLoading] = useState(true);
  const [drawer, setDrawer] = useState<{ open: boolean; editing: WestgardPolicy | null }>({ open: false, editing: null });

  const load = useCallback(async () => {
    try {
      setPolicies(await listWestgardPolicies());
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudieron cargar las reglas de control.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const current = policies.find((policy) => policy.valid_from <= thisMonth()) ?? null;
  const oldestId = policies.at(-1)?.id;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-slate-600">
          La regla de cada analito sale de su sigma unificada (a 2 decimales) con la versión vigente en el mes evaluado. Cada
          resultado guarda la versión con la que se evaluó.
        </p>
        {canManage && (
          <AnalyticalPrimaryButton onClick={() => setDrawer({ open: true, editing: null })} disabled={loading}>
            <ShieldCheck size={16} /> Nueva versión
          </AnalyticalPrimaryButton>
        )}
      </div>

      {loading ? (
        <p className={`${qCard} px-6 py-10 text-center text-sm text-slate-500`}>Cargando…</p>
      ) : !policies.length ? (
        <div className={qCard}>
          <EmptyState icon={ShieldCheck} title="Sin versiones" hint="Registre la tabla del ANA-PRC-003 para poder evaluar." />
        </div>
      ) : (
        policies.map((policy) => (
          <section key={policy.id} className={`${qCard} relative space-y-3 p-4 ${canManage ? 'hover:border-lime-300' : ''}`}>
            <header className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-800">
                  {canManage ? (
                    // El botón cubre toda la tarjeta: abre la ficha de la versión.
                    <button
                      type="button"
                      className="card-link text-left"
                      onClick={() => setDrawer({ open: true, editing: policy })}
                    >
                      {policy.document_code} · {policy.document_version}
                    </button>
                  ) : (
                    `${policy.document_code} · ${policy.document_version}`
                  )}
                  {policy.id === current?.id && (
                    <span className="rounded-full bg-lime-100 px-2 py-0.5 text-[11px] font-semibold text-lime-800">Vigente</span>
                  )}
                </p>
                <p className="text-xs text-slate-500">
                  {sinceLabel(policy, policy.id === oldestId)} · {policy.usage_count} evaluación(es)
                  {policy.created_by_name ? ` · registró ${policy.created_by_name}` : ''}
                </p>
                {policy.notes && <p className="mt-1 text-xs text-slate-500">{policy.notes}</p>}
              </div>
              {canManage && (
                <button type="button" className={`${aIconButton} relative z-10`} title="Datos del documento" aria-label="Datos del documento" onClick={() => setDrawer({ open: true, editing: policy })}>
                  <Pencil size={15} />
                </button>
              )}
            </header>
            <div className="grid gap-3 md:grid-cols-2">
              <TierTable tiers={policy.tiers} levelCount={2} />
              <TierTable tiers={policy.tiers} levelCount={3} />
            </div>
          </section>
        ))
      )}

      <WestgardPolicyDrawer
        open={drawer.open}
        editing={drawer.editing}
        base={policies[0] ?? null}
        onClose={() => setDrawer((prev) => ({ ...prev, open: false }))}
        onSaved={() => {
          setDrawer((prev) => ({ ...prev, open: false }));
          void load();
        }}
      />
    </div>
  );
};
