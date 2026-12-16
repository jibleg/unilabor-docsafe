import workerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 5;

/** Renglones de texto del PDF. Todo ocurre en el navegador: el archivo no se sube ni se guarda. */
export const readPdfLines = async (file: File): Promise<string[]> => {
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) throw new Error('Elige un archivo PDF.');
  if (file.size > MAX_BYTES) throw new Error('El PDF pesa más de 10 MB.');
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  // isEvalSupported: evita que un PDF malicioso ejecute codigo (CVE-2024-4367).
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  try {
    const pdf = await task.promise;
    const lines: string[] = [];
    for (let number = 1; number <= Math.min(pdf.numPages, MAX_PAGES); number += 1) {
      const { items } = await (await pdf.getPage(number)).getTextContent();
      let line = '';
      for (const item of items) {
        if (!('str' in item)) continue;
        line += item.str;
        if (item.hasEOL) {
          lines.push(line);
          line = '';
        }
      }
      lines.push(line);
    }
    return lines;
  } catch (error) {
    throw new Error((error as { name?: string })?.name === 'PasswordException' ? 'El PDF tiene contraseña.' : 'No se pudo abrir el PDF. Puede estar dañado.');
  } finally {
    void task.destroy();
  }
};
