import type { ReactNode } from 'react';
import type { DashboardAnalyte, DashboardCell } from '../../../api/service.api-analytical';
import { SigmaValue } from '../PerformanceParts';
import { Section } from '../results/ResultParts';
import { monthLabel } from '../ui/analyticalStyles';
import { levelOf, maxSd, previousEvaluated, type MonthFocus } from './analyteYearModel';
import { LEVEL_COLORS, distanceClass, fixed, sdIndex, unitNum } from './dashboardStyles';

interface Row {
  key: string;
  label: ReactNode;
  values: ReactNode[];
  /** Nivel de la gráfica que se pulsó. */
  selected?: boolean;
}

/** Tabla chica por nivel: la primera columna es el nivel y el resto, cifras. Deja pasar la rueda del mouse al panel. */
const FocusTable = ({ columns, rows }: { columns: string[]; rows: Row[] }) => (
  <div className="overflow-x-auto overflow-y-hidden overscroll-y-auto! rounded-xl border border-slate-200/80">
    <table className="w-full text-sm">
      <thead className="text-xs text-slate-500">
        <tr className="border-b border-slate-100">
          <th className="px-2 py-2 sm:px-3 text-left font-medium">Nivel</th>
          {columns.map((c) => <th key={c} className="px-2 py-2 sm:px-3 text-right font-medium">{c}</th>)}
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100 tabular-nums text-slate-700">
        {rows.map((row) => (
          <tr key={row.key} className={row.selected ? 'bg-lime-50/50 font-medium text-slate-900' : undefined}>
            <td className="whitespace-nowrap px-2 py-2.5 sm:px-3">{row.label}</td>
            {row.values.map((value, i) => <td key={i} className="px-2 py-2.5 sm:px-3 text-right">{value}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const LevelName = ({ level }: { level: number }) => (
  <span className="inline-flex items-center gap-1.5">
    <span className="h-2.5 w-2.5 rounded-full" style={{ background: LEVEL_COLORS[level - 1] }} aria-hidden /> Nivel {level}
  </span>
);

const limited = (value: number, limit: number | null, text: string) => (
  <span className={limit !== null && Math.abs(value) > limit ? 'font-semibold text-rose-700' : undefined}>{text}</span>
);

interface Props {
  analyte: DashboardAnalyte;
  cell: DashboardCell;
  month: string;
  focus: NonNullable<MonthFocus>;
}

/** Explica, con los datos del mes, la gráfica que se pulsó. */
export const MonthFocusSection = ({ analyte, cell, month, focus }: Props) => {
  const previousMonth = previousEvaluated(analyte, month);
  const previous = previousMonth ? analyte.months[previousMonth]! : null;
  /** «ago»: los dos meses son del mismo año. */
  const short = (m: string) => monthLabel(m).slice(0, 3);
  const beforeLabel = previousMonth ? short(previousMonth) : '';
  const unit = analyte.measurement_unit ? ` (${analyte.measurement_unit})` : '';
  /** Agrega la columna del mes anterior solo si hay uno con qué comparar. */
  const before = <T,>(value: T): T[] => (previous ? [value] : []);

  if (focus.chart === 'sigma') {
    return (
      <Section title="Sigma por nivel">
        <p className="text-sm text-slate-600">
          {cell.sigma < 4
            ? 'La sigma unificada es menor a 4: no reprueba el mes, pero pide más reglas de control.'
            : 'La sigma unificada es de 4 o más.'}
        </p>
        <FocusTable
          columns={[...before(`Sigma ${beforeLabel}`), `Sigma ${short(month)}`]}
          rows={[
            { key: 'u', label: 'Unificado', selected: true, values: [...before(previous && <SigmaValue sigma={previous.sigma} />), <SigmaValue sigma={cell.sigma} />] },
            ...cell.levels.map((l) => {
              const old = levelOf(previous, l.level);
              return {
                key: String(l.level),
                label: <LevelName level={l.level} />,
                values: [...before(old ? <SigmaValue sigma={old.sigma} /> : '—'), <SigmaValue sigma={l.sigma} />],
              };
            }),
          ]}
        />
        <p className="text-xs text-slate-500">Sigma = (ET permitido − sesgo) / CV</p>
      </Section>
    );
  }

  if (focus.chart === 'bias') {
    const out = cell.allowable_bias ? cell.levels.filter((l) => Math.abs(l.bias) > cell.allowable_bias!) : [];
    return (
      <Section title="Sesgo por nivel">
        <p className="text-sm text-slate-600">
          {!cell.allowable_bias
            ? 'No hay sesgo permitido registrado para este mes.'
            : `${out.length ? `Fuera de lo permitido: nivel ${out.map((l) => l.level).join(', ')}.` : 'Todos los niveles están dentro de lo permitido.'} Permitido: ±${fixed(cell.allowable_bias)} %.`}
        </p>
        <FocusTable
          columns={['Media', 'Media del grupo', ...before(`Sesgo ${beforeLabel} %`), `Sesgo ${short(month)} %`]}
          rows={cell.levels.map((l) => {
            const old = levelOf(previous, l.level);
            return {
              key: String(l.level),
              label: <LevelName level={l.level} />,
              values: [unitNum(l.mean), unitNum(l.group_mean), ...before(old ? fixed(old.bias) : '—'), limited(l.bias, cell.allowable_bias, fixed(l.bias))],
            };
          })}
        />
        <p className="text-xs text-slate-500">Sesgo = (media − media del grupo) / media del grupo × 100</p>
      </Section>
    );
  }

  if (focus.chart === 'distance') {
    return (
      <Section title="Distancia a la media del grupo">
        <p className="text-sm text-slate-600">Hasta 2 DE es lo esperado; más de 3, la media del laboratorio está lejos del grupo.</p>
        <FocusTable
          columns={['Media', 'Media del grupo', 'DE', 'Distancia (DE)']}
          rows={cell.levels.map((l) => {
            const z = sdIndex(l);
            return {
              key: String(l.level),
              label: <LevelName level={l.level} />,
              values: [unitNum(l.mean), unitNum(l.group_mean), unitNum(l.sd), <span className={distanceClass(z)}>{z === null ? '—' : fixed(z)}</span>],
            };
          })}
        />
        <p className="text-xs text-slate-500">Distancia = (media − media del grupo) / DE del laboratorio</p>
      </Section>
    );
  }

  const selectedLevel = 'level' in focus ? focus.level : null;
  return (
    <Section title={`Desviación estándar${unit}`}>
      <p className="text-sm text-slate-600">
        {cell.allowable_cv ? `La DE máxima sale del CV permitido (${fixed(cell.allowable_cv)} %).` : 'No hay CV permitido registrado para este mes.'}
      </p>
      <FocusTable
        columns={['Media', ...before(`DE ${beforeLabel}`), `DE ${short(month)}`, ...(cell.allowable_cv ? ['DE máxima'] : [])]}
        rows={cell.levels.map((l) => {
          const old = levelOf(previous, l.level);
          const limit = maxSd(cell, l);
          return {
            key: String(l.level),
            label: <LevelName level={l.level} />,
            selected: l.level === selectedLevel,
            values: [unitNum(l.mean), ...before(old ? unitNum(old.sd) : '—'), limited(l.sd, limit, unitNum(l.sd)), ...(limit !== null ? [unitNum(limit)] : [])],
          };
        })}
      />
      <p className="text-xs text-slate-500">DE = CV × media / 100</p>
    </Section>
  );
};
