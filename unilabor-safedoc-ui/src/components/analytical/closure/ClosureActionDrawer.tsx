import { PenLine, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  CLOSURE_SLOT_LABELS,
  reopenClosure,
  signClosure,
  type AreaClosure,
  type ClosureSlot,
} from '../../../api/service.api-analytical';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { confirmAction } from '../../../utils/confirm';
import { notifyError, notifySuccess } from '../../../utils/notify';
import { SignaturePad } from '../../helpdesk/SignaturePad';
import { QualityDrawer } from '../../quality/ui/QualityDrawer';
import { ANALYTICAL, EYEBROW, aGhostButton, aInput, monthLabel } from '../ui/analyticalStyles';
import { AnalyticalPrimaryButton } from '../ui/analyticalUi';
import { AreaTag } from '../ui/AreaLabel';

export type ClosureAction = { mode: 'sign'; area: AreaClosure; slot: ClosureSlot } | { mode: 'reopen'; area: AreaClosure };

interface Props {
  action: ClosureAction | null;
  branchId: number;
  branchName: string;
  month: string;
  onClose: () => void;
  onDone: (areas: AreaClosure[]) => void;
}

const SLOT_HINT: Record<ClosureSlot, string> = {
  ELABORATED: 'Con su firma el mes queda bloqueado para captura en esta área.',
  REVIEWED: 'Confirma que revisó los resultados y el seguimiento del mes.',
  APPROVED: 'Con su firma se cierra el registro y se archiva el PDF firmado.',
};

/** Firma de una casilla del ANA-REG-053 o reapertura del registro del area. */
export const ClosureActionDrawer = ({ action, branchId, branchName, month, onClose, onDone }: Props) => {
  const [title, setTitle] = useState('');
  const [signature, setSignature] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [padKey, setPadKey] = useState(0);

  useEffect(() => {
    setTitle(action?.area.suggested_title ?? '');
    setSignature(null);
    setReason('');
    setPadKey((key) => key + 1);
  }, [action]);

  const run = async (work: () => Promise<AreaClosure[]>, ok: string, fail: string) => {
    setBusy(true);
    try {
      onDone(await work());
      notifySuccess(ok);
      onClose();
    } catch (error) {
      notifyError(getApiErrorMessage(error, fail));
    } finally {
      setBusy(false);
    }
  };

  const sign = async () => {
    if (action?.mode !== 'sign') return;
    if (title.trim().length < 2) return notifyError('Escriba su cargo.');
    if (!signature) return notifyError('Dibuje su firma.');
    const label = CLOSURE_SLOT_LABELS[action.slot];
    const confirmed = await confirmAction(
      `Firmar «${label}»`,
      `${action.area.area_name} · ${monthLabel(month)}. ${SLOT_HINT[action.slot]}`,
      'Firmar',
      'primary',
    );
    if (!confirmed) return;
    await run(
      () =>
        signClosure({
          branch_id: branchId,
          area_id: action.area.area_id,
          month,
          slot: action.slot,
          signer_title: title.trim(),
          signature,
        }),
      action.slot === 'APPROVED' ? 'Registro cerrado y PDF archivado.' : 'Firma registrada.',
      'No se pudo registrar la firma.',
    );
  };

  const reopen = async () => {
    if (action?.mode !== 'reopen' || !action.area.live) return;
    if (reason.trim().length < 5) return notifyError('Explique por qué se reabre.');
    const confirmed = await confirmAction(
      'Reabrir registro',
      'Las firmas de esta versión quedan anuladas (se conservan como evidencia) y la captura del área se desbloquea.',
      'Reabrir',
    );
    if (!confirmed) return;
    const id = action.area.live.id;
    await run(() => reopenClosure(id, reason.trim()), 'Registro reabierto.', 'No se pudo reabrir.');
  };

  const isSign = action?.mode === 'sign';
  return (
    <QualityDrawer
      open={action !== null}
      onClose={onClose}
      busy={busy}
      accent={ANALYTICAL}
      eyebrow={EYEBROW}
      icon={isSign ? PenLine : RotateCcw}
      title={action ? (isSign ? `Firmar «${CLOSURE_SLOT_LABELS[action.slot]}»` : 'Reabrir registro') : ''}
      subtitle={
        action && (
          <>
            <AreaTag area={action.area.area_name} /> {branchName} · {monthLabel(month)}
          </>
        )
      }
      footer={
        action && (
          <>
            <button type="button" className={aGhostButton} onClick={onClose} disabled={busy}>
              Cancelar
            </button>
            <AnalyticalPrimaryButton onClick={() => void (isSign ? sign() : reopen())} disabled={busy}>
              {isSign ? <PenLine size={15} /> : <RotateCcw size={15} />} {isSign ? 'Firmar' : 'Reabrir'}
            </AnalyticalPrimaryButton>
          </>
        )
      }
    >
      {action?.mode === 'sign' && (
        <div className="space-y-5">
          <p className="rounded-xl bg-lime-50/70 px-3.5 py-2.5 text-sm text-lime-900">{SLOT_HINT[action.slot]}</p>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-[0.06em] text-slate-500">Cargo</span>
            <input className={aInput} value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <SignaturePad key={padKey} label="Firma" hint="Trace su firma con el dedo, lápiz o mouse." onChange={setSignature} />
        </div>
      )}
      {action?.mode === 'reopen' && (
        <div className="space-y-4">
          <p className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
            La versión {action.area.live?.version} pasa al historial con su PDF; la siguiente firma de elaboración abre la versión{' '}
            {(action.area.live?.version ?? 0) + 1}.
          </p>
          <label className="block space-y-1.5">
            <span className="text-xs font-semibold uppercase tracking-[0.06em] text-slate-500">Motivo</span>
            <textarea className={`${aInput} min-h-28`} value={reason} maxLength={2000} onChange={(e) => setReason(e.target.value)} />
          </label>
        </div>
      )}
    </QualityDrawer>
  );
};
