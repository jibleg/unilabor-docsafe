import { useRef, useState } from 'react';
import { Loader2, Upload } from 'lucide-react';
import { verifyLaborRecord, type RecordVerification } from '../../../api/service.api-attendance-labor-record';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { notifyError } from '../../../utils/notify';
import { primaryButtonClass } from '../employees/ui';
import { DrawerShell } from '../schedule/DrawerShell';
import { formatDate, formatDateTime } from '../shared/format';
import { VERIFICATION } from './recordHelpers';

/** Comprueba si un archivo es idéntico al que emitió SafeDoc. */
export const VerifyDrawer = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ name: string; data: RecordVerification } | null>(null);

  const verify = async (file: File | undefined) => {
    if (inputRef.current) inputRef.current.value = '';
    if (!file) return;
    setBusy(true);
    setResult(null);
    try {
      setResult({ name: file.name, data: await verifyLaborRecord(file) });
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo verificar el archivo.'));
    } finally {
      setBusy(false);
    }
  };
  const view = result ? VERIFICATION[result.data.status] : null;
  const record = result?.data.record ?? null;

  return (
    <DrawerShell open={open} title="Verificar archivo" subtitle="PDF, CSV o JSON emitido por SafeDoc" onClose={() => { setResult(null); onClose(); }} busy={busy}>
      <div className="space-y-4">
        <input ref={inputRef} type="file" hidden aria-label="Archivo por verificar" accept=".pdf,.csv,.json" onChange={(event) => void verify(event.target.files?.[0])} />
        <button type="button" className={`${primaryButtonClass} w-full`} disabled={busy} onClick={() => inputRef.current?.click()}>
          {busy ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} aria-hidden />} Elegir archivo
        </button>
        {view && result ? (
          <div role="status" className={`rounded-xl border p-4 text-sm ${view.className}`}>
            <p className="font-bold">{view.title}</p>
            <p>{view.text}</p>
            <p className="mt-2 truncate text-xs" title={result.name}>{result.name}</p>
          </div>
        ) : null}
        {record ? (
          <dl className="space-y-1 text-sm text-[var(--unilabor-ink)]">
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Folio</dt><dd className="font-semibold">{record.folio}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Patrón</dt><dd className="truncate">{record.employer_name}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Periodo</dt><dd>{formatDate(record.period_from)} – {formatDate(record.period_to)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-500">Emitido</dt><dd>{formatDateTime(record.created_at)} · {record.created_by_name ?? 'SafeDoc'}</dd></div>
          </dl>
        ) : null}
      </div>
    </DrawerShell>
  );
};
