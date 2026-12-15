import { CheckCircle2, Circle, Eye, FileCheck2, History, Lock, PenLine, RotateCcw, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import {
  CLOSURE_SLOTS,
  CLOSURE_SLOT_LABELS,
  type AreaClosure,
  type ClosureSignature,
  type ClosureVersion,
} from '../../../api/service.api-analytical';
import { qCard } from '../../quality/ui/qualityStyles';
import { aGhostButton } from '../ui/analyticalStyles';
import { AnalyticalPrimaryButton } from '../ui/analyticalUi';
import { AreaIcon } from '../ui/AreaLabel';
import { areaStyle } from '../ui/areaStyles';

interface Props {
  area: AreaClosure;
  /** Detalle: los resultados del área en el mes. */
  onOpen: () => void;
  onSign: () => void;
  onReopen: () => void;
  onPreview: () => void;
  onPdf: (closureId: number) => void;
}

const dateTime = (value: string) =>
  new Date(value).toLocaleString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

const STATUS: Record<'NONE' | 'SIGNING' | 'CLOSED', { label: string; className: string }> = {
  NONE: { label: 'Sin firmas', className: 'bg-slate-100 text-slate-600' },
  SIGNING: { label: 'En firma', className: 'bg-amber-50 text-amber-800' },
  CLOSED: { label: 'Cerrado', className: 'bg-lime-100 text-lime-800' },
};

const SlotStep = ({ label, signature, current }: { label: string; signature?: ClosureSignature; current: boolean }) => (
  <li className={`flex-1 rounded-xl border px-3 py-2.5 ${signature ? 'border-lime-200 bg-lime-50/60' : current ? 'border-amber-200 bg-amber-50/50' : 'border-slate-100 bg-white'}`}>
    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">
      {signature ? <CheckCircle2 size={13} className="text-lime-600" /> : <Circle size={13} className={current ? 'text-amber-500' : 'text-slate-300'} />}
      {label}
    </p>
    {signature ? (
      <>
        <p className="mt-1 truncate text-sm font-medium text-slate-800" title={signature.signer_name}>{signature.signer_name}</p>
        <p className="truncate text-xs text-slate-500" title={signature.signer_title}>{signature.signer_title}</p>
        <p className="text-[11px] text-slate-400">{dateTime(signature.signed_at)}</p>
      </>
    ) : (
      <p className="mt-1 text-xs text-slate-400">{current ? 'Siguiente' : 'Pendiente'}</p>
    )}
  </li>
);

const HistoryRow = ({ version, onPdf }: { version: ClosureVersion; onPdf: (id: number) => void }) => (
  <li className="rounded-xl border border-slate-100 bg-slate-50/50 px-3 py-2 text-xs text-slate-600">
    <div className="flex items-center justify-between gap-2">
      <span className="font-semibold text-slate-700">Versión {version.version}</span>
      {version.has_pdf && (
        <button type="button" className="font-medium text-lime-700 hover:underline" onClick={() => onPdf(version.id)}>
          PDF
        </button>
      )}
    </div>
    <p>
      Reabierto {version.reopened_at ? dateTime(version.reopened_at) : ''} por {version.reopened_by_name ?? '—'}: {version.reopen_reason}
    </p>
    <p className="text-slate-400">
      Firmas anuladas: {version.signatures.map((s) => `${CLOSURE_SLOT_LABELS[s.slot]} ${s.signer_name}`).join(' · ') || 'ninguna'}
    </p>
  </li>
);

/** Estado del ANA-REG-053 de un area en el mes: avance, firmas y acciones. */
export const ClosureAreaCard = ({ area, onOpen, onSign, onReopen, onPreview, onPdf }: Props) => {
  const [showHistory, setShowHistory] = useState(false);
  const live = area.live;
  const status = STATUS[live?.status === 'CLOSED' ? 'CLOSED' : live ? 'SIGNING' : 'NONE'];
  const bySlot = new Map(live?.signatures.map((s) => [s.slot, s]) ?? []);
  const pendingFollowups = area.followups.open + area.followups.submitted;

  return (
    <section className={`${qCard} space-y-4 p-5`}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <AreaIcon area={area.area_name} size="lg" />
          <div>
            <div className="flex items-center gap-2">
              <h2 className={`text-lg font-semibold ${areaStyle(area.area_name).text}`}>
                {/* Solo el nombre enlaza: ni las firmas ni el resto de la tarjeta llevan a otra página. */}
                <button type="button" className="text-left hover:underline" title="Ver los resultados del área" onClick={onOpen}>
                  {area.area_name}
                </button>
              </h2>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${status.className}`}>{status.label}</span>
              {live && <span className="text-xs text-slate-400">v{live.version}</span>}
              {live && <Lock size={13} className="text-slate-400" aria-label="Captura bloqueada" />}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Capturados {area.analytes_complete}/{area.analytes_total}
              {area.analytes_no_data > 0 && <span className="text-sky-800"> ({area.analytes_no_data} sin datos)</span>} · Seguimientos: {area.followups.closed} cerrados
              {pendingFollowups > 0 && <span className="text-amber-700"> · {pendingFollowups} sin cerrar</span>}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={aGhostButton} onClick={onPreview} title="Vista previa sin validez">
            <Eye size={15} /> Vista previa
          </button>
          {live?.status === 'CLOSED' && live.has_pdf && (
            <button type="button" className={aGhostButton} onClick={() => onPdf(live.id)}>
              <FileCheck2 size={15} /> PDF firmado
            </button>
          )}
          {area.can_reopen && (
            <button type="button" className={aGhostButton} onClick={onReopen}>
              <RotateCcw size={15} /> Reabrir
            </button>
          )}
          {area.next_slot && area.can_sign && (
            <AnalyticalPrimaryButton onClick={onSign}>
              <PenLine size={15} /> Firmar «{CLOSURE_SLOT_LABELS[area.next_slot]}»
            </AnalyticalPrimaryButton>
          )}
        </div>
      </header>

      <ol className="flex flex-col gap-2 sm:flex-row">
        {CLOSURE_SLOTS.map((slot) => (
          <SlotStep key={slot} label={CLOSURE_SLOT_LABELS[slot]} signature={bySlot.get(slot)} current={area.next_slot === slot} />
        ))}
      </ol>

      {area.blockers.length > 0 && (
        <ul className="space-y-1 rounded-xl bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
          {area.blockers.map((blocker) => (
            <li key={blocker} className="flex items-start gap-1.5">
              <TriangleAlert size={13} className="mt-0.5 shrink-0" /> {blocker}
            </li>
          ))}
        </ul>
      )}

      {area.history.length > 0 && (
        <div>
          <button type="button" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-lime-700" onClick={() => setShowHistory((v) => !v)}>
            <History size={13} /> {area.history.length} versión(es) reabierta(s)
          </button>
          {showHistory && (
            <ul className="mt-2 space-y-1.5">
              {area.history.map((version) => (
                <HistoryRow key={version.id} version={version} onPdf={onPdf} />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};
