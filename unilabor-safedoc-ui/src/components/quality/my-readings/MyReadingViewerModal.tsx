import { createPortal } from 'react-dom';
import { useScrollLock } from '../../../hooks/useScrollLock';
import { ArrowLeft, BookOpenCheck, CheckCircle2, Loader2, PenLine } from 'lucide-react';
import { PdfSafeViewer } from '../../PdfSafeViewerSafe';
import { SignaturePad } from '../../helpdesk/SignaturePad';
import { API_BASE_URL } from '../../../api/axios';
import type { MyReading } from '../../../types/models';
import { QualityPrimaryButton } from '../ui/QualityPageHeader';
import { QUALITY, qGhostButton, qualityGradient } from '../ui/qualityStyles';

interface MyReadingViewerModalProps {
  active: MyReading;
  readComplete: boolean;
  coveragePercent: number;
  missingPages: number[];
  signature: string | null;
  signing: boolean;
  onClose: () => void;
  onHeartbeat: (page: number) => void;
  onSignatureChange: (value: string | null) => void;
  onSign: () => void;
}

/**
 * Visor instrumentado de una lectura: el servidor mide el avance con cada
 * latido; al completarse aparece la declaración y la firma.
 */
export const MyReadingViewerModal = ({
  active,
  readComplete,
  coveragePercent,
  missingPages,
  signature,
  signing,
  onClose,
  onHeartbeat,
  onSignatureChange,
  onSign,
}: MyReadingViewerModalProps) => {
  useScrollLock();
  return createPortal(
    <div
      className="module-switch-fade fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/35 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={active.document_title}
    >
      <div
        // Sin backdrop-filter aquí: crearía un bloque contenedor y atraparía el visor expandido (fixed).
        className="myv-rise my-auto w-full max-w-5xl overflow-hidden rounded-3xl bg-white/95 ring-1 ring-white/60"
        style={{ boxShadow: `0 40px 80px -30px ${QUALITY.glow}` }}
      >
        <div className="relative isolate overflow-hidden px-5 py-4 text-white" style={{ background: qualityGradient(125) }}>
          <span className="q-aurora pointer-events-none absolute -right-12 -top-16 -z-10 h-40 w-40 rounded-full bg-cyan-200/30 blur-2xl" aria-hidden />
          <BookOpenCheck className="myv-float pointer-events-none absolute -bottom-6 right-28 -z-10 text-white/10" size={88} strokeWidth={1.2} aria-hidden />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/30 backdrop-blur">
                <BookOpenCheck size={19} />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/70">Calidad · Lectura con firma</p>
                <h2 className="truncate text-base font-semibold tracking-tight sm:text-lg" title={active.document_title}>
                  {active.document_title}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm font-medium text-white/90 ring-1 ring-white/25 transition hover:bg-white/20 hover:text-white"
            >
              <ArrowLeft size={15} />
              Cerrar
            </button>
          </div>
        </div>

        <div className="border-b border-slate-100 bg-slate-50/70 px-5 py-2.5 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${readComplete ? 'text-emerald-700' : 'text-slate-700'}`}>
              {readComplete ? <CheckCircle2 size={14} /> : null}
              {readComplete
                ? 'Lectura completa · ya puedes firmar'
                : `Páginas leídas ${active.pages_seen_count} de ${active.pages_total}`}
            </span>
            {!readComplete && missingPages.length > 0 && missingPages.length <= 12 && (
              <span className="text-xs text-slate-500">
                {missingPages.length === 1
                  ? `Te falta la página ${missingPages[0]}`
                  : `Te faltan las páginas ${missingPages.join(', ')}`}
              </span>
            )}
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/70">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                readComplete ? 'bg-emerald-500' : 'bg-gradient-to-r from-teal-500 to-teal-700'
              }`}
              style={{ width: `${coveragePercent}%` }}
            />
          </div>
        </div>

        <PdfSafeViewer
          key={active.id}
          fileUrl={`${API_BASE_URL}/quality/me/readings/${active.id}/view`}
          tracking={{ onHeartbeat }}
        />

        {active.status === 'read' && (
          <div className="myv-rise max-h-[38vh] overflow-y-auto border-t border-slate-100 bg-white/95 px-5 py-4">
            <p className="inline-flex items-center gap-1.5 text-sm font-semibold tracking-tight text-slate-900">
              <PenLine size={15} className="text-teal-600" />
              Declaración de conformidad
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Declaro que recibí, consulté en su totalidad y comprendí el documento que
              antecede, y que manifiesto mi conformidad con su contenido. Firmo de manera
              autógrafa para constancia.
            </p>

            <div className="mt-3">
              <SignaturePad
                label="Firma autógrafa"
                hint="Firma con el dedo, el Apple Pencil o el mouse."
                onChange={onSignatureChange}
              />
            </div>

            <div className="mt-3 flex items-center justify-end gap-2">
              <button type="button" onClick={onClose} disabled={signing} className={qGhostButton}>
                Cancelar
              </button>
              <QualityPrimaryButton onClick={onSign} disabled={signing || !signature}>
                {signing ? <Loader2 size={16} className="animate-spin" /> : <PenLine size={16} />}
                {signing ? 'Firmando…' : 'Firmar documento'}
              </QualityPrimaryButton>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};
