import { useMemo, useState } from 'react';
import { ArrowDownUp, Pin, SlidersHorizontal, Undo2 } from 'lucide-react';
import { adjustAllotment, cancelAllotmentTransfer, createAllotmentTransfer } from '../../../../api/service.api-vacations';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import type { AllotmentTransfer, EmployeeVacationFile } from '../../../../types/vacations';
import { notifySuccess } from '../../../../utils/notify';
import { iconButtonClass, inputClass, labelClass } from '../../employees/ui';
import { ReasonModal } from '../ReasonModal';
import { fmtDate } from '../vacationFormat';

type AllotmentRow = EmployeeVacationFile['allotments'][number];

interface AllotmentsSectionProps {
  employeeId: number;
  allotments: AllotmentRow[];
  transfers: AllotmentTransfer[];
  today: string;
  canManage: boolean;
  onChanged: () => void;
}

type Modal = { type: 'adjust'; allotmentId: number } | { type: 'transfer' } | { type: 'cancel'; transfer: AllotmentTransfer } | null;

const halfOf = (row: AllotmentRow): 1 | 2 => (Number(row.start_date.slice(5, 7)) <= 6 ? 1 : 2);
const shortLabel = (row: AllotmentRow): string => `${halfOf(row) === 1 ? 'Ene–Jun' : 'Jul–Dic'} ${row.start_date.slice(0, 4)}`;
const signed = (value: number): string => (value > 0 ? `+${value}` : String(value));
const round1 = (value: number): number => Math.round(value * 10) / 10;

/** Pares de semestres del mismo año que aun no terminan: entre ellos RH puede mover dias. */
const movablePairs = (allotments: AllotmentRow[], today: string): Array<{ year: string; first: AllotmentRow; second: AllotmentRow }> => {
  const byYear = new Map<string, { first?: AllotmentRow; second?: AllotmentRow }>();
  for (const row of allotments) {
    const year = row.start_date.slice(0, 4);
    const entry = byYear.get(year) ?? {};
    entry[halfOf(row) === 1 ? 'first' : 'second'] = row;
    byYear.set(year, entry);
  }
  return [...byYear.entries()]
    .filter(([, pair]) => pair.first && pair.second && pair.first.end_date >= today && pair.second.end_date >= today)
    .map(([year, pair]) => ({ year, first: pair.first!, second: pair.second! }))
    .sort((a, b) => a.year.localeCompare(b.year));
};

/**
 * «Cupo por semestre» de la ficha: cupo (con chincheta si RH fijo el libre),
 * arrastre, ajuste, dias movidos entre semestres y libre; RH ajusta el cupo o mueve dias de un semestre al otro
 * (mismo año, semestres vigentes, sin tope) y puede cancelar un movimiento.
 */
