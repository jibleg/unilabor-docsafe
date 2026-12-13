import { useCallback, useEffect, useState } from 'react';
import { FileSpreadsheet, MailCheck, Plus } from 'lucide-react';
import { generateAccounting, listAccounting, markAccountingSent, VACATION_PATHS } from '../../../../api/service.api-vacations';
import { downloadAttendanceFile } from '../../../../api/service.api-attendance-common';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import type { AccountingReport } from '../../../../types/vacations';
import { notifyError, notifySuccess } from '../../../../utils/notify';
import { cardClass, iconButtonClass, inputClass, labelClass, secondaryButtonClass } from '../../employees/ui';
import { ReasonModal } from '../ReasonModal';
import { fmtDate } from '../vacationFormat';
import { DateField } from '../../../DateField';

/** Relacion quincenal para Contabilidad (prima vacacional) con registro de a quien y cuando se envio. */
export const AccountingPanel = ({ canManage }: { canManage: boolean }) => {
  const [reports, setReports] = useState<AccountingReport[]>([]);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sending, setSending] = useState<AccountingReport | null>(null);

  const load = useCallback(() => {
    void listAccounting()
      .then((data) => {
        setReports(data.reports);
        setFrom((value) => value || data.suggested.from);
        setTo((value) => value || data.suggested.to);
      })
      .catch((err) => notifyError(getApiErrorMessage(err, 'No se pudieron cargar las relaciones.')));
  }, []);
  useEffect(load, [load]);

  const generate = async () => {
    try {
      await generateAccounting(from, to);
      notifySuccess('Relación generada.');
      load();
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo generar la relación.'));
    }
  };

  return (
    <div className={cardClass}>
      <h2 className="text-sm font-bold text-[var(--color-brand-700)]">Relación para Contabilidad</h2>
      <p className="mb-3 text-[11px] text-[var(--unilabor-neutral)]">Vacaciones que inician en la quincena elegida, para pagar la prima vacacional una quincena antes.</p>
      {canManage ? (
        <div className="mb-3 flex flex-wrap items-end gap-2">
          <div>
            <label className={labelClass} htmlFor="acc-from">Inician del</label>
            <DateField id="acc-from" inputClassName={inputClass} value={from} onChange={(value) => setFrom(value)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="acc-to">al</label>
            <DateField id="acc-to" inputClassName={inputClass} value={to} onChange={(value) => setTo(value)} />
          </div>
          <button type="button" className={secondaryButtonClass} onClick={() => void generate()} disabled={!from || !to}>
            <Plus size={15} aria-hidden="true" /> Generar
          </button>
        </div>
      ) : null}
      <table className="w-full text-xs">
        <thead className="text-left text-[10px] uppercase text-[var(--unilabor-neutral)]">
          <tr><th className="py-1">Periodo</th><th>Vacaciones</th><th>Generó</th><th>Envío</th><th /></tr>
        </thead>
        <tbody>
          {reports.map((report) => (
            <tr key={report.id} className="border-t border-[rgba(15,23,42,0.05)]">
              <td className="py-1">{fmtDate(report.period_from)} al {fmtDate(report.period_to)}</td>
              <td>{report.rows}</td>
              <td>{report.generated_by_name ?? '—'} · {fmtDate(report.generated_at)}</td>
              <td>{report.sent_at ? `${fmtDate(report.sent_at)} a ${report.sent_to}` : <span className="text-amber-700">Sin enviar</span>}</td>
              <td className="flex justify-end gap-1 py-1">
                <button type="button" className={iconButtonClass} title="Descargar Excel" onClick={() => void downloadAttendanceFile(VACATION_PATHS.accountingExcel(report.id), {}, `Vacaciones-Contabilidad-${report.period_from}.xlsx`).catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo descargar.')))}>
                  <FileSpreadsheet size={14} aria-hidden="true" />
                </button>
                {canManage && !report.sent_at ? (
                  <button type="button" className={iconButtonClass} title="Registrar envío a Contabilidad" onClick={() => setSending(report)}>
                    <MailCheck size={14} aria-hidden="true" />
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
          {reports.length === 0 ? <tr><td colSpan={5} className="py-2 text-[var(--unilabor-neutral)]">Sin relaciones generadas.</td></tr> : null}
        </tbody>
      </table>
      {sending ? (
        <ReasonModal
          title="Registrar envío a Contabilidad"
          confirmLabel="Registrar"
          reasonLabel="Enviada a (persona o correo)"
          minLength={3}
          onClose={() => setSending(null)}
          onConfirm={async (recipient) => {
            try {
              await markAccountingSent(sending.id, recipient);
              notifySuccess('Envío registrado.');
              load();
              return null;
            } catch (err) {
              return getApiErrorMessage(err, 'No se pudo registrar.');
            }
          }}
        />
      ) : null}
    </div>
  );
};
