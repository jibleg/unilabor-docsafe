import { Check, ExternalLink, FileUp, History, ListChecks, Paperclip, Plus, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  ACTION_TYPE_LABELS,
  ATTACHMENT_CATEGORY_LABELS,
  addFollowupAction,
  getFollowupAttachmentUrl,
  updateFollowupAction,
  uploadFollowupAttachment,
  voidFollowupAttachment,
  type ActionType,
  type AttachmentCategory,
  type FollowupDetail,
} from '../../../api/service.api-analytical';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { notifyError } from '../../../utils/notify';
import { isoToDisplay, todayIsoDate } from '../../../utils/dateInput';
import { DateField } from '../../DateField';
import { qLabel } from '../../quality/ui/qualityStyles';
import { aGhostButton, aIconButton, aInput } from '../ui/analyticalStyles';

interface SectionProps {
  detail: FollowupDetail;
  onDetail: (next: FollowupDetail) => void;
}

const Section = ({ icon: Icon, title, children, aside }: { icon: typeof History; title: string; children: ReactNode; aside?: ReactNode }) => (
  <section className="space-y-2.5">
    <div className="flex items-center justify-between gap-2">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
        <Icon size={15} className="text-lime-700" /> {title}
      </h3>
      {aside}
    </div>
    {children}
  </section>
);

/** Una operación con aviso de error; `true` si salió bien. */
const attempt = async (work: () => Promise<void>, message: string) => {
  try {
    await work();
    return true;
  } catch (error) {
    notifyError(getApiErrorMessage(error, message));
    return false;
  }
};

// Acciones ---------------------------------------------------------------------

const emptyAction = { action_type: 'CORRECTIVE' as ActionType, description: '', responsible: '', due_date: '' };

