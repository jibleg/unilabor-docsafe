import pool from '../../../../config/db';
import { readSignaturePng } from '../../../../utils/signature-image';
import { winAnsiSafe } from '../../../reading/reading-annex.pdf';
import { getAttendanceSettings } from '../../attendance-settings.service';
import { contiguousRanges } from '../../engine/vacation-rules';
import { getRequestDetail, type RequestDetail } from '../requests-query.service';
import { semesterLabel } from '../semesters.service';
import { COLORS, MONTHS, P_CONTENT, P_M, createPortraitKit, drawPortraitHeader, longDate, shortDate } from './portrait.kit';

/**
 * REH-REG-016 Solicitud de vacaciones (Rev. 1, vigente desde el 24/07/2026)
 * reproducido con los datos de SafeDoc: carta a la Coordinacion de RH, rangos
 * por mes, saldo, firma grafica del colaborador y acuse con fecha y hora de
 * recepcion. Al final, los datos del tramite y la resolucion de RH (el Vo.Bo.
 * del Director se sustituye: el DG firma la calendarizacion del semestre).
 */

const FORM = { code: 'REH-REG-016', title: 'SOLICITUD DE VACACIONES', validFrom: '24/07/2026', revision: '1 (Uno)' };

const STATUS_LABELS: Record<string, string> = {
  submitted: 'En análisis de Recursos Humanos',
  approved: 'Aprobada',
  partially_approved: 'Aprobada de forma parcial',
  rejected: 'No aprobada',
  cancelled: 'Retirada por el colaborador',
  applied: 'Aplicada por Recursos Humanos',
};

/** "Del dia 12 al 16 del mes de abril del 2027." por cada tramo continuo dentro de un mes. */
const rangeSentences = (dates: string[]): string[] => {
  const byMonth: Array<[string, string]> = [];
  for (const [start, end] of contiguousRanges(dates)) {
    let cursor = start;
    while (cursor <= end) {
      const monthEnd = `${cursor.slice(0, 7)}-31`;
      const stop = end < monthEnd ? end : monthEnd;
      const segment = dates.filter((date) => date >= cursor && date <= stop);
      if (segment.length) byMonth.push([segment[0]!, segment[segment.length - 1]!]);
      const [y, m] = cursor.split('-').map(Number) as [number, number];
      cursor = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
    }
  }
  return byMonth.map(([start, end]) => {
    const [y, m, d1] = start.split('-').map(Number) as [number, number, number];
    const d2 = Number(end.split('-')[2]);
    return d1 === d2
      ? `El día ${d1} del mes de ${MONTHS[m - 1]} del ${y}.`
      : `Del día ${d1} al ${d2} del mes de ${MONTHS[m - 1]} del ${y}.`;
  });
};

