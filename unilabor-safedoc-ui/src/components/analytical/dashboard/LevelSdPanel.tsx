import { MEAN_SOURCE_LABELS, type DashboardAnalyte } from '../../../api/service.api-analytical';
import { TrendLineChart } from './TrendLineChart';
import { LEVEL_COLORS, fixed, monthShort, sdIndex } from './dashboardStyles';

interface Props {
  analyte: DashboardAnalyte;
  /** Meses que se grafican (los del detalle del analito). */
  months: string[];
}

const decimalsFor = (value: number) => (Math.abs(value) >= 100 ? 1 : Math.abs(value) >= 10 ? 2 : 3);
const num = (value: number) => value.toLocaleString('es-MX', { minimumFractionDigits: decimalsFor(value), maximumFractionDigits: decimalsFor(value) });

/**
 * Desviación estándar por nivel de control: cuánto varía cada nivel mes a mes
 * (DE = CV × media / 100, en unidades del analito) y dónde cae la media del
 * laboratorio respecto a la del grupo de comparación, medida en DE (±1, ±2, ±3),
 * como en una gráfica de Levey-Jennings con un punto por mes.
 */
export const LevelSdPanel = ({ analyte, months }: Props) => {
  const levels = Array.from({ length: analyte.level_count }, (_, i) => i + 1);
  const levelOf = (month: string, level: number) => analyte.months[month]?.levels.find((l) => l.level === level) ?? null;
  const unit = analyte.measurement_unit ? ` (${analyte.measurement_unit})` : '';

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">Desviación estándar por nivel</h3>
        <p className="text-[11px] text-slate-500">
          DE = CV × media / 100{unit}. Una DE que sube indica más imprecisión en ese nivel; pase el mouse por un punto para ver el valor.
        </p>
      </div>
      <div className={`grid gap-5 ${levels.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
        {levels.map((level, i) => {
          const values = months.map((m) => levelOf(m, level)?.sd ?? null);
          const last = [...months].reverse().map((m) => levelOf(m, level)).find(Boolean);
          return (
            <div key={level} className="rounded-xl border border-slate-100 p-3">
              <p className="mb-1 flex items-baseline justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: LEVEL_COLORS[i] }} aria-hidden="true" /> Nivel {level}
                </span>
                {last && (
                  <span className="text-slate-500">
                    Último: media {num(last.mean)} · DE <span className="font-semibold text-slate-800">{num(last.sd)}</span> · CV {fixed(last.cv)} %
                  </span>
                )}
              </p>
              <TrendLineChart
                title={`DE nivel ${level}${unit}`}
                months={months}
                series={[{ label: `DE N${level}`, color: LEVEL_COLORS[i] ?? '#64748b', strong: true, values }]}
                format={num}
              />
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-100 p-3">
        <TrendLineChart
          title="Media del laboratorio frente a la del grupo, en DE"
          months={months}
          series={levels.map((level, i) => ({
            label: `Nivel ${level}`,
            color: LEVEL_COLORS[i] ?? '#64748b',
            strong: true,
            values: months.map((m) => {
              const l = levelOf(m, level);
              return l ? sdIndex(l) : null;
            }),
          }))}
          references={[
            { value: 3, label: '+3 DE', color: '#b91c1c' },
            { value: 2, label: '+2 DE', color: '#d97706' },
            { value: 1, label: '+1 DE', color: '#a3a3a3' },
            { value: 0, label: 'Media del grupo', color: '#525252' },
            { value: -1, label: '−1 DE', color: '#a3a3a3' },
            { value: -2, label: '−2 DE', color: '#d97706' },
            { value: -3, label: '−3 DE', color: '#b91c1c' },
          ]}
          format={(v) => `${fixed(v)} DE`}
          viewWidth={860}
          ticks={[-4, -3, -2, -1, 0, 1, 2, 3, 4]}
        />
        <p className="mt-1 text-[11px] text-slate-500">
          (media del laboratorio − media del grupo) / DE del laboratorio. Dentro de ±2 DE es lo esperado; más allá de ±3 DE la media del laboratorio está lejos del grupo (sesgo).
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-500">
            <tr className="border-b border-slate-100">
              <th className="px-2 py-2 text-left">Mes</th>
              <th className="px-2 py-2 text-left">Nivel</th>
              <th className="px-2 py-2 text-right">Media{unit}</th>
              <th className="px-2 py-2 text-right">DE</th>
              <th className="px-2 py-2 text-right">CV %</th>
              <th className="px-2 py-2 text-right">Media grupo</th>
              <th className="px-2 py-2 text-right">Dif. en DE</th>
              <th className="px-2 py-2 text-left">Origen de la media</th>
              <th className="px-2 py-2 text-right">n</th>
              <th className="px-2 py-2 text-left">Lote</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {months.flatMap((month) =>
              levels.map((level, i) => {
                const l = levelOf(month, level);
                if (!l) return null;
                const z = sdIndex(l);
                return (
                  <tr key={`${month}-${level}`} className={i === 0 ? 'border-t border-slate-100' : undefined}>
                    <td className="px-2 py-1 font-medium text-slate-700">{i === 0 ? monthShort(month) : ''}</td>
                    <td className="px-2 py-1">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ background: LEVEL_COLORS[i] }} aria-hidden="true" /> N{level}
                      </span>
                    </td>
                    <td className="px-2 py-1 text-right">{num(l.mean)}</td>
                    <td className="px-2 py-1 text-right font-semibold text-slate-800">{num(l.sd)}</td>
                    <td className="px-2 py-1 text-right">{fixed(l.cv)}</td>
                    <td className="px-2 py-1 text-right">{num(l.group_mean)}</td>
                    <td className={`px-2 py-1 text-right ${z !== null && Math.abs(z) > 3 ? 'font-semibold text-red-700' : z !== null && Math.abs(z) > 2 ? 'font-semibold text-amber-700' : ''}`}>
                      {z === null ? '—' : fixed(z)}
                    </td>
                    <td className="px-2 py-1 text-slate-600">{MEAN_SOURCE_LABELS[l.mean_source] ?? l.mean_source}</td>
                    <td className="px-2 py-1 text-right">{l.group_n ?? '—'}</td>
                    <td className="px-2 py-1 text-slate-600">{l.lot ?? '—'}</td>
                  </tr>
                );
              }),
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
