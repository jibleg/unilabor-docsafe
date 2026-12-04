import { useEffect, useMemo, useState } from 'react';
import { BookOpenCheck, Fingerprint, Loader2, Send } from 'lucide-react';
import { toast } from 'react-toastify';
import { listDocuments } from '../../../api/service.api-helpdesk';
import { publishReading } from '../../../api/service.api-quality-reading';
import { getApiErrorMessage } from '../../../api/service.parsers';
import type { Document, ReadingPublication } from '../../../types/models';
import { SearchableSelect } from '../../SearchableSelect';
import { QualityModal } from '../ui/QualityModal';
import { QualityPrimaryButton } from '../ui/QualityPageHeader';
import { qGhostButton, qInput, qLabel, rise } from '../ui/qualityStyles';

interface PublishReadingModalProps {
  onClose: () => void;
  onPublished: (publication: ReadingPublication) => void;
}

/** Publica a lectura un documento vigente del SGC (elegido en una lista con buscador). */
export const PublishReadingModal = ({ onClose, onPublished }: PublishReadingModalProps) => {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loadingDocuments, setLoadingDocuments] = useState(true);
  const [documentId, setDocumentId] = useState('');
  const [deadlineHours, setDeadlineHours] = useState(72);
  const [publishing, setPublishing] = useState(false);

  useEffect(() => {
    // Solo los vigentes: un documento derogado no se pone a leer.
    listDocuments()
      .then((list) => setDocuments(list.filter((doc) => doc.status === 'active')))
      .catch((error) => toast.error(getApiErrorMessage(error, 'No se pudieron cargar los documentos del SGC.')))
      .finally(() => setLoadingDocuments(false));
  }, []);

  const options = useMemo(
    () =>
      documents
        .map((doc) => ({
          value: String(doc.id),
          label: doc.title,
          hint: [doc.code, doc.category_name].filter(Boolean).join(' · '),
        }))
        .sort((a, b) => a.label.localeCompare(b.label, 'es')),
    [documents],
  );

  const handlePublish = async () => {
    if (!documentId) {
      toast.error('Elige el documento del SGC que se va a leer.');
      return;
    }
    setPublishing(true);
    try {
      const publication = await publishReading({ document_id: documentId, deadline_hours: deadlineHours });
      toast.success(`"${publication.title_snapshot}" publicado a lectura.`);
      onPublished(publication);
      onClose();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo publicar el documento.'));
    } finally {
      setPublishing(false);
    }
  };

  return (
    <QualityModal
      icon={BookOpenCheck}
      eyebrow="Calidad · Sala de lectura"
      title="Publicar documento a lectura"
      subtitle="Elige un documento vigente del SGC y el plazo para leerlo y firmarlo."
      onClose={onClose}
      busy={publishing}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={publishing} className={qGhostButton}>
            Cancelar
          </button>
          <QualityPrimaryButton disabled={publishing} onClick={() => void handlePublish()}>
            {publishing ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
            {publishing ? 'Publicando…' : 'Publicar'}
          </QualityPrimaryButton>
        </>
      }
    >
      <div className="space-y-4">
        <div className="myv-rise" style={rise(0, 60)}>
          <span className={qLabel}>Documento vigente del SGC</span>
          <SearchableSelect tone="quality"
            value={documentId}
            options={options}
            onChange={setDocumentId}
            disabled={loadingDocuments}
            clearable={false}
            placeholder={loadingDocuments ? 'Cargando documentos…' : 'Selecciona un documento…'}
            searchPlaceholder="Buscar por título, código o categoría…"
          />
        </div>

        <div className="myv-rise" style={rise(1, 60)}>
          <label className={qLabel} htmlFor="publish-deadline-hours">
            Plazo para leer y firmar (horas)
          </label>
          <input
            id="publish-deadline-hours"
            type="number"
            min={1}
            max={8760}
            value={deadlineHours}
            onChange={(event) => setDeadlineHours(Number(event.target.value))}
            className={qInput}
          />
        </div>

        <p className="myv-rise flex items-start gap-2.5 rounded-2xl bg-teal-50/70 px-4 py-3 text-xs leading-relaxed text-slate-600 ring-1 ring-teal-600/10" style={rise(2, 60)}>
          <Fingerprint size={16} className="mt-0.5 shrink-0 text-teal-600" />
          Al publicar se sella la huella del archivo y su número de páginas: la evidencia queda anclada a esta versión exacta del documento.
        </p>
      </div>
    </QualityModal>
  );
};
