import { AlertTriangle, ClipboardList, Send, ShieldAlert, Undo2, CheckCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  PATIENT_IMPACT_LABELS,
  closeFollowup,
  getFollowup,
  returnFollowup,
  submitFollowup,
  updateFollowup,
  type FollowupDetail,
  type FollowupPayload,
  type PatientImpact,
} from '../../../api/service.api-analytical';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { confirmAction } from '../../../utils/confirm';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { QualityDrawer } from '../../quality/ui/QualityDrawer';
import { QualitySegmented } from '../../quality/ui/QualitySegmented';
import { qLabel } from '../../quality/ui/qualityStyles';
import { AnalyticalPrimaryButton, AnalyticalToggle } from '../ui/analyticalUi';
import { ANALYTICAL, EYEBROW, aGhostButton, aInput, alertLabel, monthLabel } from '../ui/analyticalStyles';
import { FollowupKindPill, FollowupStatusPill } from './FollowupParts';
import { ActionsSection, AttachmentsSection, HistorySection } from './FollowupSections';
import { AreaTag } from '../ui/AreaLabel';

interface Props {
  followupId: number | null;
  onClose: () => void;
  /** Tras guardar, enviar, devolver o cerrar (para refrescar listas). */
  onChanged?: () => void;
}

type FormState = Required<{ [K in keyof FollowupPayload]: string }>;

const toForm = (detail: FollowupDetail): FormState => ({
  analyst_comment: detail.analyst_comment ?? '',
  patient_impact: detail.patient_impact ?? '',
  impact_assessment: detail.impact_assessment ?? '',
  cause: detail.cause ?? '',
  reg062_folio: detail.reg062_folio ?? '',
  reg006_folio: detail.reg006_folio ?? '',
});

const toPayload = (form: FormState): FollowupPayload => ({
  analyst_comment: form.analyst_comment.trim() || null,
  patient_impact: (form.patient_impact || null) as PatientImpact | null,
  impact_assessment: form.impact_assessment.trim() || null,
  cause: form.cause.trim() || null,
  reg062_folio: form.reg062_folio.trim() || null,
  reg006_folio: form.reg006_folio.trim() || null,
});

const sameForm = (a: FormState, b: FormState) => (Object.keys(a) as (keyof FormState)[]).every((key) => a[key].trim() === b[key].trim());

/** Texto de solo lectura (lo que ya se llenó). */
const ReadOnly = ({ label, value }: { label: string; value: string | null }) => (
  <div>
    <p className={qLabel}>{label}</p>
    <p className="whitespace-pre-line text-sm text-slate-700">{value || '—'}</p>
  </div>
);

