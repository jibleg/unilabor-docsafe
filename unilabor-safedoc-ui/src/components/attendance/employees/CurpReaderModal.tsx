import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ArrowLeft, CheckCircle2, FileUp, FolderOpen, Loader2 } from 'lucide-react';
import { useHasPermission } from '../../../utils/permissions';
import { ModalShell } from '../schedule/ModalShell';
import { readPdfLines } from './curpPdf';
import { readCurpLines, type CurpReading } from './curpReading';
import { downloadExpedientCurp, findExpedientCurp } from './expedientCurp';
import { primaryButtonClass, secondaryButtonClass } from './ui';

interface Props {
  employeeId: number;
  fullName: string;
  onUse: (curp: string) => void;
  onClose: () => void;
}

interface OptionProps {
  icon: ReactNode;
  title: string;
  hint: string;
  disabled: boolean;
  onClick: () => void;
}

const Option = ({ icon, title, hint, disabled, onClick }: OptionProps) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className="flex flex-col items-center justify-center gap-2 rounded-xl border border-[rgba(15,23,42,0.14)] px-4 py-8 text-center transition hover:border-[var(--color-brand-300)] hover:bg-[color-mix(in_srgb,var(--color-brand-200)_18%,transparent)] focus-visible:outline-2 focus-visible:outline-[var(--color-brand-700)] disabled:cursor-not-allowed disabled:opacity-50"
  >
    <span className="text-[var(--color-brand-700)]" aria-hidden="true">{icon}</span>
    <span className="text-sm font-semibold text-[var(--unilabor-ink)]">{title}</span>
    <span className="text-xs text-[var(--unilabor-neutral)]">{hint}</span>
  </button>
);

const EXPEDIENT_HINT = { loading: 'Buscando…', missing: 'Sin CURP en el expediente', failed: 'No se pudo consultar' };

/** Obtiene la CURP del expediente de RH o de un PDF, y la muestra para confirmarla. */
export const CurpReaderModal = ({ employeeId, fullName, onUse, onClose }: Props) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState<'expedient' | 'file' | null>(null);
  const canExpedient = useHasPermission('RH.EMPLOYEE_DOCS.READ');
  // Id de la constancia en el expediente, o por qué no está disponible.
  const [expedient, setExpedient] = useState<number | keyof typeof EXPEDIENT_HINT>('loading');
  const [error, setError] = useState('');
  const [result, setResult] = useState<CurpReading | null>(null);

  useEffect(() => {
    if (!canExpedient) return undefined;
    let mounted = true;
    findExpedientCurp(employeeId)
      .then((id) => mounted && setExpedient(id ?? 'missing'))
      .catch(() => mounted && setExpedient('failed'));
    return () => {
      mounted = false;
    };
  }, [employeeId, canExpedient]);

  const restart = () => {
    setResult(null);
    setError('');
  };

  const read = async (source: 'expedient' | 'file', getFile: () => Promise<File>) => {
    setReading(source);
    setError('');
    try {
      setResult(readCurpLines(await readPdfLines(await getFile()), fullName));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo leer el PDF.');
    } finally {
      setReading(null);
    }
  };

  return createPortal(
    <ModalShell
      title="Obtener la CURP"
      subtitle={fullName}
      onClose={onClose}
      widthClass="max-w-lg"
      footer={result ? (
        <>
          <button type="button" className={secondaryButtonClass} onClick={restart}>
            <ArrowLeft size={15} aria-hidden="true" /> Volver
          </button>
          <button
            type="button"
            className={primaryButtonClass}
            onClick={() => {
              onUse(result.curp);
              onClose();
            }}
          >
            Usar CURP
          </button>
        </>
      ) : undefined}
    >
      <input
        ref={fileRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        aria-label="PDF de la constancia de CURP"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void read('file', async () => file);
        }}
      />
      {result ? (
        <div className="space-y-3">
          <p className="rounded-xl bg-slate-50 px-3 py-4 text-center font-mono text-lg font-semibold text-[var(--unilabor-ink)]">{result.curp}</p>
          {result.matchesName ? (
            <p className="flex items-center gap-2 text-sm text-emerald-700"><CheckCircle2 size={16} aria-hidden="true" /> El nombre coincide.</p>
          ) : (
            <p role="alert" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              El nombre no coincide con el colaborador. Revisa la constancia.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className={`grid grid-cols-1 gap-3 ${canExpedient ? 'sm:grid-cols-2' : ''}`}>
            {canExpedient ? (
              <Option
                icon={reading === 'expedient' ? <Loader2 size={28} className="animate-spin" /> : <FolderOpen size={28} />}
                title="Leer del expediente"
                hint={typeof expedient === 'number' ? 'Constancia guardada en RH' : EXPEDIENT_HINT[expedient]}
                disabled={reading !== null || typeof expedient !== 'number'}
                onClick={() => typeof expedient === 'number' && void read('expedient', () => downloadExpedientCurp(expedient))}
              />
            ) : null}
            <Option
              icon={reading === 'file' ? <Loader2 size={28} className="animate-spin" /> : <FileUp size={28} />}
              title="Cargar PDF"
              hint="Constancia de gob.mx"
              disabled={reading !== null}
              onClick={() => fileRef.current?.click()}
            />
          </div>
          {error ? (
            <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> {error}
            </p>
          ) : null}
        </div>
      )}
    </ModalShell>,
    document.body,
  );
};
