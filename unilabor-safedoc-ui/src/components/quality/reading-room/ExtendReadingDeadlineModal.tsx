import { useState } from 'react';
import { CalendarClock, Loader2, Mail } from 'lucide-react';
import { toast } from 'react-toastify';
import {
  extendCollaboratorReadings,
  extendExpiredInDocuments,
  extendReadingDeadline,
  extendReadingDeadlinesBulk,
} from '../../../api/service.api-quality-reading';
import { getApiErrorMessage } from '../../../api/service.parsers';
import type { ExtendTarget } from '../../../pages/QualityReadingRoomPage.helpers';
import type { BulkExtendResult, BulkExtendScope } from '../../../types/models';
import { QualityModal } from '../ui/QualityModal';
import { QualityPrimaryButton } from '../ui/QualityPageHeader';
import { qGhostButton, qInput, qLabel, rise } from '../ui/qualityStyles';

interface ExtendReadingDeadlineModalProps {
  target: ExtendTarget;
  onClose: () => void;
  /** Se invoca tras ampliar, para refrescar el panel y el tablero. */
  onExtended: () => void;
}

const SCOPE_LABEL: Record<BulkExtendScope, string> = {
  selected: 'seleccionados',
  expired: 'vencidos',
  unsigned: 'sin firmar',
};

