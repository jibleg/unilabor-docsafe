import { CheckCircle2, ClipboardCheck, FileSignature, ListChecks, TriangleAlert } from 'lucide-react';
import { QualityStatTile } from '../../quality/ui/QualityStatTile';
import { monthShort } from './dashboardStyles';
import { pctOf, type ScopeSummary } from './overviewModel';

interface Props {
  summary: ScopeSummary;
  month: string | null;
  /** Registros ANA-REG-053 firmados / esperados (área-mes con captura) en el año. */
  records: { closed: number; expected: number };
  onOpenFollowups: () => void;
  onOpenClosures: () => void;
}

/** Fila de indicadores clave del nivel (todas las sedes, una sede o un área). */
export const ScopeKpis = ({ summary: s, month, records, onOpenFollowups, onOpenClosures }: Props) => {
  const cut = month ? monthShort(month) : '—';
  const pctCut = pctOf(s.acceptable, s.evaluated);
  const pctYear = pctOf(s.yearAcceptable, s.yearEvaluated);
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      <QualityStatTile
        icon={CheckCircle2}
        tone={pctCut !== null && pctCut < 100 ? 'rose' : 'emerald'}
        index={0}
        label={`% aceptables · ${cut}`}
        value={pctCut ?? 0}
        hint={`${s.acceptable} de ${s.evaluated} · año ${pctYear ?? '—'} %`}
      />
      <QualityStatTile icon={TriangleAlert} tone="amber" index={1} label={`Sigma < 4 · ${cut}`} value={s.sigmaBelow4} hint={`de ${s.evaluated} evaluados`} />
      <QualityStatTile icon={ClipboardCheck} tone="sky" index={2} label={`Evaluados · ${cut}`} value={s.evaluated} hint={`de ${s.active} analitos activos`} />
      <QualityStatTile
        icon={ListChecks}
        tone="slate"
        index={3}
        label="Seguimientos abiertos"
        value={s.followupsOpen}
        hint={`${s.nonconformities} incumplimiento(s) · año`}
        onClick={onOpenFollowups}
      />
      <QualityStatTile
        icon={FileSignature}
        tone="slate"
        index={4}
        label="Registros firmados"
        value={records.closed}
        hint={`de ${records.expected} área-mes con captura`}
        onClick={onOpenClosures}
      />
    </div>
  );
};
