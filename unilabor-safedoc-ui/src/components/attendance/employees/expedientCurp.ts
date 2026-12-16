import api from '../../../api/axios';
import { fetchEmployeeExpedientById } from '../../../api/service.api-helpdesk';

/** Id de la constancia de CURP vigente en el expediente de RH, o null si no la tiene. */
export const findExpedientCurp = async (employeeId: number): Promise<number | null> => {
  const expedient = await fetchEmployeeExpedientById(employeeId);
  const items = expedient?.sections.flatMap((section) => section.items) ?? [];
  return items.find((item) => item.document_type.code === 'CURP')?.current_document?.id ?? null;
};

/** Trae el PDF solo para leerlo en el navegador (lanza un error con la causa); el servidor registra la consulta en la bitacora de RH. */
export const downloadExpedientCurp = async (documentId: number): Promise<File> => {
  // Con responseType blob el mensaje del servidor no llega como texto: se explica por el estado.
  const response = await api.get(`/rh/documents/${documentId}/view`, { responseType: 'blob' }).catch((error: { response?: { status?: number } }) => {
    const status = error.response?.status;
    if (status === 404) throw new Error('El archivo del expediente no está en el servidor.');
    if (status === 403) throw new Error('No tienes acceso a ese documento del expediente.');
    throw new Error('No se pudo abrir el documento del expediente.');
  });
  return new File([response.data as Blob], 'curp.pdf', { type: 'application/pdf' });
};
