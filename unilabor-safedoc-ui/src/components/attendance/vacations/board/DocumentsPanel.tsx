import { useCallback, useEffect, useState } from 'react';
import { Ban, FileText, Loader2, Send } from 'lucide-react';
import { cancelDocument, createDocument, listDocuments, VACATION_PATHS } from '../../../../api/service.api-vacations';
import { openAttendanceFile } from '../../../../api/service.api-attendance-common';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import type { Semester, VacationDocument } from '../../../../types/vacations';
import { notifyError, notifySuccess } from '../../../../utils/notify';
import { EmployeePicker, type PickedEmployee } from '../../employees/EmployeePicker';
import { cardClass, iconButtonClass, labelClass, primaryButtonClass, secondaryButtonClass } from '../../employees/ui';
import { ReasonModal } from '../ReasonModal';
import { fmtDate } from '../vacationFormat';

const STATUS = { in_signature: 'En firma del Director', signed: 'Firmado', cancelled: 'Cancelado' } as const;

/** REH-REG-014 del semestre y sus adendas: generar, enviar a firma del Director General, ver y cancelar. */
export const DocumentsPanel = ({ semester, canManage, onChanged }: { semester: Semester; canManage: boolean; onChanged: () => void }) => {
  const [docs, setDocs] = useState<VacationDocument[]>([]);
  const [director, setDirector] = useState<PickedEmployee | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState<VacationDocument | null>(null);

  const load = useCallback(() => {
    void listDocuments(semester.id)
      .then((list) => {
        setDocs(list);
        const last = [...list].reverse().find((doc) => doc.status !== 'cancelled');
        if (last) setDirector((current) => current ?? { id: last.director.id, full_name: last.director.full_name, employee_code: '' });
      })
      .catch((err) => notifyError(getApiErrorMessage(err, 'No se pudieron cargar los documentos.')));
  }, [semester.id]);
  useEffect(load, [load]);

  const calendarSigned = docs.some((doc) => doc.doc_type === 'calendar' && doc.status === 'signed');
  const inSignature = docs.some((doc) => doc.status === 'in_signature');

  const generate = async (docType: 'calendar' | 'addendum') => {
    if (!director) return notifyError('Elige al Director General que firma.');
    setBusy(true);
    try {
      const doc = await createDocument(semester.id, docType, director.id);
      notifySuccess(`${doc.folio} enviado al Buzón de firmas de ${doc.director.full_name}.`);
      load();
      onChanged();
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo generar el documento.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={cardClass}>
      <h2 className="text-sm font-bold text-[var(--color-brand-700)]">Calendarización REH-REG-014 y adendas</h2>
      <p className="mb-3 text-[11px] text-[var(--unilabor-neutral)]">
        Al cerrar la ventana y resolver las solicitudes, la calendarización va a firma del Director General. Después, los cambios se reúnen en adendas que firma en la revisión quincenal.
      </p>
      {canManage ? (
        <div className="mb-3 flex flex-wrap items-end gap-2">
          <div className="w-72">
            <span className={labelClass}>Director General que firma</span>
            <EmployeePicker value={director} onChange={(employee) => setDirector(employee)} onlyEnabled={false} placeholder="Buscar al Director…" />
          </div>
          {!calendarSigned ? (
            <button type="button" className={primaryButtonClass} disabled={busy || inSignature || semester.window_status !== 'closed'} onClick={() => void generate('calendar')} title={semester.window_status !== 'closed' ? 'Cierra primero la ventana de solicitud' : 'Generar y enviar a firma'}>
              {busy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Send size={15} aria-hidden="true" />} Enviar calendarización a firma
            </button>
          ) : (
            <button type="button" className={secondaryButtonClass} disabled={busy || inSignature} onClick={() => void generate('addendum')} title="Reúne los cambios autorizados desde el último documento">
              {busy ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Send size={15} aria-hidden="true" />} Enviar adenda a firma
            </button>
          )}
        </div>
      ) : null}
      <table className="w-full text-xs">
        <thead className="text-left text-[10px] uppercase text-[var(--unilabor-neutral)]">
          <tr><th className="py-1">Folio</th><th>Documento</th><th>Estado</th><th>Director</th><th>Enviado</th><th>Firmado</th><th /></tr>
        </thead>
        <tbody>
          {docs.map((doc) => (
            <tr key={doc.id} className="border-t border-[rgba(0,65,106,0.05)]">
              <td className="py-1 font-mono">{doc.folio}</td>
              <td>{doc.doc_type === 'calendar' ? `Calendarización (${doc.vacations} personas)` : `Adenda ${doc.sequence} (${doc.changes} cambios)`}</td>
              <td>{STATUS[doc.status]}{doc.cancel_reason ? ` · ${doc.cancel_reason}` : ''}</td>
              <td>{doc.director.full_name}</td>
              <td>{fmtDate(doc.requested_at)}</td>
              <td>{doc.signed_at ? `${fmtDate(doc.signed_at)}${doc.signed_on_behalf ? ' (por imagen)' : ''}` : '—'}</td>
              <td className="flex justify-end gap-1 py-1">
                <button type="button" className={iconButtonClass} title="Ver PDF" onClick={() => void openAttendanceFile(VACATION_PATHS.documentPdf(doc.id)).catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo abrir el PDF.')))}>
                  <FileText size={14} aria-hidden="true" />
                </button>
                {canManage && doc.status === 'in_signature' ? (
                  <button type="button" className={iconButtonClass} title="Cancelar el envío a firma" onClick={() => setCancelling(doc)}>
                    <Ban size={14} aria-hidden="true" />
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
          {docs.length === 0 ? <tr><td colSpan={7} className="py-2 text-[var(--unilabor-neutral)]">Sin documentos todavía.</td></tr> : null}
        </tbody>
      </table>
      {cancelling ? (
        <ReasonModal
          title={`Cancelar ${cancelling.folio}`}
          description="El documento queda cancelado (no se borra) y sale del Buzón del Director."
          confirmLabel="Cancelar envío"
          onClose={() => setCancelling(null)}
          onConfirm={async (reason) => {
            try {
              await cancelDocument(cancelling.id, reason);
              notifySuccess('Envío cancelado.');
              load();
              return null;
            } catch (err) {
              return getApiErrorMessage(err, 'No se pudo cancelar.');
            }
          }}
        />
      ) : null}
    </div>
  );
};