const COLLABORATOR_SCOPE_LABEL: Record<BulkExtendScope, string> = {
  selected: 'seleccionadas',
  expired: 'vencidas',
  unsigned: 'sin firmar',
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

const NOTE_MAX = 500;
const HOURS_MAX = 720;
const DEFAULT_HOURS = 48;
const PRESETS = [24, 48, 72];

const formatDeadline = (date: Date): string =>
  date.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

/**
 * "Ampliar plazo" de lecturas de la Sala de Lectura que aún no se firman, a un
 * lector o a un lote (vencidos, sin firmar o seleccionados): N horas a partir
 * de ahora. Es la MISMA lectura (no se reasigna), así que las
 * páginas leídas y el tiempo acumulado se conservan. Si estaba vencida vuelve a
 * su estado según su avance y el recordatorio por correo se vuelve a enviar
 * cuando falten 24 h o menos.
 */
export const ExtendReadingDeadlineModal = ({ target, onClose, onExtended }: ExtendReadingDeadlineModalProps) => {
  const [hours, setHours] = useState<string>(String(DEFAULT_HOURS));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  // Resultado de un lote con omisiones: se muestra el detalle en el modal.
  const [bulkResult, setBulkResult] = useState<BulkExtendResult | null>(null);
  const reader = target.kind === 'one' ? target.reader : null;

  const parsedHours = Number(hours);
  const hoursValid = Number.isInteger(parsedHours) && parsedHours >= 1 && parsedHours <= HOURS_MAX;
  const resultingDeadline = hoursValid ? new Date(Date.now() + parsedHours * 3_600_000) : null;
  const currentDeadline = reader?.deadline_at ? new Date(reader.deadline_at) : null;
  const expired = reader?.status === 'expired' || (currentDeadline !== null && currentDeadline < new Date());
  // Ampliar nunca acorta: con pocas horas el límite quedaría antes del actual.
  const shortens = Boolean(resultingDeadline && currentDeadline && resultingDeadline <= currentDeadline);
  const canConfirm = hoursValid && !shortens && !saving && !bulkResult;

  const confirmBulk = async (bulk: Exclude<ExtendTarget, { kind: 'one' }>) => {
    const trimmedNote = note.trim() || undefined;
    const result =
      bulk.kind === 'collaborator'
        ? await extendCollaboratorReadings(bulk.userId, bulk.scope, parsedHours, trimmedNote, bulk.readingIds)
        : bulk.kind === 'documents'
          ? await extendExpiredInDocuments(bulk.publicationIds, parsedHours, trimmedNote)
          : await extendReadingDeadlinesBulk(bulk.publicationId, bulk.scope, parsedHours, trimmedNote, bulk.readingIds);
    const who =
      bulk.kind === 'collaborator'
        ? `${plural(result.extended.length, 'lectura', 'lecturas')} de ${bulk.userName}`
        : bulk.kind === 'documents'
          ? plural(result.extended.length, 'lectura vencida', 'lecturas vencidas')
          : plural(result.extended.length, 'lector', 'lectores');
    const extendedText = `Plazo ampliado a ${who}: vence ${formatDeadline(new Date(result.new_deadline_at))}.`;
    if (result.skipped.length === 0) {
      toast.success(extendedText);
      onClose();
    } else {
      const skippedText = `${plural(result.skipped.length, 'omitido', 'omitidos')} (ver detalle).`;
      if (result.extended.length > 0) {
        toast.success(`${extendedText} ${skippedText}`);
      } else {
        toast.warning(`No se amplió ningún plazo: ${skippedText}`);
      }
      setBulkResult(result);
    }
    onExtended();
  };

  const handleConfirm = async () => {
    if (!canConfirm) {
      return;
    }
    setSaving(true);
    try {
      if (target.kind !== 'one') {
        await confirmBulk(target);
        return;
      }
      const one = target.reader;
      const result = await extendReadingDeadline(one.publication_id, one.id, parsedHours, note.trim() || undefined);
      toast.success(`Plazo ampliado para ${one.user_name}: vence ${formatDeadline(new Date(result.new_deadline_at))}.`);
      onExtended();
      onClose();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo ampliar el plazo.'));
    } finally {
      setSaving(false);
    }
  };

  const targetText =
    target.kind === 'one'
      ? target.reader.user_name
      : target.kind === 'collaborator'
        ? `${target.userName} · ${plural(target.count, 'lectura', 'lecturas')} ${COLLABORATOR_SCOPE_LABEL[target.scope]}`
        : target.kind === 'documents'
          ? `${plural(target.publicationIds.length, 'documento', 'documentos')} · ${plural(target.count, 'vencida', 'vencidas')}`
          : `${plural(target.count, 'lector', 'lectores')} · ${SCOPE_LABEL[target.scope]}`;

  return (
    <QualityModal
      icon={CalendarClock}
      eyebrow="Sala de lectura · Ampliar plazo"
      title={targetText}
      onClose={onClose}
      busy={saving}
      widthClass="max-w-md"
      footer={
        <>
          <button type="button" onClick={onClose} disabled={saving} className={qGhostButton}>
            {bulkResult ? 'Cerrar' : 'Cancelar'}
          </button>
          {bulkResult ? null : (
            <QualityPrimaryButton onClick={() => void handleConfirm()} disabled={!canConfirm}>
              {saving ? <Loader2 size={16} className="animate-spin" /> : <CalendarClock size={16} />}
              Ampliar {hoursValid ? `${parsedHours} h` : 'plazo'}
            </QualityPrimaryButton>
          )}
        </>
      }
    >
      {bulkResult ? (
        <BulkResultSummary result={bulkResult} />
      ) : (
        <div className="space-y-5">
          <div className="myv-rise rounded-2xl bg-teal-50/70 px-4 py-3 text-sm leading-relaxed text-slate-700 ring-1 ring-teal-600/10" style={rise(0, 60)}>
            {reader ? (
              <p>
                Lleva{' '}
                <span className="font-semibold text-slate-900">
                  {reader.pages_seen_count} de {reader.pages_total}
                </span>{' '}
                páginas
                {currentDeadline
                  ? ` y su plazo ${expired ? 'venció' : 'vence'} el ${formatDeadline(currentDeadline).replace(/\.$/, '')}`
                  : ''}
                . El nuevo plazo cuenta a partir de ahora; lo que ya leyó se conserva.
              </p>
            ) : (
              <p>
                Se ampliará el plazo de{' '}
                <span className="font-semibold text-slate-900">
                  {target.kind === 'collaborator' || target.kind === 'documents'
                    ? plural(target.count, 'lectura', 'lecturas')
                    : plural(target.kind === 'bulk' ? target.count : 1, 'lector', 'lectores')}
                </span>
                . El nuevo plazo cuenta a partir de ahora y lo ya leído se conserva. Las lecturas que no se puedan
                ampliar se omiten y verás el motivo.
              </p>
            )}
            <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
              <Mail size={13} className="shrink-0 text-teal-600" />
              {reader ? 'Recibirá' : target.kind === 'collaborator' ? 'Recibirá' : 'Cada uno recibirá'} el recordatorio por correo cuando le falten 24 h o menos.
            </p>
          </div>

          <div className="myv-rise" style={rise(1, 60)}>
            <label htmlFor="extend-hours" className={qLabel}>
              Horas a partir de ahora
            </label>
            <div className="flex items-center gap-3">
              <div className="w-28 shrink-0">
                <input
                  id="extend-hours"
                  type="number"
                  min={1}
                  max={HOURS_MAX}
                  step={1}
                  value={hours}
                  onChange={(event) => setHours(event.target.value)}
                  className={qInput}
                />
              </div>
              <div className="flex gap-1.5">
                {PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setHours(String(preset))}
                    className={`rounded-full px-3 py-1 text-xs font-medium ring-1 transition duration-200 hover:-translate-y-0.5 ${
                      parsedHours === preset
                        ? 'bg-teal-600 text-white shadow-sm shadow-teal-600/30 ring-teal-600'
                        : 'bg-white/80 text-slate-600 ring-slate-200 hover:bg-teal-50 hover:text-teal-700 hover:ring-teal-300'
                    }`}
                  >
                    {preset} h
                  </button>
                ))}
              </div>
            </div>
            <p className={`mt-1.5 h-4 text-[11px] ${shortens ? 'text-rose-700' : 'text-slate-500'}`}>
              {!hoursValid || !resultingDeadline
                ? `Indica un número entero entre 1 y ${HOURS_MAX} horas.`
                : shortens
                  ? 'Con esas horas el límite queda antes del actual: indica más horas.'
                  : `Nuevo límite: ${formatDeadline(resultingDeadline)}`}
            </p>
          </div>

          <div className="myv-rise" style={rise(2, 60)}>
            <label htmlFor="extend-note" className={qLabel}>
              Motivo (opcional)
            </label>
            <textarea
              id="extend-note"
              value={note}
              onChange={(event) => setNote(event.target.value.slice(0, NOTE_MAX))}
              rows={2}
              placeholder="Ej. Estuvo de incapacidad la semana del vencimiento."
              className={`${qInput} resize-none`}
            />
            <p className="mt-1 text-right text-[11px] text-slate-400">
              {note.length}/{NOTE_MAX} · queda registrado en la auditoría
            </p>
          </div>
        </div>
      )}
    </QualityModal>
  );
};

