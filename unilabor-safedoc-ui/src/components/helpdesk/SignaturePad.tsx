import { useCallback, useEffect, useRef, useState } from 'react';
import { ClipboardPaste, Eraser, ImageUp, PenLine } from 'lucide-react';
import { useImagePaste } from '../../hooks/useImagePaste';
import { readClipboardImage } from '../../utils/clipboard-image';
import { notifyError } from '../../utils/notify';
import { SIGNATURE_IMAGE_ACCEPT, fitInside, signatureImageIssue } from './signature-image';

interface SignaturePadProps {
  label: string;
  hint?: string;
  // Devuelve el PNG (data URL) al terminar un trazo, o null al limpiar.
  onChange: (dataUrl: string | null) => void;
  /** Permite cargar o pegar (portapapeles) la firma como imagen PNG / JPG / BMP, ademas de trazarla. */
  allowUpload?: boolean;
  /** La firma solo puede venir de una imagen (archivo o portapapeles): no se traza (firma a nombre de otro firmante). */
  uploadOnly?: boolean;
}

// Lienzo de firma trazada (dedo / Apple Pencil / mouse). Exporta PNG con
// canvas.toDataURL, mismo mecanismo que las etiquetas Code128. Con
// `allowUpload` la firma tambien puede venir de una imagen: se dibuja en el
// mismo lienzo y sale por el mismo camino (un PNG nuevo, sin metadatos).
export const SignaturePad = ({ label, hint, onChange, allowUpload = false, uploadOnly = false }: SignaturePadProps) => {
  const canUpload = allowUpload || uploadOnly;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const zoneRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const drawing = useRef(false);
  const dirty = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [hasContent, setHasContent] = useState(false);

  // Ajusta la resolucion interna del canvas a su tamaño en pantalla (nitidez en
  // pantallas retina) y fija el estilo del trazo.
  const setupCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0) {
      return;
    }
    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.scale(ratio, ratio);
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0b2235';
    }
  }, []);

  useEffect(() => {
    setupCanvas();
    window.addEventListener('resize', setupCanvas);
    return () => window.removeEventListener('resize', setupCanvas);
  }, [setupCanvas]);

  const pointFromEvent = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      return { x: 0, y: 0 };
    }
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    if (uploadOnly) {
      // Sin trazo: tocar el recuadro abre el selector de archivo.
      fileRef.current?.click();
      return;
    }
    drawing.current = true;
    last.current = pointFromEvent(event);
    canvasRef.current?.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) {
      return;
    }
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx || !last.current) {
      return;
    }
    const point = pointFromEvent(event);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    last.current = point;
    dirty.current = true;
  };

  const handlePointerUp = () => {
    if (!drawing.current) {
      return;
    }
    drawing.current = false;
    last.current = null;
    if (dirty.current && canvasRef.current) {
      setHasContent(true);
      onChange(canvasRef.current.toDataURL('image/png'));
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (canvas && ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    dirty.current = false;
    setHasContent(false);
    onChange(null);
  };

  /** Dibuja la imagen elegida centrada y ajustada al lienzo, y la entrega como la firma. */
  const applyImage = async (file: File) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) {
      return;
    }
    const issue = signatureImageIssue(file);
    if (issue) {
      notifyError(issue);
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const rect = canvas.getBoundingClientRect();
      const box = fitInside(image.naturalWidth, image.naturalHeight, rect.width, rect.height, 8);
      // clearRect usa las mismas unidades (CSS px) que el trazo: el contexto ya esta escalado.
      ctx.clearRect(0, 0, rect.width, rect.height);
      ctx.drawImage(image, box.x, box.y, box.width, box.height);
      dirty.current = true;
      setHasContent(true);
      onChange(canvas.toDataURL('image/png'));
    } catch {
      notifyError('No se pudo leer la imagen. Usa un archivo PNG, JPG o BMP.');
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const handleFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void applyImage(file);
  };

  const handlePasteClick = async () => {
    try {
      await applyImage(await readClipboardImage());
    } catch (error) {
      notifyError(error instanceof Error ? error.message : 'No se pudo leer el portapapeles.');
    }
  };

  useImagePaste(zoneRef, canUpload, (file) => void applyImage(file));

  return (
    <div ref={zoneRef} tabIndex={canUpload ? -1 : undefined} className="space-y-2 outline-none">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--unilabor-neutral)]">
          <PenLine size={13} /> {label}
        </span>
        <span className="flex items-center gap-1.5">
          {canUpload ? (
            <>
              <input ref={fileRef} type="file" accept={SIGNATURE_IMAGE_ACCEPT} onChange={handleFile} className="hidden" />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                title={uploadOnly ? 'Cargar la firma desde un archivo PNG, JPG o BMP' : 'Cargar tu firma desde una imagen PNG, JPG o BMP (reemplaza lo trazado)'}
                className="inline-flex items-center gap-1 rounded-lg border border-[rgba(15,23,42,0.12)] px-2 py-1 text-[11px] font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)]"
              >
                <ImageUp size={12} /> {uploadOnly ? 'Cargar archivo' : 'Imagen'}
              </button>
              <button
                type="button"
                onClick={() => void handlePasteClick()}
                title="Pegar la imagen copiada en el portapapeles (o Ctrl+V sobre el recuadro)"
                className="inline-flex items-center gap-1 rounded-lg border border-[rgba(15,23,42,0.12)] px-2 py-1 text-[11px] font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)]"
              >
                <ClipboardPaste size={12} /> Pegar
              </button>
            </>
          ) : null}
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 rounded-lg border border-[rgba(15,23,42,0.12)] px-2 py-1 text-[11px] font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)]"
          >
            <Eraser size={12} /> Limpiar
          </button>
        </span>
      </div>
      <div
        className={`relative rounded-xl border-2 ${
          hasContent ? 'border-[var(--color-brand-500)]' : 'border-dashed border-[rgba(15,23,42,0.2)]'
        } bg-white`}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          className={`h-40 w-full touch-none rounded-xl ${uploadOnly ? 'cursor-pointer' : ''}`}
          style={{ touchAction: 'none' }}
        />
        {!hasContent ? (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-[var(--unilabor-neutral)]">
            {uploadOnly ? 'Cargue o pegue la imagen de la firma (PNG, JPG o BMP)' : allowUpload ? 'Firme aquí, cargue o pegue una imagen' : 'Firme aquí'}
          </span>
        ) : null}
      </div>
      {hint ? <p className="text-[11px] text-[var(--unilabor-neutral)]">{hint}</p> : null}
    </div>
  );
};
