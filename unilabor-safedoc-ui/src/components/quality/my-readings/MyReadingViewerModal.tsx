import { ArrowLeft } from 'lucide-react';
import { PdfSafeViewer } from '../../PdfSafeViewerSafe';
import { SignaturePad } from '../../helpdesk/SignaturePad';
import { API_BASE_URL } from '../../../api/axios';
import type { MyReading } from '../../../types/models';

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
}: MyReadingViewerModalProps) => (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[rgba(11,34,53,0.28)] p-4 backdrop-blur-sm">
      <div className="my-auto w-full max-w-5xl overflow-hidden rounded-3xl border border-[rgba(0,65,106,0.08)] bg-white/95 shadow-2xl shadow-[rgba(0,65,106,0.16)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(0,65,106,0.08)] bg-white/96 px-4 py-3">
          <div className="min-w-0 truncate text-sm font-bold text-[var(--color-brand-700)]">
            {active.document_title}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-[var(--unilabor-neutral)] transition hover:bg-[rgba(191,212,230,0.28)] hover:text-[var(--color-brand-700)]"
          >
            <ArrowLeft size={15} />
            Cerrar
          </button>
        </div>

        <div className="border-b border-[rgba(0,65,106,0.08)] bg-[rgba(239,245,250,0.95)] px-4 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--color-brand-700)]">
              {readComplete
                ? 'Lectura completa · ya puedes firmar'
                : `Páginas leídas ${active.pages_seen_count} de ${active.pages_total}`}
            </span>
            {!readComplete && missingPages.length > 0 && missingPages.length <= 12 && (
              <span className="text-xs text-[var(--unilabor-neutral)]">
                {missingPages.length === 1
                  ? `Te falta la página ${missingPages[0]}`
                  : `Te faltan las páginas ${missingPages.join(', ')}`}
              </span>
            )}
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[rgba(0,65,106,0.1)]">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                readComplete ? 'bg-emerald-500' : 'bg-[var(--color-brand-500)]'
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
          <div className="max-h-[38vh] overflow-y-auto border-t border-[rgba(0,65,106,0.08)] bg-white/96 px-4 py-4">
            <p className="text-sm font-semibold text-[var(--color-brand-700)]">
              Declaración de conformidad
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--unilabor-neutral)]">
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
              <button
                type="button"
                onClick={onClose}
                disabled={signing}
                className="rounded-lg border border-[rgba(0,65,106,0.12)] px-4 py-2 text-sm text-[var(--unilabor-neutral)] transition hover:bg-[rgba(191,212,230,0.28)] disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={onSign}
                disabled={signing || !signature}
                className="rounded-lg bg-[var(--color-brand-700)] px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
              >
                {signing ? 'Firmando…' : 'Firmar documento'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
);
