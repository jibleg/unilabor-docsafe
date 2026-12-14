import { AlertTriangle, BarChart3, CheckCircle2, ChevronDown, ClipboardCheck, History, XCircle } from 'lucide-react';
import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  MEAN_SOURCE_LABELS,
  getAnalyticalCatalogs,
  getMonthResults,
  type AnalyticalBranch,
  type SheetItem,
} from '../../api/service.api-analytical';
import { getApiErrorMessage } from '../../api/service.parsers';
import {
  AlertList,
  ConclusionBadge,
  ControlRuleLine,
  IndicatorsTable,
  RuleChangedBadge,
  SigmaValue,
  VerdictBadge,
} from '../../components/analytical/PerformanceParts';
import { CaptureHistoryModal } from '../../components/analytical/CaptureHistoryModal';
import { NoDataNotice } from '../../components/analytical/NoDataParts';
import { FollowupDrawer } from '../../components/analytical/followup/FollowupDrawer';
import { FollowupChips } from '../../components/analytical/followup/FollowupParts';
import { AnalyticalPageHeader, EmptyState } from '../../components/analytical/ui/analyticalUi';
import {
  ANALYTICAL,
  isResolved,
  statusOf,
  aInput,
  branchButtonLabel,
  changeTotal,
  historyButton,
  monthLabel,
  num,
  pct,
  previousMonth,
  ruleText,
  thisMonth,
} from '../../components/analytical/ui/analyticalStyles';
import { QualitySegmented } from '../../components/quality/ui/QualitySegmented';
import { QualityStatTile } from '../../components/quality/ui/QualityStatTile';
import { qCard } from '../../components/quality/ui/qualityStyles';
import { notifyError } from '../../utils/notify';
import { MonthField } from '../../components/MonthField';