/** Detalle de un lote con omisiones: cuántos se ampliaron y por qué se omitió cada uno. */
const BulkResultSummary = ({ result }: { result: BulkExtendResult }) => (
  <div className="space-y-3">
    <div className="grid grid-cols-2 gap-2">
      <div className="myv-rise rounded-2xl bg-emerald-50 px-3 py-3 text-center text-emerald-800 ring-1 ring-emerald-600/15" style={rise(0)}>
        <span className="block text-2xl font-semibold leading-none tabular-nums">{result.extended.length}</span>
        <span className="mt-1.5 block text-[11px] font-semibold uppercase tracking-[0.08em]">Ampliados</span>
      </div>
      <div className="myv-rise rounded-2xl bg-amber-50 px-3 py-3 text-center text-amber-800 ring-1 ring-amber-600/15" style={rise(1)}>
        <span className="block text-2xl font-semibold leading-none tabular-nums">{result.skipped.length}</span>
        <span className="mt-1.5 block text-[11px] font-semibold uppercase tracking-[0.08em]">Omitidos</span>
      </div>
    </div>
    {result.extended.length > 0 ? (
      <p className="text-xs text-slate-500">Nuevo límite de los ampliados: {formatDeadline(new Date(result.new_deadline_at))}.</p>
    ) : null}
    <ul className="max-h-64 space-y-1.5 overflow-y-auto">
      {result.skipped.map((item, index) => (
        <li
          key={`${item.reading_id}-${index}`}
          className="myv-rise rounded-xl border border-slate-200/80 bg-white/80 px-3 py-2 text-xs transition-colors hover:bg-amber-50/40"
          style={rise(Math.min(index, 12), 120, 40)}
        >
          <span className="block font-semibold text-slate-800">
            {[item.publication_title, item.user_name].filter(Boolean).join(' · ') || `Lectura ${item.reading_id}`}
          </span>
          <span className="text-slate-500">{item.reason}</span>
        </li>
      ))}
    </ul>
  </div>
);
