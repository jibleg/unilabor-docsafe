import { BarChart3 } from 'lucide-react';
import { useCallback, useState } from 'react';
import { getIndicatorComparison } from '../../api/service.api-quality-indicators';
import { comparisonRows, type ComparisonRow } from '../../components/quality/indicators/boardModel';
import { ComparisonMatrix } from '../../components/quality/indicators/ComparisonMatrix';
import { ComparisonModal } from '../../components/quality/indicators/ComparisonModal';
import { EmptyNote } from '../../components/quality/indicators/IndicatorParts';
import { YearNav } from '../../components/quality/indicators/UnitYearBar';
import { QualityPageHeader } from '../../components/quality/ui/QualityPageHeader';
import { qCard } from '../../components/quality/ui/qualityStyles';
import { staleProps, useKeyedData } from '../../hooks/useKeyedData';

/** Comparativo entre unidades: el acumulado del año de cada indicador en cada una, sin consolidar. */
const IndicatorComparisonPage = () => {
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [open, setOpen] = useState<ComparisonRow | null>(null);
  const fetchComparison = useCallback(async () => {
    const { branches, items } = await getIndicatorComparison(year);
    return { branches, rows: comparisonRows(items) };
  }, [year]);
  const { data, ready, failed } = useKeyedData(String(year), fetchComparison, 'No se pudo cargar el comparativo.');

  return (
    <div className="space-y-5">
      <QualityPageHeader
        icon={BarChart3}
        title="Comparativo entre unidades"
        subtitle="Acumulado del año y periodos capturados en cada unidad."
        actions={<YearNav year={year} onYear={setYear} />}
      />
      {!data ? (
        <p className="py-10 text-center text-sm text-slate-500">{failed ? 'No se pudo cargar el comparativo.' : 'Cargando…'}</p>
      ) : !data.rows.length ? (
        <div className={qCard}><EmptyNote icon={BarChart3} title="Ninguna unidad mide indicadores todavía" hint="Se agregan en Configuración, «Por unidad»." /></div>
      ) : (
        <div {...staleProps(ready)}><ComparisonMatrix branches={data.branches} rows={data.rows} onOpen={setOpen} /></div>
      )}
      {open && data && <ComparisonModal row={open} branches={data.branches} year={year} onClose={() => setOpen(null)} />}
    </div>
  );
};

export default IndicatorComparisonPage;
