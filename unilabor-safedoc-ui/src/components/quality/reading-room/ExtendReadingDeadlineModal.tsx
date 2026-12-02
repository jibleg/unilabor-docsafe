import { useState } from 'react';
import { CalendarClock, Loader2, X } from 'lucide-react';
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

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[rgba(11,34,53,0.28)] p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[rgba(0,65,106,0.1)] bg-white/96 shadow-2xl shadow-[rgba(0,65,106,0.18)]">
        <div className="flex items-center justify-between border-b border-[rgba(0,65,106,0.08)] px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--color-brand-500)]">Ampliar plazo</p>
            <h2 className="mt-1 truncate text-lg font-bold text-[var(--color-brand-700)]">
              {target.kind === 'one'
                ? target.reader.user_name
                : target.kind === 'collaborator'
                  ? `${target.userName} · ${plural(target.count, 'lectura', 'lecturas')} ${COLLABORATOR_SCOPE_LABEL[target.scope]}`
                  : target.kind === 'documents'
                    ? `${plural(target.publicationIds.length, 'documento', 'documentos')} · ${plural(target.count, 'vencida', 'vencidas')}`
                    : `${plural(target.count, 'lector', 'lectores')} · ${SCOPE_LABEL[target.scope]}`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[rgba(0,65,106,0.1)] text-[var(--color-brand-700)] transition hover:bg-[rgba(191,212,230,0.28)]"
          >
            <X size={16} />
          </button>
        </div>

        {bulkResult ? (
          <BulkResultSummary result={bulkResult} />
        ) : (
          <div className="space-y-4 overflow-y-auto px-5 py-4">
            <div className="rounded-xl bg-[rgba(191,212,230,0.22)] px-4 py-3 text-sm text-[var(--unilabor-ink)]">
              {reader ? (
                <p>
                  Lleva{' '}
                  <span className="font-semibold">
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
                  <span className="font-semibold">
                    {target.kind === 'collaborator' || target.kind === 'documents'
                      ? plural(target.count, 'lectura', 'lecturas')
                      : plural(target.kind === 'bulk' ? target.count : 1, 'lector', 'lectores')}
                  </span>
                  . El nuevo plazo cuenta a partir de ahora y lo ya leído se conserva. Las lecturas que no se puedan
                  ampliar se omiten y verás el motivo.
                </p>
              )}
              <p className="mt-2 text-xs text-[var(--unilabor-neutral)]">
                {reader ? 'Recibirá' : target.kind === 'collaborator' ? 'Recibirá' : 'Cada uno recibirá'} el recordatorio por correo cuando le falten 24 h o menos.
              </p>
            </div>

            <div>
              <label htmlFor="extend-hours" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--color-brand-700)]">
                Horas a partir de ahora
              </label>
              <div className="flex items-center gap-3">
                <input
                  id="extend-hours"
                  type="number"
                  min={1}
                  max={HOURS_MAX}
                  step={1}
                  value={hours}
                  onChange={(event) => setHours(event.target.value)}
                  className="w-28 rounded-xl border border-[rgba(0,65,106,0.14)] bg-white px-3 py-2 text-sm text-[var(--unilabor-ink)] outline-none transition focus:border-[var(--color-brand-500)]"
                />
                <div className="flex gap-1.5">
                  {PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setHours(String(preset))}
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ring-1 transition ${
                        parsedHours === preset
                          ? 'bg-[var(--color-brand-700)] text-white ring-[var(--color-brand-700)]'
                          : 'bg-white text-[var(--color-brand-700)] ring-[rgba(0,65,106,0.14)] hover:bg-[rgba(191,212,230,0.2)]'
                      }`}
                    >
                      {preset} h
                    </button>
                  ))}
                </div>
              </div>
              <p className={`mt-1 h-4 text-[11px] ${shortens ? 'text-rose-700' : 'text-[var(--unilabor-neutral)]'}`}>
                {!hoursValid || !resultingDeadline
                  ? `Indica un número entero entre 1 y ${HOURS_MAX} horas.`
                  : shortens
                    ? 'Con esas horas el límite queda antes del actual: indica más horas.'
                    : `Nuevo límite: ${formatDeadline(resultingDeadline)}`}
              </p>
            </div>

            <div>
              <label htmlFor="extend-note" className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--color-brand-700)]">
                Motivo (opcional)
              </label>
              <textarea
                id="extend-note"
                value={note}
                onChange={(event) => setNote(event.target.value.slice(0, NOTE_MAX))}
                rows={2}
                placeholder="Ej. Estuvo de incapacidad la semana del vencimiento."
                className="w-full resize-none rounded-xl border border-[rgba(0,65,106,0.14)] bg-white px-3 py-2 text-sm text-[var(--unilabor-ink)] outline-none transition focus:border-[var(--color-brand-500)]"
              />
              <p className="mt-1 text-right text-[11px] text-[var(--unilabor-neutral)]">
                {note.length}/{NOTE_MAX} · queda registrado en la auditoría
              </p>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-[rgba(0,65,106,0.08)] px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-xl border border-[rgba(0,65,106,0.14)] px-4 py-2 text-sm font-semibold text-[var(--color-brand-700)] transition hover:bg-[rgba(191,212,230,0.2)] disabled:opacity-50"
          >
            {bulkResult ? 'Cerrar' : 'Cancelar'}
          </button>
          {bulkResult ? null : (
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={!canConfirm}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--color-brand-700)] px-4 py-2 text-sm font-bold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <CalendarClock size={14} />}
              Ampliar {hoursValid ? `${parsedHours} h` : 'plazo'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

/** Detalle de un lote con omisiones: cuántos se ampliaron y por qué se omitió cada uno. */
const BulkResultSummary = ({ result }: { result: BulkExtendResult }) => (
  <div className="space-y-3 overflow-y-auto px-5 py-4">
    <div className="grid grid-cols-2 gap-2">
      <div className="rounded-xl bg-emerald-50 px-3 py-2 text-center text-emerald-800">
        <span className="block text-lg font-bold leading-none">{result.extended.length}</span>
        <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wide">Ampliados</span>
      </div>
      <div className="rounded-xl bg-amber-50 px-3 py-2 text-center text-amber-800">
        <span className="block text-lg font-bold leading-none">{result.skipped.length}</span>
        <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wide">Omitidos</span>
      </div>
    </div>
    {result.extended.length > 0 ? (
      <p className="text-xs text-[var(--unilabor-neutral)]">
        Nuevo límite de los ampliados: {formatDeadline(new Date(result.new_deadline_at))}.
      </p>
    ) : null}
    <ul className="max-h-64 space-y-1.5 overflow-y-auto">
      {result.skipped.map((item, index) => (
        <li key={`${item.reading_id}-${index}`} className="rounded-lg border border-[rgba(0,65,106,0.08)] px-3 py-2 text-xs">
          <span className="block font-semibold text-[var(--color-brand-700)]">
            {[item.publication_title, item.user_name].filter(Boolean).join(' · ') || `Lectura ${item.reading_id}`}
          </span>
          <span className="text-[var(--unilabor-neutral)]">{item.reason}</span>
        </li>
      ))}
    </ul>
  </div>
);