/** Ficha de incumplimiento o revisión: la llena el químico y la cierra el revisor. */
export const FollowupDrawer = ({ followupId, onClose, onChanged }: Props) => {
  const [detail, setDetail] = useState<FollowupDetail | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [effective, setEffective] = useState<'yes' | ''>('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!followupId) return;
    let alive = true;
    setDetail(null);
    getFollowup(followupId)
      .then((loaded) => {
        if (!alive) return;
        setDetail(loaded);
        setForm(toForm(loaded));
        setReviewNote('');
        setEffective('');
      })
      .catch((error) => notifyError(getApiErrorMessage(error, 'No se pudo abrir el seguimiento.')));
    return () => {
      alive = false;
    };
  }, [followupId]);

  /** Al cambiar acciones o adjuntos se refresca la ficha sin perder lo escrito. */
  const applyDetail = (next: FollowupDetail) => {
    setDetail(next);
    onChanged?.();
  };

  const run = async (work: () => Promise<FollowupDetail>, success: string, message: string) => {
    setBusy(true);
    try {
      const next = await work();
      setDetail(next);
      setForm(toForm(next));
      notifySuccess(success);
      onChanged?.();
      return true;
    } catch (error) {
      notifyError(getApiErrorMessage(error, message));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const dirty = Boolean(detail && form && !sameForm(form, toForm(detail)));
  const save = () => run(() => updateFollowup(detail!.id, toPayload(form!)), 'Seguimiento guardado.', 'No se pudo guardar.');

  const submit = async () => {
    if (!(await confirmAction('Enviar a revisión', 'Ya no podrá modificarlo salvo que el revisor lo devuelva.', 'Enviar', 'primary'))) return;
    await run(
      async () => {
        if (dirty) await updateFollowup(detail!.id, toPayload(form!));
        return submitFollowup(detail!.id);
      },
      'Enviado a revisión.',
      'No se pudo enviar a revisión.',
    );
  };

  const giveBack = async () => {
    if (!reviewNote.trim()) {
      notifyError('Escriba qué falta o qué debe corregirse.');
      return;
    }
    await run(() => returnFollowup(detail!.id, reviewNote), 'Devuelto al químico.', 'No se pudo devolver.');
  };

  const close = async () => {
    if (!reviewNote.trim()) {
      notifyError('Anote la verificación del cierre.');
      return;
    }
    if (detail!.kind === 'NONCONFORMITY' && effective !== 'yes') {
      notifyError('Confirme que las acciones fueron eficaces; si no, devuelva la ficha.');
      return;
    }
    if (!(await confirmAction('Cerrar seguimiento', 'El cierre queda firmado con su nombre y ya no se modifica.', 'Cerrar', 'primary'))) return;
    await run(
      () => closeFollowup(detail!.id, reviewNote, detail!.kind === 'NONCONFORMITY' ? true : null),
      'Seguimiento cerrado.',
      'No se pudo cerrar.',
    );
  };

  const editable = Boolean(detail?.can_edit);
  const set = (key: keyof FormState) => (value: string) => setForm((current) => (current ? { ...current, [key]: value } : current));

  const footer = detail && (editable || detail.can_review) && (
    <>
      {editable && (
        <>
          <button type="button" className={aGhostButton} onClick={() => void save()} disabled={busy || !dirty}>
            Guardar
          </button>
          <AnalyticalPrimaryButton onClick={() => void submit()} disabled={busy}>
            <Send size={15} /> Enviar a revisión
          </AnalyticalPrimaryButton>
        </>
      )}
      {detail.can_review && (
        <>
          <button type="button" className={aGhostButton} onClick={() => void giveBack()} disabled={busy}>
            <Undo2 size={15} /> Devolver
          </button>
          <AnalyticalPrimaryButton onClick={() => void close()} disabled={busy}>
            <CheckCheck size={15} /> Cerrar
          </AnalyticalPrimaryButton>
        </>
      )}
    </>
  );

  return (
    <QualityDrawer
      open={followupId !== null}
      onClose={onClose}
      busy={busy}
      accent={ANALYTICAL}
      eyebrow={EYEBROW}
      icon={detail?.kind === 'NONCONFORMITY' ? ShieldAlert : ClipboardList}
      title={detail ? `${detail.analyte_name} · ${monthLabel(detail.period_month)}` : 'Seguimiento'}
      subtitle={
        detail && (
          <>
            <AreaTag area={detail.area_name} /> {detail.branch_name} · {alertLabel(detail.alert_code, detail.level)}
          </>
        )
      }
      widthClass="max-w-2xl"
      footer={footer || undefined}
    >
      {!detail || !form ? (
        <p className="py-10 text-center text-sm text-slate-500">Cargando…</p>
      ) : (
        <div className="space-y-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <FollowupKindPill kind={detail.kind} />
              <FollowupStatusPill status={detail.status} />
              {detail.analysts.length > 0 && <span className="text-xs text-slate-500">Químico: {detail.analysts.join(', ')}</span>}
            </div>
            <p className="flex items-start gap-1.5 rounded-xl border border-amber-100 bg-amber-50/60 px-3 py-2 text-sm text-amber-900">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" /> {detail.alert_message}
            </p>
            {detail.status === 'VOIDED' && <p className="text-xs text-slate-500">Anulado: {detail.void_reason}</p>}
            {detail.review_note && detail.status === 'OPEN' && (
              <p className="rounded-xl border border-sky-100 bg-sky-50/60 px-3 py-2 text-sm text-sky-900">
                <span className="font-semibold">Devuelto por el revisor:</span> {detail.review_note}
              </p>
            )}
          </div>

          {detail.kind === 'REVIEW' ? (
            editable ? (
              <label className="block">
                <span className={qLabel}>Comentario de la revisión</span>
                <textarea
                  className={aInput}
                  rows={4}
                  placeholder="Qué se revisó y qué se decidió (p. ej., se configuró la regla nueva en Unity desde…)."
                  value={form.analyst_comment}
                  onChange={(e) => set('analyst_comment')(e.target.value)}
                />
              </label>
            ) : (
              <ReadOnly label="Comentario de la revisión" value={detail.analyst_comment} />
            )
          ) : editable ? (
            <div className="space-y-4">
              <div>
                <span className={qLabel}>Impacto en los resultados de pacientes</span>
                <QualitySegmented
                  accent={ANALYTICAL}
                  ariaLabel="Impacto en los resultados de pacientes"
                  value={form.patient_impact as PatientImpact}
                  onChange={(value) => set('patient_impact')(value)}
                  options={(Object.keys(PATIENT_IMPACT_LABELS) as PatientImpact[]).map((value) => ({
                    value,
                    label: PATIENT_IMPACT_LABELS[value].replace('Impacto clínicamente significativo', 'Significativo'),
                    title: PATIENT_IMPACT_LABELS[value],
                  }))}
                />
              </div>
              <label className="block">
                <span className={qLabel}>Cómo se evaluó el impacto</span>
                <textarea className={aInput} rows={3} value={form.impact_assessment} onChange={(e) => set('impact_assessment')(e.target.value)} />
              </label>
              <label className="block">
                <span className={qLabel}>Causa</span>
                <textarea className={aInput} rows={3} value={form.cause} onChange={(e) => set('cause')(e.target.value)} />
              </label>
              {form.patient_impact === 'SIGNIFICANT' && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className={qLabel}>Folio ANA-REG-062</span>
                    <input className={aInput} value={form.reg062_folio} onChange={(e) => set('reg062_folio')(e.target.value)} />
                  </label>
                  <label className="block">
                    <span className={qLabel}>Folio SGC-REG-006</span>
                    <input className={aInput} value={form.reg006_folio} onChange={(e) => set('reg006_folio')(e.target.value)} />
                  </label>
                  <p className="text-xs text-slate-500 sm:col-span-2">
                    Con impacto significativo adjunte también el ANA-REG-062 en «Evidencia».
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <ReadOnly label="Impacto en pacientes" value={detail.patient_impact ? PATIENT_IMPACT_LABELS[detail.patient_impact] : null} />
              <ReadOnly label="Cómo se evaluó el impacto" value={detail.impact_assessment} />
              <ReadOnly label="Causa" value={detail.cause} />
              {(detail.reg062_folio || detail.reg006_folio) && (
                <ReadOnly label="Folios" value={`ANA-REG-062: ${detail.reg062_folio ?? '—'} · SGC-REG-006: ${detail.reg006_folio ?? '—'}`} />
              )}
            </div>
          )}

          {detail.kind === 'NONCONFORMITY' && <ActionsSection detail={detail} onDetail={applyDetail} />}
          <AttachmentsSection detail={detail} onDetail={applyDetail} />

          {detail.submitted_at && (
            <p className="text-xs text-slate-500">
              Enviado por {detail.submitted_by_name ?? '—'} el {new Date(detail.submitted_at).toLocaleDateString('es-MX')}
            </p>
          )}
          {detail.status === 'CLOSED' && (
            <div className="rounded-xl border border-lime-100 bg-lime-50/50 px-3 py-2 text-sm text-slate-700">
              <p className="font-semibold text-lime-800">
                Cerrado por {detail.reviewed_by_name ?? '—'}
                {detail.reviewed_at ? ` el ${new Date(detail.reviewed_at).toLocaleDateString('es-MX')}` : ''}
                {detail.effective ? ' · acciones eficaces' : ''}
              </p>
              <p className="whitespace-pre-line">{detail.review_note}</p>
            </div>
          )}

          {detail.can_review && (
            <div className="space-y-2.5 rounded-xl border border-sky-100 bg-sky-50/40 p-3">
              <label className="block">
                <span className={qLabel}>Revisión</span>
                <textarea
                  className={aInput}
                  rows={3}
                  placeholder="Verificación para cerrar, o lo que falta para devolver."
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                />
              </label>
              {detail.kind === 'NONCONFORMITY' && (
                <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-700">
                  <AnalyticalToggle
                    label="Verifiqué que las acciones fueron eficaces"
                    checked={effective === 'yes'}
                    onChange={(next) => setEffective(next ? 'yes' : '')}
                  />
                  Verifiqué que las acciones fueron eficaces
                </label>
              )}
            </div>
          )}

          <HistorySection detail={detail} />
        </div>
      )}
    </QualityDrawer>
  );
};
