import { winAnsiSafe } from '../../../reading/reading-annex.pdf';
import { aniosCumplidos } from '../../engine/vacations';
import { attendanceToday } from '../../vacation-periods.service';
import { getAttendanceSettings } from '../../attendance-settings.service';
import { getEmployeeVacationFile } from '../employee-file.service';
import { loadYearSummaries } from '../year-summary.service';
import { COLORS, P_CONTENT, P_M, createPortraitKit, longDate, shortDate } from './portrait.kit';

/** Lo que paso del 1.er semestre: sobrante (+) o adelanto que se descuenta (-). */
const carriedText = (carried: number): string => {
  if (carried > 0) return ` + ${carried} del semestre anterior`;
  if (carried < 0) return ` - ${-carried} adelantados en el semestre anterior`;
  return '';
};

/**
 * Constancia anual de vacaciones (art. 81 LFT): antigüedad, días que le
 * corresponden en el año (cupos de sus dos semestres; cada año inicia en 0
 * desde el año de arranque) y las fechas en que las disfruta o disfrutará.
 */
export const renderCertificatePdf = async (employeeId: number, year: number): Promise<{ pdf: Buffer; fileName: string }> => {
  const file = await getEmployeeVacationFile(employeeId);
  const today = await attendanceToday();
  const { vacations_start_year: startYear } = await getAttendanceSettings();
  const summary = year >= startYear ? (await loadYearSummaries(year, employeeId)).get(employeeId) ?? null : null;
  const kit = await createPortraitKit(`Constancia de vacaciones ${year} ${file.profile.full_name}`);
  if (kit.logo) kit.image(kit.logo, P_M, kit.y(), 130, 50);
  kit.move(60);
  kit.text('CONSTANCIA ANUAL DE VACACIONES', { font: kit.bold, size: 14, align: 'center', color: COLORS.NAVY });
  kit.text(`Artículo 81 de la Ley Federal del Trabajo · Año ${year}`, { size: 9.5, align: 'center', color: COLORS.MUTED });
  kit.move(10);
  const seniority = file.profile.hire_date ? aniosCumplidos(file.profile.hire_date, today) : 0;
  kit.pairs([
    ['Colaborador', file.profile.full_name],
    ['Número de empleado', file.profile.employee_code],
    ['Puesto', file.profile.position ?? ''],
    ['Sucursal', file.profile.branch_name ?? ''],
    ['Fecha de ingreso', file.profile.hire_date ? longDate(file.profile.hire_date) : 'Sin registrar'],
    ['Antigüedad cumplida', `${seniority} año(s) al ${longDate(today)}`],
  ]);
  kit.move(12);
  kit.text(`Días que corresponden en ${year}`, { font: kit.bold, size: 10.5 });
  if (!summary) {
    kit.text(
      `En SafeDoc las vacaciones se calculan a partir de ${startYear}; los días de ${year} se rigen por el registro anterior de Recursos Humanos.`,
      { size: 9.5 },
    );
  } else if (!summary.semesters.some((semester) => semester.eligible)) {
    kit.text(`Aún no cumple su primer año de servicio al inicio de los semestres de ${year}: no le corresponden vacaciones en el año.`, { size: 9.5 });
  } else {
    kit.pairs(
      summary.semesters.map((semester) => [
        `${semester.half === 1 ? 'Enero a junio' : 'Julio a diciembre'} ${year}`,
        semester.eligible
          ? `Antigüedad ${semester.seniority_years} año(s) · ${semester.annual_entitlement} días al año · cupo ${semester.quota_days + semester.adjustment_days + semester.transfer_days}` +
            `${carriedText(semester.carried_in_days)}${semester.projected ? ' (proyección)' : ''}`
          : 'Sin vacaciones: aún no cumple un año de servicio',
      ]),
      200,
    );
    kit.pairs([[`Total ${year}`, `${summary.total_days} día(s) · colectivos ${summary.collective_days} · ocupados ${summary.used_days} · en espera ${summary.pending_days} · disponibles ${summary.available_days}`]], 200);
  }
  kit.move(12);
  kit.text(`Fechas de vacaciones en ${year}`, { font: kit.bold, size: 10.5 });
  const inYear = file.incidents
    .filter((incident) => incident.status === 'authorized' && incident.start_date.slice(0, 4) <= String(year) && incident.end_date.slice(0, 4) >= String(year))
    .sort((a, b) => a.start_date.localeCompare(b.start_date));
  if (inYear.length === 0) kit.text('Sin vacaciones registradas en el año.', { size: 9.5 });
  kit.pairs(
    inYear.map((incident) => [
      incident.start_date === incident.end_date ? shortDate(incident.start_date) : `${shortDate(incident.start_date)} al ${shortDate(incident.end_date)}`,
      `${incident.days ?? 0} día(s) · ${incident.type === 'company_rest' ? 'Descanso concedido' : 'Vacaciones'} · ${
        incident.end_date < today ? 'disfrutadas' : incident.start_date > today ? 'programadas' : 'en curso'
      }${incident.folio ? ` · ${incident.folio}` : ''}`,
    ]),
    200,
  );
  kit.move(10);
  if (summary) kit.text(`Saldo de vacaciones de ${year} a la fecha: ${summary.available_days} día(s). Cada año inicia en 0.`, { font: kit.bold, size: 10 });
  kit.move(40);
  kit.ensure(70);
  const top = kit.y();
  const half = P_CONTENT / 2 - 10;
  for (const [index, label] of ['Coordinación de Recursos Humanos', 'Recibí: colaborador'].entries()) {
    const x = P_M + index * (half + 20);
    kit.page().drawLine({ start: { x: x + 10, y: top - 40 }, end: { x: x + half - 10, y: top - 40 }, thickness: 0.6, color: COLORS.INK });
    const text = winAnsiSafe(index === 1 ? file.profile.full_name : label);
    kit.page().drawText(text, { x: x + (half - kit.regular.widthOfTextAtSize(text, 9)) / 2, y: top - 52, size: 9, font: kit.regular, color: COLORS.INK });
    if (index === 1) kit.page().drawText(winAnsiSafe(label), { x: x + (half - kit.regular.widthOfTextAtSize(label, 8)) / 2, y: top - 63, size: 8, font: kit.regular, color: COLORS.MUTED });
  }
  kit.footer(`Constancia de vacaciones ${year}`, new Date());
  const fileName = `Constancia-vacaciones-${year}-${file.profile.employee_code}.pdf`;
  return { pdf: Buffer.from(await kit.doc.save()), fileName };
};