export const renderRequestPdf = async (requestId: number): Promise<{ pdf: Buffer; folio: string; request: RequestDetail }> => {
  const request = await getRequestDetail(requestId);
  const settings = await getAttendanceSettings();
  const extra = await pool.query<{ signature: string | null; evaluation: { quota_available?: number; net_days?: number } | null; year: number | null; half: number | null }>(
    `SELECT r.employee_signature_path AS signature, r.evaluation, s.year, s.half
       FROM attendance.vacation_requests r LEFT JOIN attendance.vacation_semesters s ON s.id = r.semester_id WHERE r.id = $1`,
    [requestId],
  );
  const info = extra.rows[0];
  const folio = request.folio ?? `SOLICITUD-${requestId}`;
  const kit = await createPortraitKit(`${FORM.code} ${folio}`);
  drawPortraitHeader(kit, FORM);
  kit.text(`Folio: ${folio}`, { size: 8, font: kit.bold, align: 'right' });
  kit.move(6);

  kit.text(settings.vacations_rh_addressee, { font: kit.bold, size: 10.5, gap: 2 });
  kit.text('Coordinador de Recursos Humanos', { size: 10, gap: 2 });
  kit.text('UNILABOR® Unidad de Laboratorio Clínico y Biología Molecular', { size: 10, gap: 2 });
  kit.text('P R E S E N T E', { font: kit.bold, size: 10 });
  kit.move(8);
  const localDate = new Date(request.submitted_at).toLocaleDateString('en-CA', { timeZone: settings.timezone });
  kit.text(`Villahermosa, Tabasco, a ${longDate(localDate)}.`, { align: 'right', size: 10 });
  kit.move(8);

  const adds = request.days.filter((day) => day.operation === 'add').map((day) => day.date);
  const removes = request.days.filter((day) => day.operation === 'remove').map((day) => day.date);
  if (request.kind === 'request' || request.kind === 'direct_assignment') {
    kit.text('Por medio de la presente, solicito que se me conceda el siguiente periodo vacacional que comprende los días siguientes:', { size: 10.5, gap: 4 });
  } else {
    kit.text(`Por medio de la presente, solicito el siguiente cambio a mi periodo vacacional (${request.kind_label.toLowerCase()}):`, { size: 10.5, gap: 4 });
  }
  kit.move(4);
  if (removes.length) {
    kit.text('Días que se quitan:', { font: kit.bold, size: 10 });
    rangeSentences(removes).forEach((sentence) => kit.text(sentence, { x: P_M + 18, size: 10.5 }));
    kit.move(4);
  }
  if (adds.length) {
    if (removes.length) kit.text('Días que se agregan:', { font: kit.bold, size: 10 });
    rangeSentences(adds).forEach((sentence) => kit.text(sentence, { x: P_M + 18, size: 10.5 }));
  }
  kit.move(6);
  const net = info?.evaluation?.net_days ?? request.requested_days;
  const before = info?.evaluation?.quota_available ?? null;
  if (before !== null) {
    kit.text(`Quedando un saldo de ${Math.round((before - net) * 10) / 10} días por vacacionar en el semestre.`, { size: 10.5 });
  }
  kit.move(6);
  kit.text('En espera de una respuesta favorable, me despido de usted, enviándole un cordial saludo.', { size: 10.5 });
  kit.move(10);

  // Firma del colaborador y acuse de recibo.
  kit.ensure(110);
  const top = kit.y();
  const half = P_CONTENT / 2 - 8;
  kit.page().drawText('Atentamente', { x: P_M + (half - kit.bold.widthOfTextAtSize('Atentamente', 10)) / 2, y: top - 10, size: 10, font: kit.bold, color: COLORS.INK });
  const signature = readSignaturePng(info?.signature ?? null);
  if (signature) {
    const image = await kit.doc.embedPng(signature).catch(() => null);
    if (image) kit.image(image, P_M + 20, top - 16, half - 40, 52);
  } else if (request.captured_on_behalf) {
    kit.page().drawText(winAnsiSafe('Capturada por RH a nombre del colaborador'), { x: P_M + 12, y: top - 44, size: 8, font: kit.italic, color: COLORS.MUTED });
  }
  kit.page().drawLine({ start: { x: P_M + 10, y: top - 72 }, end: { x: P_M + half - 10, y: top - 72 }, thickness: 0.6, color: COLORS.INK });
  const name = winAnsiSafe(request.employee.full_name);
  kit.page().drawText(name, { x: P_M + (half - kit.regular.widthOfTextAtSize(name, 9)) / 2, y: top - 84, size: 9, font: kit.regular, color: COLORS.INK });
  kit.page().drawText('Nombre y firma de quien solicita', { x: P_M + (half - kit.regular.widthOfTextAtSize('Nombre y firma de quien solicita', 8)) / 2, y: top - 96, size: 8, font: kit.regular, color: COLORS.MUTED });

  const ackX = P_M + half + 16;
  kit.box(ackX, top, half, 100);
  kit.page().drawText('Acuse de recibo', { x: ackX + 8, y: top - 14, size: 9.5, font: kit.bold, color: COLORS.INK });
  kit.page().drawText(winAnsiSafe('Fecha y hora de recepción:'), { x: ackX + 8, y: top - 34, size: 8.5, font: kit.regular, color: COLORS.INK });
  const stamp = winAnsiSafe(new Date(request.submitted_at).toLocaleString('es-MX', { timeZone: settings.timezone, dateStyle: 'long', timeStyle: 'short' }));
  kit.page().drawText(stamp, { x: ackX + 8, y: top - 48, size: 9, font: kit.bold, color: COLORS.INK });
  kit.page().drawText(winAnsiSafe('Recibida en SafeDoc · Coordinación de RH'), { x: ackX + 8, y: top - 90, size: 7.5, font: kit.italic, color: COLORS.MUTED });
  kit.move(108);

  kit.text('Datos del trámite', { font: kit.bold, size: 10.5 });
  kit.pairs([
    ['Número de empleado', request.employee.employee_code],
    ['Puesto', request.employee.position ?? ''],
    ['Sucursal', request.employee.branch_name ?? ''],
    ['Semestre', info?.year ? semesterLabel(info.year, info.half ?? 1) : ''],
    ['Tipo de trámite', `${request.kind_label}${request.is_extemporaneous ? ' · fuera de la ventana' : ''}${request.is_privileged ? ' · con privilegio' : ''}`],
    ['Días hábiles', `${request.days.filter((day) => day.operation === 'add' && day.working).length} que se agregan${removes.length ? ` · ${request.days.filter((day) => day.operation === 'remove' && day.working).length} que se quitan` : ''}`],
    ['Suplente', request.substitute?.full_name ?? 'Sin suplente'],
    ...(request.reason ? ([['Motivo', request.reason]] as Array<[string, string]>) : []),
    ...(request.captured_on_behalf ? ([['Capturada por', `${request.submitted_by_name ?? 'RH'} a nombre del colaborador`]] as Array<[string, string]>) : []),
  ]);
  kit.move(10);

  kit.text('Resolución de Recursos Humanos', { font: kit.bold, size: 10.5 });
  const rejected = request.days.filter((day) => day.decision === 'rejected').map((day) => day.date);
  kit.pairs([
    ['Estado', STATUS_LABELS[request.status] ?? request.status],
    ['Días autorizados', request.approved_days === null ? '' : String(request.approved_days)],
    ...(rejected.length ? ([['Días no aprobados', rejected.map(shortDate).join(', ')]] as Array<[string, string]>) : []),
    ['Motivo / notas', request.resolution_notes ?? ''],
    ['Resolvió', request.resolved_by_name ? `${request.resolved_by_name} · ${shortDate(request.resolved_at)}` : ''],
    ...(request.advance_authorized ? ([['Adelanto', 'Autorizado como adelanto del cupo']] as Array<[string, string]>) : []),
  ]);
  kit.move(6);
  kit.text('La Dirección General autoriza la calendarización del semestre (REH-REG-014); la resolución de RH sobre esta solicitud es final.', {
    size: 7.5,
    font: kit.italic,
    color: COLORS.MUTED,
  });
  kit.footer(`${FORM.code} ${folio}`, new Date());
  return { pdf: Buffer.from(await kit.doc.save()), folio, request };
};
