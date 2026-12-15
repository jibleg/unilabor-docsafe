import { ArrowRight, CalendarDays } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { getMonthResults, type DashboardAnalyte, type SheetItem } from '../../../api/service.api-analytical';
import { QualityDrawer } from '../../quality/ui/QualityDrawer';
import { CaptureHistoryModal } from '../CaptureHistoryModal';
import { FollowupDrawer } from '../followup/FollowupDrawer';
import { IndicatorsTable } from '../PerformanceParts';
import { attentionRows } from '../results/attention';
import { Attention, CaptureData, ResultSummary, Section } from '../results/ResultParts';
import { AreaTag } from '../ui/AreaLabel';
import { ANALYTICAL, EYEBROW, monthLabel } from '../ui/analyticalStyles';
import { AnalyticalPrimaryButton } from '../ui/analyticalUi';
import { cellIndicators, cellRule, emptyReason, type MonthFocus } from './analyteYearModel';
import { MonthFocusSection } from './MonthFocusSection';

export interface MonthSelection {
  /** AAAA-MM */
  month: string;
  focus: MonthFocus;
}

interface Props {
  branchId: number;
  analyte: DashboardAnalyte;
  selection: MonthSelection | null;
  onClose: () => void;
  onOpenMonth: (month: string) => void;
  onChanged: () => void;
}

/**
 * Detalle de un mes del analito. Abre al instante con la celda que el tablero ya
 * tiene; una sola consulta completa después los seguimientos y la captura.
 */
export const MonthDetailDrawer = ({ branchId, analyte, selection, onClose, onOpenMonth, onChanged }: Props) => {
  // El panel sale deslizándose: conserva el último mes mientras se cierra.
  const [shown, setShown] = useState(selection);
  if (selection && selection !== shown) setShown(selection);
  const [loaded, setLoaded] = useState<{ month: string; item: SheetItem | null } | null>(null);
  const [version, setVersion] = useState(0);
  const [followupId, setFollowupId] = useState<number | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const analyteId = analyte.branch_analyte_id;
  const openMonth = selection?.month ?? null;
  useEffect(() => {
    if (!openMonth) return undefined;
    let alive = true;
    getMonthResults(branchId, openMonth)
      .then((items) => alive && setLoaded({ month: openMonth, item: items.find((i) => i.branch_analyte_id === analyteId) ?? null }))
      // Sin este complemento la ficha sigue sirviendo: los avisos ya vienen en la celda.
      .catch(() => alive && setLoaded({ month: openMonth, item: null }));
    return () => {
      alive = false;
    };
  }, [branchId, analyteId, openMonth, version]);

  // El foco entra al panel (Tab recorre su contenido) y al cerrar vuelve al mes pulsado.
  const content = useRef<HTMLDivElement>(null);
  const isOpen = selection !== null;
  useEffect(() => {
    if (!isOpen) return undefined;
    const opener = document.activeElement;
    content.current?.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && opener !== document.body) opener.focus({ preventScroll: true });
    };
  }, [isOpen]);

  const month = shown?.month ?? '';
  const cell = analyte.months[month] ?? null;
  const item = loaded?.month === month ? loaded.item : null;
  const empty = cell ? null : emptyReason(analyte, month);
  const rows = item ? attentionRows(item) : (cell?.alerts ?? []).map((message, i) => ({ key: `alert-${i}`, message, followup: null }));

  return (
    <>
      <QualityDrawer
        open={isOpen}
        onClose={onClose}
        accent={ANALYTICAL}
        eyebrow={EYEBROW}
        icon={CalendarDays}
        title={`${analyte.analyte_name} · ${monthLabel(month)}`}
        subtitle={<AreaTag area={analyte.area_name} />}
        footer={
          <AnalyticalPrimaryButton onClick={() => onOpenMonth(month)}>
            Ver en Resultados <ArrowRight size={15} aria-hidden />
          </AnalyticalPrimaryButton>
        }
      >
        {shown && (
          <div ref={content} tabIndex={-1} className="space-y-6 outline-none">
            {cell && <ResultSummary sigma={cell.sigma} sigmaLabel={cell.sigma_label} verdict={cell.verdict} rule={cellRule(cell)} control={item?.control ?? null} />}
            {empty && (
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50 px-4 py-3">
                <p className="text-sm font-semibold text-slate-900">{empty.title}</p>
                <p className="mt-1 whitespace-pre-line text-sm text-slate-600">{empty.detail}</p>
              </div>
            )}
            {cell && shown.focus && <MonthFocusSection analyte={analyte} cell={cell} month={month} focus={shown.focus} />}
            <Attention rows={rows} onOpenFollowup={setFollowupId} />
            {cell && (
              <Section title="Indicadores por nivel">
                <IndicatorsTable performance={cellIndicators(cell)} limit={cell} />
                {item?.limit && (
                  <p className="text-xs text-slate-500">
                    Permitido: {item.limit.source_name}, desde {monthLabel(item.limit.valid_from)}
                  </p>
                )}
              </Section>
            )}
            {item && <CaptureData item={item} onOpenHistory={() => setHistoryOpen(true)} />}
          </div>
        )}
      </QualityDrawer>
      {historyOpen && (
        <CaptureHistoryModal branchAnalyteId={analyteId} analyteName={analyte.analyte_name} month={month} onClose={() => setHistoryOpen(false)} />
      )}
      <FollowupDrawer
        followupId={followupId}
        onClose={() => setFollowupId(null)}
        onChanged={() => {
          setVersion((n) => n + 1);
          onChanged();
        }}
      />
    </>
  );
};