export const AllotmentsSection = ({ employeeId, allotments, transfers, today, canManage, onChanged }: AllotmentsSectionProps) => {
  const [modal, setModal] = useState<Modal>(null);
  const [adjustDays, setAdjustDays] = useState('0');
  const pairs = useMemo(() => movablePairs(allotments, today), [allotments, today]);
  const [pairYear, setPairYear] = useState('');
  const [direction, setDirection] = useState<'1to2' | '2to1'>('1to2');
  const [moveDays, setMoveDays] = useState('1');

  const pair = pairs.find((item) => item.year === pairYear) ?? pairs[0];
  const from = pair ? (direction === '1to2' ? pair.first : pair.second) : null;
  const to = pair ? (direction === '1to2' ? pair.second : pair.first) : null;
  const days = Number(moveDays);
  const validDays = Number.isFinite(days) && days > 0 && Math.abs(days * 2 - Math.round(days * 2)) < 1e-9;
  // El libre ya descuenta los dias colectivos por aplicar (Semana Santa...).
  const fromAfter = from ? round1(from.available_days - days) : 0;
  const movable = (transfer: AllotmentTransfer): boolean =>
    pairs.some((item) => [item.first.semester_id, item.second.semester_id].includes(transfer.from_semester_id) && [item.first.semester_id, item.second.semester_id].includes(transfer.to_semester_id));

  // El semestre mas reciente arriba (start_date en ISO: el orden de texto es cronologico).
  const rows = [...allotments].sort((a, b) => b.start_date.localeCompare(a.start_date));

  return (
    <section>
      <div className="mb-1 flex items-center gap-2">
        <h3 className="text-xs font-bold uppercase text-[var(--color-brand-700)]">Cupo por semestre</h3>
        {canManage && pairs.length > 0 ? (
          <button
            type="button"
            className={iconButtonClass}
            title="Mover días entre semestres del mismo año"
            onClick={() => {
              setPairYear(pairs[0]!.year);
              setDirection('1to2');
              setMoveDays('1');
              setModal({ type: 'transfer' });
            }}
          >
            <ArrowDownUp size={13} aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <table className="w-full text-xs">
        <thead className="text-left text-[10px] uppercase text-[var(--unilabor-neutral)]">
          <tr><th className="py-1">Semestre</th><th>Derecho</th><th>Cupo</th><th>Arrastre</th><th>Ajuste</th><th>Movido</th><th>Usado</th><th>En análisis</th><th title="Días colectivos (Semana Santa…) que descuentan y RH aún no aplica">Colect.</th><th>Libre</th><th /></tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.semester_id} className="border-t border-[rgba(0,65,106,0.05)]">
              <td className="py-1">{row.label}{!row.eligible ? ' · sin derecho aún' : ''}</td>
              <td>{row.annual_entitlement}</td>
              <td>
                {row.fixed_free_days !== null ? (
                  <span
                    className="inline-flex items-center gap-0.5 font-semibold text-[var(--color-brand-700)]"
                    title={`Libre fijado por RH: ${row.fixed_free_days} día(s). El cupo suma además los días colectivos que le descuentan.${row.fixed_reason ? ` ${row.fixed_reason}` : ''}`}
                  >
                    <Pin size={11} aria-hidden="true" />
                    {row.quota_days}
                  </span>
                ) : row.quota_days}
              </td>
              <td className={row.carried_in_days < 0 ? 'text-rose-700' : ''} title={row.carried_in_days < 0 ? 'Adelanto del semestre anterior: se descuenta de este cupo.' : undefined}>{row.carried_in_days}</td>
              <td title={row.adjustment_reason ?? undefined}>{row.adjustment_days}</td>
              <td>{row.transfer_days ? signed(row.transfer_days) : 0}</td>
              <td>{row.used_days}</td>
              <td>{row.pending_days}</td>
              <td>{row.collective_days}</td>
              <td className={`font-bold ${row.available_days < 0 ? 'text-rose-700' : ''}`}>{row.available_days}</td>
              <td>
                {canManage && row.allotment_id ? (
                  <button type="button" className={iconButtonClass} title="Ajustar cupo del semestre (adelanto, días adicionales o corrección)" onClick={() => {
                    setAdjustDays(String(row.adjustment_days));
                    setModal({ type: 'adjust', allotmentId: row.allotment_id! });
                  }}>
                    <SlidersHorizontal size={13} aria-hidden="true" />
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
          {allotments.length === 0 ? <tr><td colSpan={11} className="py-2 text-[var(--unilabor-neutral)]">Sin cupos: RH aún no pulsa «Calcular vacaciones» para este año.</td></tr> : null}
        </tbody>
      </table>

      {transfers.length > 0 ? (
        <ul className="mt-2 space-y-0.5 text-[11px]">
          {transfers.map((transfer) => (
            <li key={transfer.id} className={`flex items-center gap-1 ${transfer.cancelled_at ? 'text-[var(--unilabor-neutral)] line-through' : ''}`}
              title={transfer.cancelled_at ? `Cancelado ${fmtDate(transfer.cancelled_at.slice(0, 10))}${transfer.cancelled_by_name ? ` por ${transfer.cancelled_by_name}` : ''}: ${transfer.cancel_reason ?? ''}` : undefined}>
              <span>
                {fmtDate(transfer.created_at.slice(0, 10))} · {transfer.days} día(s) de {transfer.from_label.split(' (')[0]} a {transfer.to_label.split(' (')[0]} · {transfer.reason}
                {transfer.created_by_name ? ` · ${transfer.created_by_name}` : ''}
              </span>
              {canManage && !transfer.cancelled_at && movable(transfer) ? (
                <button type="button" className={iconButtonClass} title="Cancelar movimiento" onClick={() => setModal({ type: 'cancel', transfer })}>
                  <Undo2 size={12} aria-hidden="true" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {modal?.type === 'adjust' ? (
        <ReasonModal
          title="Ajustar cupo del semestre"
          description="Días que se suman (o restan) al cupo: adelantos autorizados, días adicionales a los de ley autorizados por la Dirección General, correcciones o saldos de antes del sistema. Para pasar días al otro semestre usa «Mover días»."
          confirmLabel="Guardar ajuste"
          onClose={() => setModal(null)}
          onConfirm={async (reason) => {
            try {
              await adjustAllotment(modal.allotmentId, Number(adjustDays), reason);
              notifySuccess('Cupo ajustado.');
              onChanged();
              return null;
            } catch (err) {
              return getApiErrorMessage(err, 'No se pudo ajustar.');
            }
          }}
        >
          <div>
            <label className={labelClass} htmlFor="allotment-days">Ajuste total (días, en pasos de 0.5)</label>
            <input id="allotment-days" type="number" step="0.5" min={-60} max={60} className={inputClass} value={adjustDays} onChange={(event) => setAdjustDays(event.target.value)} />
          </div>
        </ReasonModal>
      ) : null}

      {modal?.type === 'transfer' && pair && from && to ? (
        <ReasonModal
          title="Mover días entre semestres"
          description="Pasa días del cupo de un semestre al otro del mismo año. El total del año no cambia. No se avisa al colaborador."
          confirmLabel="Mover días"
          onClose={() => setModal(null)}
          onConfirm={async (reason) => {
            if (!validDays) return 'Indica los días a mover (mayor que 0, en pasos de 0.5).';
            try {
              await createAllotmentTransfer({ employee_id: employeeId, from_semester_id: from.semester_id, to_semester_id: to.semester_id, days, reason });
              notifySuccess(`${days} día(s) movidos a ${shortLabel(to)}.`);
              onChanged();
              return null;
            } catch (err) {
              return getApiErrorMessage(err, 'No se pudieron mover los días.');
            }
          }}
        >
          {pairs.length > 1 ? (
            <div>
              <label className={labelClass} htmlFor="transfer-year">Año</label>
              <select id="transfer-year" className={inputClass} value={pair.year} onChange={(event) => setPairYear(event.target.value)}>
                {pairs.map((item) => <option key={item.year} value={item.year}>{item.year}</option>)}
              </select>
            </div>
          ) : null}
          <div>
            <label className={labelClass} htmlFor="transfer-direction">Sentido</label>
            <select id="transfer-direction" className={inputClass} value={direction} onChange={(event) => setDirection(event.target.value as '1to2' | '2to1')}>
              <option value="1to2">{shortLabel(pair.first)} → {shortLabel(pair.second)}</option>
              <option value="2to1">{shortLabel(pair.second)} → {shortLabel(pair.first)}</option>
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="transfer-days">Días a mover (en pasos de 0.5)</label>
            <input id="transfer-days" type="number" step="0.5" min={0.5} className={inputClass} value={moveDays} onChange={(event) => setMoveDays(event.target.value)} />
          </div>
          {validDays ? (
            <div className="rounded-lg bg-[rgba(248,251,253,0.95)] px-3 py-2 text-xs">
              <p>Libre {shortLabel(from)}: {from.available_days} → <b className={fromAfter < 0 ? 'text-rose-700' : ''}>{fromAfter}</b>
                {from.collective_days > 0 ? <span className="text-[var(--unilabor-neutral)]"> (ya descuenta {from.collective_days} día(s) colectivo(s) por aplicar)</span> : null}
              </p>
              <p>Libre {shortLabel(to)}: {to.available_days} → <b>{round1(to.available_days + days)}</b></p>
              {fromAfter < 0 ? (
                <p className="mt-1 text-rose-700">{shortLabel(from)} queda con libre negativo: ya tiene días ocupados o en análisis por encima de su nuevo cupo.</p>
              ) : null}
            </div>
          ) : null}
        </ReasonModal>
      ) : null}

      {modal?.type === 'cancel' ? (
        <ReasonModal
          title="Cancelar movimiento"
          description={`Regresa ${modal.transfer.days} día(s) de ${modal.transfer.to_label.split(' (')[0]} a ${modal.transfer.from_label.split(' (')[0]}. El movimiento queda en el historial como cancelado.`}
          confirmLabel="Cancelar movimiento"
          onClose={() => setModal(null)}
          onConfirm={async (reason) => {
            try {
              await cancelAllotmentTransfer(modal.transfer.id, reason);
              notifySuccess('Movimiento cancelado.');
              onChanged();
              return null;
            } catch (err) {
              return getApiErrorMessage(err, 'No se pudo cancelar.');
            }
          }}
        />
      ) : null}
    </section>
  );
};
