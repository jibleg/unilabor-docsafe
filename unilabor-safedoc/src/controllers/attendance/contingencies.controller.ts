import { collectUploadedFiles } from '../../middlewares/attendance-upload.middleware';
import { contingencySchema, contingencySheetSchema } from '../../schemas/attendance/contingencies.schema';
import { invalid } from '../../services/attendance/attendance-errors';
import { captureContingency, getContingencyFile, getContingencyRoster } from '../../services/attendance/contingencies.service';
import { renderContingencySheet } from '../../services/attendance/contingency-sheet-pdf';
import { safeUnlink } from '../../utils/file-storage';
import { audit, handle, idParam, parseQuery, sendPdf, userIdOf } from './vacation-http';

export const roster = handle('No se pudo cargar el personal de la sucursal', async (req, res) => {
  res.json(await getContingencyRoster(parseQuery(contingencySheetSchema, req).branch_id));
});

export const sheet = handle('No se pudo generar la hoja de contingencia', async (req, res) => {
  const { branch_id, date } = parseQuery(contingencySheetSchema, req);
  const pdf = await renderContingencySheet(await getContingencyRoster(branch_id), date ?? null);
  audit(req, 'attendance_contingency_sheet_downloaded', { type: 'attendance_contingency' }, { branch_id, date: date ?? null });
  sendPdf(res, pdf, `Hoja-contingencia${date ? `-${date}` : ''}.pdf`, false);
});

export const capture = handle('No se pudo guardar la contingencia', async (req, res) => {
  const files = collectUploadedFiles(req);
  let saved = false;
  try {
    const body = contingencySchema.safeParse(req.body ?? {});
    if (!body.success) return invalid(body.error.issues[0]?.message ?? 'Datos de entrada inválidos.');
    const [file] = files;
    if (!file || files.length > 1) return invalid('Adjunta la hoja firmada en un solo archivo.');
    const result = await captureContingency(body.data, file, userIdOf(req));
    saved = true;
    res.status(201).json(result);
  } finally {
    // Si no se guardo, el archivo no llego a ser evidencia.
    if (!saved) files.forEach((file) => safeUnlink(file.path));
  }
});

export const file = handle('No se pudo abrir la hoja', async (req, res) => {
  const { absolutePath, mimeType, fileName } = await getContingencyFile(idParam(req));
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(fileName)}`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.sendFile(absolutePath);
});