export const ActionsSection = ({ detail, onDetail }: SectionProps) => {
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState(emptyAction);
  const [cancelling, setCancelling] = useState<{ id: number; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const editable = detail.can_edit;

  const run = async (work: () => Promise<FollowupDetail>, message: string) => {
    setBusy(true);
    const ok = await attempt(async () => onDetail(await work()), message);
    setBusy(false);
    return ok;
  };

  const add = async () => {
    if (!form.description.trim() || !form.responsible.trim() || !form.due_date) {
      notifyError('Complete la acción: descripción, responsable y fecha compromiso.');
      return;
    }
    if (await run(() => addFollowupAction(detail.id, form), 'No se pudo registrar la acción.')) {
      setForm(emptyAction);
      setAdding(false);
    }
  };

  return (
    <Section
      icon={ListChecks}
      title="Acciones"
      aside={
        editable && !adding ? (
          <button type="button" className={aGhostButton} onClick={() => setAdding(true)}>
            <Plus size={14} /> Acción
          </button>
        ) : null
      }
    >
      {!detail.actions.length && !adding && <p className="text-xs text-slate-500">Sin acciones registradas.</p>}
      <ul className="space-y-2">
        {detail.actions.map((action) => {
          const cancelled = Boolean(action.cancelled_at);
          return (
            <li key={action.id} className={`rounded-xl border border-slate-100 bg-white px-3 py-2.5 text-sm ${cancelled ? 'opacity-60' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">{ACTION_TYPE_LABELS[action.action_type]}</p>
                  <p className={`text-slate-800 ${cancelled ? 'line-through' : ''}`}>{action.description}</p>
                  <p className="text-xs text-slate-500">
                    {action.responsible} · compromiso {isoToDisplay(action.due_date)}
                    {action.done_on && <span className="font-medium text-lime-700"> · realizada {isoToDisplay(action.done_on)}</span>}
                    {cancelled && <span> · cancelada: {action.cancel_reason}</span>}
                  </p>
                </div>
                {editable && !cancelled && (
                  <div className="flex shrink-0 items-center gap-1">
                    {!action.done_on && (
                      <button
                        type="button"
                        className={aIconButton}
                        title="Marcar realizada hoy"
                        aria-label="Marcar realizada hoy"
                        disabled={busy}
                        onClick={() => void run(() => updateFollowupAction(detail.id, action.id, { done_on: todayIsoDate() }), 'No se pudo actualizar la acción.')}
                      >
                        <Check size={16} />
                      </button>
                    )}
                    <button
                      type="button"
                      className={aIconButton}
                      title="Cancelar acción"
                      aria-label="Cancelar acción"
                      disabled={busy}
                      onClick={() => setCancelling({ id: action.id, reason: '' })}
                    >
                      <X size={16} />
                    </button>
                  </div>
                )}
              </div>
              {cancelling?.id === action.id && (
                <div className="mt-2 flex gap-2">
                  <input
                    className={aInput}
                    placeholder="Motivo de la cancelación"
                    aria-label="Motivo de la cancelación"
                    value={cancelling.reason}
                    onChange={(e) => setCancelling({ id: action.id, reason: e.target.value })}
                  />
                  <button
                    type="button"
                    className={aGhostButton}
                    disabled={busy || !cancelling.reason.trim()}
                    onClick={async () => {
                      const ok = await run(
                        () => updateFollowupAction(detail.id, action.id, { cancel_reason: cancelling.reason }),
                        'No se pudo cancelar la acción.',
                      );
                      if (ok) setCancelling(null);
                    }}
                  >
                    Cancelar acción
                  </button>
                  <button type="button" className={aIconButton} aria-label="No cancelar" onClick={() => setCancelling(null)}>
                    <X size={16} />
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {adding && (
        <div className="space-y-2.5 rounded-xl border border-lime-100 bg-lime-50/30 p-3">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="block">
              <span className={qLabel}>Tipo</span>
              <select
                className={aInput}
                value={form.action_type}
                onChange={(e) => setForm({ ...form, action_type: e.target.value as ActionType })}
              >
                {(Object.keys(ACTION_TYPE_LABELS) as ActionType[]).map((type) => (
                  <option key={type} value={type}>
                    {ACTION_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={qLabel}>Fecha compromiso</span>
              <DateField value={form.due_date} onChange={(due_date) => setForm({ ...form, due_date })} inputClassName={aInput} />
            </label>
          </div>
          <label className="block">
            <span className={qLabel}>Descripción</span>
            <textarea className={aInput} rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <label className="block">
            <span className={qLabel}>Responsable</span>
            <input className={aInput} value={form.responsible} onChange={(e) => setForm({ ...form, responsible: e.target.value })} />
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" className={aGhostButton} onClick={() => setAdding(false)} disabled={busy}>
              Cancelar
            </button>
            <button type="button" className={aGhostButton} onClick={() => void add()} disabled={busy}>
              <Plus size={14} /> Agregar
            </button>
          </div>
        </div>
      )}
    </Section>
  );
};

// Evidencia --------------------------------------------------------------------

const formatSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

export const AttachmentsSection = ({ detail, onDetail }: SectionProps) => {
  const [form, setForm] = useState<{ category: AttachmentCategory; title: string; file: File | null }>({
    category: detail.kind === 'NONCONFORMITY' ? 'ANA_REG_062' : 'OTHER',
    title: '',
    file: null,
  });
  const [voiding, setVoiding] = useState<{ id: number; reason: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [inputKey, setInputKey] = useState(0);
  const editable = detail.can_edit;

  const upload = async () => {
    if (!form.file || !form.title.trim()) {
      notifyError('Elija el archivo y escriba un título.');
      return;
    }
    setBusy(true);
    const ok = await attempt(
      async () => onDetail(await uploadFollowupAttachment(detail.id, form.file!, form.category, form.title)),
      'No se pudo cargar el adjunto.',
    );
    setBusy(false);
    if (ok) {
      setForm({ ...form, title: '', file: null });
      setInputKey((key) => key + 1);
    }
  };

  const view = (attachmentId: number) =>
    void attempt(async () => {
      const url = await getFollowupAttachmentUrl(detail.id, attachmentId);
      window.open(url, '_blank', 'noopener');
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }, 'No se pudo abrir el adjunto.');

  return (
    <Section icon={Paperclip} title="Evidencia">
      {!detail.attachments.length && <p className="text-xs text-slate-500">Sin adjuntos.</p>}
      <ul className="space-y-1.5">
        {detail.attachments.map((attachment) => (
          <li key={attachment.id} className={`rounded-xl border border-slate-100 bg-white px-3 py-2 text-sm ${attachment.voided_at ? 'opacity-60' : ''}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className={`truncate text-slate-800 ${attachment.voided_at ? 'line-through' : ''}`}>{attachment.title}</p>
                <p className="text-xs text-slate-500">
                  {ATTACHMENT_CATEGORY_LABELS[attachment.category]} · {formatSize(attachment.size_bytes)} · {attachment.uploaded_by_name ?? '—'}
                  {attachment.voided_at && ` · anulado: ${attachment.void_reason}`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button type="button" className={aIconButton} title="Ver" aria-label={`Ver ${attachment.title}`} onClick={() => view(attachment.id)}>
                  <ExternalLink size={15} />
                </button>
                {editable && !attachment.voided_at && (
                  <button
                    type="button"
                    className={aIconButton}
                    title="Anular adjunto"
                    aria-label={`Anular ${attachment.title}`}
                    onClick={() => setVoiding({ id: attachment.id, reason: '' })}
                  >
                    <X size={15} />
                  </button>
                )}
              </div>
            </div>
            {voiding?.id === attachment.id && (
              <div className="mt-2 flex gap-2">
                <input
                  className={aInput}
                  placeholder="Motivo para anularlo (el archivo se conserva)"
                  aria-label="Motivo para anular el adjunto"
                  value={voiding.reason}
                  onChange={(e) => setVoiding({ id: attachment.id, reason: e.target.value })}
                />
                <button
                  type="button"
                  className={aGhostButton}
                  disabled={busy || !voiding.reason.trim()}
                  onClick={async () => {
                    setBusy(true);
                    const ok = await attempt(
                      async () => onDetail(await voidFollowupAttachment(detail.id, attachment.id, voiding.reason)),
                      'No se pudo anular el adjunto.',
                    );
                    setBusy(false);
                    if (ok) setVoiding(null);
                  }}
                >
                  Anular
                </button>
                <button type="button" className={aIconButton} aria-label="No anular" onClick={() => setVoiding(null)}>
                  <X size={16} />
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {editable && (
        <div className="space-y-2 rounded-xl border border-dashed border-slate-200 p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <select
              className={aInput}
              aria-label="Tipo de evidencia"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as AttachmentCategory })}
            >
              {(Object.keys(ATTACHMENT_CATEGORY_LABELS) as AttachmentCategory[]).map((category) => (
                <option key={category} value={category}>
                  {ATTACHMENT_CATEGORY_LABELS[category]}
                </option>
              ))}
            </select>
            <input
              className={aInput}
              placeholder="Título"
              aria-label="Título del adjunto"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              key={inputKey}
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              aria-label="Archivo (PDF o imagen, máx. 10 MB)"
              className="min-w-0 flex-1 text-xs text-slate-600 file:mr-2 file:rounded-lg file:border-0 file:bg-lime-50 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-lime-800"
              onChange={(e) => setForm({ ...form, file: e.target.files?.[0] ?? null })}
            />
            <button type="button" className={aGhostButton} onClick={() => void upload()} disabled={busy}>
              <FileUp size={14} /> Subir
            </button>
          </div>
          <p className="text-[11px] text-slate-400">PDF o imagen, hasta 10 MB.</p>
        </div>
      )}
    </Section>
  );
};

// Bitácora ---------------------------------------------------------------------

const EVENT_LABEL: Record<string, string> = {
  CREATED: 'Alerta detectada',
  UPDATED: 'Actualizado',
  SUBMITTED: 'Enviado a revisión',
  RETURNED: 'Devuelto',
  CLOSED: 'Cerrado',
  VOIDED: 'Anulado',
  REOPENED: 'Reabierto',
  ACTION_ADDED: 'Acción agregada',
  ACTION_UPDATED: 'Acción actualizada',
  ATTACHMENT_ADDED: 'Adjunto',
  ATTACHMENT_VOIDED: 'Adjunto anulado',
};

const when = (iso: string) =>
  new Date(iso).toLocaleString('es-MX', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const HistorySection = ({ detail }: { detail: FollowupDetail }) => {
  const [open, setOpen] = useState(false);
  return (
    <Section
      icon={History}
      title="Bitácora"
      aside={
        <button type="button" className="text-xs font-medium text-lime-700 hover:underline" onClick={() => setOpen(!open)}>
          {open ? 'Ocultar' : `Ver (${detail.events.length})`}
        </button>
      }
    >
      {open && (
        <ol className="space-y-1.5 border-l border-slate-200 pl-3">
          {detail.events.map((event) => (
            <li key={event.id} className="text-xs text-slate-600">
              <span className="font-semibold text-slate-800">{EVENT_LABEL[event.event] ?? event.event}</span> · {when(event.created_at)} ·{' '}
              {event.user_name ?? 'Sistema'}
              {event.note && <p className="text-slate-500">{event.note}</p>}
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
};
