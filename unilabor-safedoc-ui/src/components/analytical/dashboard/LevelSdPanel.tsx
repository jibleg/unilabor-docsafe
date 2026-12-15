import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import type { DashboardAnalyte } from '../../../api/service.api-analytical';
import { qCard } from '../../quality/ui/qualityStyles';
import { levelOf, maxSd, sdReading, type MonthFocus } from './analyteYearModel';
import { LEVEL_COLORS, distanceClass, fixed, monthShort, sdIndex, unitNum } from './dashboardStyles';
import { MonthChart } from './MonthChart';

interface Props {
  analyte: DashboardAnalyte;
  /** Meses que se grafican (los del detalle del analito). */
  months: string[];
  onSelect: (month: string, focus: MonthFocus) => void;
}

const levelsOf = (analyte: DashboardAnalyte) => Array.from({ length: analyte.level_count }, (_, i) => i + 1);

/**
 * Desviación estándar por nivel de control: cuánto varía cada nivel mes a mes
 * (DE = CV × media / 100, en unidades del analito) contra la máxima que permite el CV.
 */
export const LevelSdPanel = ({ analyte, months, onSelect }: Props) => {
  const levels = levelsOf(analyte);
  const cells = months.map((m) => analyte.months[m] ?? null);
  const hasLimit = cells.some((c) => c?.allowable_cv);
  const unit = analyte.measurement_unit ?? 'DE';

  return (
    <section className={`${qCard} space-y-5 p-5`}>
      <header>
        <h3 className="text-sm font-semibold text-slate-900">Desviación estándar (DE) por nivel</h3>
        {hasLimit && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-600">
            <span className="h-3 w-3 rounded-sm bg-[#e3f7ea] ring-1 ring-inset ring-slate-900/10" aria-hidden />
            Permitido (según el CV máximo)
          </p>
        )}
      </header>
      <div className={`grid gap-6 ${levels.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
        {levels.map((level, i) => (
          <MonthChart
            key={level}
            name={`Desviación estándar del nivel ${level}`}
            title={
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: LEVEL_COLORS[i] }} aria-hidden /> Nivel {level}
              </span>
            }
            description={sdReading(analyte, months, level)}
            unit={unit}
            months={months}
            series={[{ label: 'DE', color: LEVEL_COLORS[i] ?? '#64748b', main: true, values: cells.map((c) => levelOf(c, level)?.sd ?? null) }]}
            allowed={cells.map((c) => {
              const l = levelOf(c, level);
              const limit = c && l ? maxSd(c, l) : null;
              return limit ? { min: 0, max: limit } : null;
            })}
            include={[0]}
            height={190}
            format={unitNum}
            onSelect={(month) => onSelect(month, { chart: 'sd', level })}
          />
        ))}
      </div>
      <p className="border-t border-slate-100 pt-2.5 text-xs leading-relaxed text-slate-600">
        Cuánto varía el control en el mes. Más baja es mejor; si sube, el método es menos preciso.
        {!hasLimit && ' Este analito no tiene CV permitido, por eso no lleva franja.'}
      </p>
    </section>
  );
};

/** A cuántas DE queda la media del laboratorio de la del grupo, con los datos por nivel. */
export const GroupDistancePanel = ({ analyte, months, onSelect }: Props) => {
  const [tableOpen, setTableOpen] = useState(false);
  const levels = levelsOf(analyte);
  const cells = months.map((m) => analyte.months[m] ?? null);

  return (
    <section className={`${qCard} p-5`}>
      <MonthChart
        title="Distancia a la media del grupo"
        name="Distancia a la media del grupo, en DE"
        description="Compara la media del laboratorio con la del grupo, medida en DE de cada nivel. Entre −2 y 2 es lo esperado. Arriba de cero, el laboratorio mide más alto que el grupo; abajo, más bajo."
        unit="DE"
        months={months}
        series={levels.map((level, i) => ({
          label: `Nivel ${level}`,
          short: `N${level}`,
          color: LEVEL_COLORS[i] ?? '#64748b',
          values: cells.map((c) => {
            const l = levelOf(c, level);
            return l ? sdIndex(l) : null;
          }),
        }))}
        zones={[
          { from: -Infinity, to: -3, tone: 'bad' },
          { from: -3, to: -2, tone: 'warn' },
          { from: -2, to: 2, tone: 'good' },
          { from: 2, to: 3, tone: 'warn' },
          { from: 3, to: Infinity, tone: 'bad' },
        ]}
        marks={[-3, -2, 0, 2, 3]}
        legend={[
          { tone: 'good', label: 'Hasta 2: esperado' },
          { tone: 'warn', label: 'De 2 a 3: vigilar' },
          { tone: 'bad', label: 'Más de 3: lejos del grupo' },
        ]}
        format={fixed}
        onSelect={(month) => onSelect(month, { chart: 'distance' })}
      />

      <div className="mt-4 border-t border-slate-100 pt-3">
        <button
          type="button"
          aria-expanded={tableOpen}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-lime-700 hover:underline"
          onClick={() => setTableOpen((v) => !v)}
        >
          <ChevronDown size={14} className={`transition-transform ${tableOpen ? 'rotate-180' : ''}`} aria-hidden />
          {tableOpen ? 'Ocultar datos por nivel' : 'Ver datos por nivel'}
        </button>
        {tableOpen && (
          <div className="mt-3 overflow-x-auto overflow-y-hidden">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-xs text-slate-500">
                <tr className="border-b border-slate-100">
                  <th className="px-2 py-2 text-left font-medium">Mes</th>
                  <th className="px-2 py-2 text-left font-medium">Nivel</th>
                  <th className="px-2 py-2 text-right font-medium">Media{analyte.measurement_unit ? ` (${analyte.measurement_unit})` : ''}</th>
                  <th className="px-2 py-2 text-right font-medium">Media del grupo</th>
                  <th className="px-2 py-2 text-right font-medium">DE</th>
                  <th className="px-2 py-2 text-right font-medium">CV %</th>
                  <th className="px-2 py-2 text-right font-medium">Distancia (DE)</th>
                </tr>
              </thead>
              <tbody className="tabular-nums text-slate-700">
                {months.flatMap((month) =>
                  levels.map((level, i) => {
                    const l = levelOf(analyte.months[month], level);
                    if (!l) return null;
                    const z = sdIndex(l);
                    return (
                      <tr
                        key={`${month}-${level}`}
                        className={`cursor-pointer ${i === 0 ? 'border-t border-slate-100' : ''}`}
                        onClick={() => onSelect(month, { chart: 'sd', level })}
                      >
                        <td className="px-2 py-1.5 font-medium text-slate-900">
                          {i === 0 && <button type="button" className="hover:underline">{monthShort(month)}</button>}
                        </td>
                        <td className="px-2 py-1.5">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-full" style={{ background: LEVEL_COLORS[i] }} aria-hidden /> {level}
                          </span>
                        </td>
                        <td className="px-2 py-1.5 text-right">{unitNum(l.mean)}</td>
                        <td className="px-2 py-1.5 text-right">{unitNum(l.group_mean)}</td>
                        <td className="px-2 py-1.5 text-right font-medium text-slate-900">{unitNum(l.sd)}</td>
                        <td className="px-2 py-1.5 text-right">{fixed(l.cv)}</td>
                        <td className={`px-2 py-1.5 text-right ${distanceClass(z)}`}>{z === null ? '—' : fixed(z)}</td>
                      </tr>
                    );
                  }),
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
};