/** Resultados del mes por sucursal: el ANA-REG-053 calculado. */
const AnalyticalResultsPage = () => {
  const [branches, setBranches] = useState<AnalyticalBranch[]>([]);
  const [branchId, setBranchId] = useState('');
  const [month, setMonth] = useState(previousMonth);
  const [items, setItems] = useState<SheetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<number | null>(null);
  const [followupId, setFollowupId] = useState<number | null>(null);
  const [historyOf, setHistoryOf] = useState<SheetItem | null>(null);

  useEffect(() => {
    getAnalyticalCatalogs()
      .then((catalogs) => {
        setBranches(catalogs.branches);
        setBranchId((current) => current || String(catalogs.branches[0]?.id ?? ''));
      })
      .catch((error) => notifyError(getApiErrorMessage(error, 'No se pudieron cargar las sucursales.')));
  }, []);

  const load = useCallback(async () => {
    if (!branchId) return;
    setLoading(true);
    try {
      setItems(await getMonthResults(Number(branchId), month));
    } catch (error) {
      notifyError(getApiErrorMessage(error, 'No se pudieron cargar los resultados.'));
    } finally {
      setLoading(false);
    }
  }, [branchId, month]);

  useEffect(() => {
    void load();
  }, [load]);

  const evaluated = items.filter((item) => item.performance);
  const rejected = evaluated.filter((item) => item.performance!.verdict === 'R').length;
  const withAlerts = items.filter((item) => (item.performance?.alerts.length ?? 0) + item.warnings.length > 0).length;
  const complete = items.filter(isResolved).length;

  return (
    <div className="space-y-5">
      <AnalyticalPageHeader
        icon={BarChart3}
        title="Resultados del mes"
        subtitle="Indicadores por analito con el límite vigente ese mes. El dictamen sale del unificado."
      >
        <div className="flex flex-wrap items-center gap-3">
          {branches.length > 0 && (
            <div className="overflow-x-auto">
              <QualitySegmented
                accent={ANALYTICAL}
                size="field"
                ariaLabel="Sucursal"
                value={branchId}
                onChange={(value) => {
                  setBranchId(value);
                  setOpenId(null);
                }}
                options={branches.map((b) => ({ value: String(b.id), label: branchButtonLabel(b.name), title: b.name }))}
              />
            </div>
          )}
          <MonthField
            inputClassName={aInput.replace('w-full', 'w-auto')}
            value={month}
            max={thisMonth()}
            aria-label="Mes"
            onChange={(value) => value && setMonth(value)}
          />
        </div>
      </AnalyticalPageHeader>

      {items.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <QualityStatTile icon={ClipboardCheck} tone="slate" index={0} label="Capturados" value={complete} hint={`de ${items.length} analitos`} />
          <QualityStatTile icon={CheckCircle2} tone="emerald" index={1} label="Aceptables" value={evaluated.length - rejected} hint={`de ${evaluated.length} evaluados`} />
          <QualityStatTile icon={XCircle} tone="rose" index={2} label="No aceptables" value={rejected} />
          <QualityStatTile icon={AlertTriangle} tone="amber" index={3} label="Con avisos" value={withAlerts} />
        </div>
      )}

      <div className={`${qCard} overflow-hidden`}>
        {loading && !items.length ? (
          <p className="px-6 py-10 text-center text-sm text-slate-500">Cargando…</p>
        ) : !items.length ? (
          <EmptyState icon={BarChart3} title="Sin analitos en esta sucursal" hint="Se asignan en «Por sucursal»." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-sm">
              <thead className="bg-slate-50/70 text-left text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Analito</th>
                  <th className="px-3 py-2.5 text-right">CV u %</th>
                  <th className="px-3 py-2.5 text-right">Sesgo u %</th>
                  <th className="px-3 py-2.5 text-right">ET u %</th>
                  <th className="px-3 py-2.5 text-center">CV · S · ET</th>
                  <th className="px-3 py-2.5 text-right">Sigma</th>
                  <th className="px-3 py-2.5">Dictamen</th>
                  <th className="px-3 py-2.5">Reglas</th>
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const p = item.performance;
                  const alerts = (p?.alerts.length ?? 0) + item.warnings.length;
                  const open = openId === item.branch_analyte_id;
                  const pending = item.followups.filter((f) => f.status !== 'CLOSED').length;
                  return (
                    <Fragment key={item.branch_analyte_id}>
                      <tr
                        className={`cursor-pointer transition hover:bg-lime-50/40 ${item.is_active ? '' : 'opacity-60'}`}
                        onClick={() => setOpenId(open ? null : item.branch_analyte_id)}
                      >
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-slate-800">
                            {item.analyte_name}
                            {alerts > 0 && <AlertTriangle size={13} className="ml-1.5 inline text-amber-500" aria-label="Con avisos" />}
                            {pending > 0 && (
                              <span className="ml-1.5 rounded-full bg-amber-50 px-1.5 py-px text-[10px] font-semibold text-amber-800" title="Seguimientos sin cerrar">
                                {pending} seg.
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-slate-500">{item.area_name}</p>
                        </td>
                        {p ? (
                          <>
                            <td className="px-3 py-2.5 text-right tabular-nums">{num(p.unified.cv)}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums">{num(p.unified.bias)}</td>
                            <td className="px-3 py-2.5 text-right tabular-nums">{num(p.unified.te)}</td>
                            <td className="px-3 py-2.5">
                              <div className="flex justify-center gap-1">
                                <ConclusionBadge value={p.unified.cv_conclusion} />
                                <ConclusionBadge value={p.unified.bias_conclusion} />
                                <ConclusionBadge value={p.unified.te_conclusion} />
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-right"><SigmaValue sigma={p.unified.sigma} /></td>
                            <td className="px-3 py-2.5"><VerdictBadge verdict={p.verdict} /></td>
                            <td className="px-3 py-2.5 text-xs text-slate-600">
                              <span className="whitespace-nowrap">{ruleText(p.westgard)}</span>
                              {item.control && (
                                <span className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                                  desde {monthLabel(item.control.applies_from)} <RuleChangedBadge control={item.control} />
                                </span>
                              )}
                            </td>
                          </>
                        ) : (
                          <td colSpan={7} className="px-3 py-2.5">
                            <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusOf(item).className}`}>
                              {item.limit || item.no_data ? statusOf(item).label : 'Sin límite vigente'}
                            </span>
                          </td>
                        )}
                        <td className="pr-3 text-slate-400">
                          <ChevronDown size={16} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
                        </td>
                      </tr>
                      {open && (
                        <tr>
                          <td colSpan={9} className="space-y-3 bg-slate-50/40 px-4 py-4">
                            {item.limit && (
                              <p className="text-xs text-slate-600">
                                Límite: <span className="font-medium">{item.limit.source_name}</span> desde {monthLabel(item.limit.valid_from)} · CV{' '}
                                {pct(item.limit.allowable_cv)} · Sesgo {pct(item.limit.allowable_bias)} · ET {pct(item.limit.allowable_te)}
                              </p>
                            )}
                            {item.no_data && (
                              <NoDataNotice record={item.no_data} analyteName={item.analyte_name} month={month} canVoid={false} onVoided={() => void load()} />
                            )}
                            {p && <IndicatorsTable performance={p} />}
                            <ControlRuleLine item={item} />
                            {item.levels.length > 0 && (
                              <ul className="space-y-0.5 text-xs text-slate-500">
                                {item.levels.map((level) => (
                                  <li key={level.level}>
                                    Nivel {level.level}: media {num(level.mean, 3)} vs. grupo {num(level.group_mean, 3)} ·{' '}
                                    {MEAN_SOURCE_LABELS[level.mean_source]}
                                    {level.group_n !== null ? ` (n=${level.group_n})` : ''}
                                    {level.lot ? ` · lote ${level.lot}` : ''} · capturó {level.captured_by_name ?? '—'}
                                  </li>
                                ))}
                              </ul>
                            )}
                            {item.levels.length > 0 && (
                              <button type="button" className={historyButton} onClick={() => setHistoryOf(item)}>
                                <History size={13} />
                                {changeTotal(item) ? `${changeTotal(item)} corrección(es)` : 'Historial de captura'}
                              </button>
                            )}
                            <AlertList item={item} />
                            <FollowupChips followups={item.followups} onOpen={setFollowupId} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {historyOf && (
        <CaptureHistoryModal
          branchAnalyteId={historyOf.branch_analyte_id}
          analyteName={historyOf.analyte_name}
          month={month}
          onClose={() => setHistoryOf(null)}
        />
      )}
      <FollowupDrawer followupId={followupId} onClose={() => setFollowupId(null)} onChanged={() => void load()} />
    </div>
  );
};

export default AnalyticalResultsPage;
