import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ShieldCheck, X } from 'lucide-react';
import { useScrollLock } from '../../../hooks/useScrollLock';
import { PdfSafeViewer } from '../../PdfSafeViewerSafe';
import { qualityGradient } from '../ui/qualityStyles';

interface SecureViewerModalProps {
  fileUrl: string | null;
  onClose: () => void;
}

/** Visor seguro de un documento del SGC (sin descarga), en un portal para no quedar atrapado en el layout. */
export const SecureViewerModal = ({ fileUrl, onClose }: SecureViewerModalProps) => {
  useScrollLock(Boolean(fileUrl));
  useEffect(() => {
    if (!fileUrl) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fileUrl, onClose]);

  if (!fileUrl) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Visor seguro"
      onClick={onClose}
    >
      <div className="w-full max-w-5xl overflow-hidden rounded-3xl bg-white shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3 text-white" style={{ background: qualityGradient(120) }}>
          <span className="inline-flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck size={17} /> Visor seguro SafeDoc
          </span>
          <button type="button" onClick={onClose} className="rounded-full p-1.5 transition hover:bg-white/15" aria-label="Cerrar visor">
            <X size={18} />
          </button>
        </div>
        <PdfSafeViewer key={fileUrl} fileUrl={fileUrl} />
      </div>
    </div>,
    document.body,
  );
};
