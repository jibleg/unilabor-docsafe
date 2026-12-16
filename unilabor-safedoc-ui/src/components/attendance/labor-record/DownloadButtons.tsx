import { useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { downloadLaborRecord, RECORD_FORMATS, type RecordExport, type RecordFormat } from '../../../api/service.api-attendance-labor-record';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { notifyError } from '../../../utils/notify';

/** Un botón por formato del documento emitido. */
export const DownloadButtons = ({ record }: { record: Pick<RecordExport, 'id' | 'folio'> }) => {
  const [busy, setBusy] = useState<RecordFormat | null>(null);

  const download = async (format: RecordFormat) => {
    setBusy(format);
    try {
      await downloadLaborRecord(record, format);
    } catch (err) {
      notifyError(getApiErrorMessage(err, 'No se pudo descargar el documento.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex gap-1">
      {RECORD_FORMATS.map((format) => (
        <button
          key={format}
          type="button"
          disabled={busy !== null}
          aria-label={`Descargar ${record.folio} en ${format.toUpperCase()}`}
          onClick={() => void download(format)}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[rgba(15,23,42,0.14)] bg-white px-2 text-xs font-semibold text-[var(--color-brand-700)] transition hover:bg-[color-mix(in_srgb,var(--color-brand-200)_28%,transparent)] disabled:opacity-50"
        >
          {busy === format ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} aria-hidden />} {format.toUpperCase()}
        </button>
      ))}
    </div>
  );
};
