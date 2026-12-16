import type { LaborRecord, RecordCorrection, RecordIssue } from './types';

/** Salidas de texto del registro: JSON y CSV con los mismos datos. */

export const RECORD_SCHEMA = 'unilabor.registro-jornada/1';

/** Texto que se sella: si cambia un dato, el folio o la fecha de emision, el sello ya no coincide. */
export const canonicalContent = (record: LaborRecord, issue: Omit<RecordIssue, 'seal'>): string =>
  JSON.stringify({ schema: RECORD_SCHEMA, folio: issue.folio, issued_at: issue.issued_at, issued_by: issue.issued_by, record });

export const toJsonFile = (record: LaborRecord, issue: RecordIssue): Buffer =>
  Buffer.from(
    `${JSON.stringify(
      { schema: RECORD_SCHEMA, folio: issue.folio, issued_at: issue.issued_at, issued_by: issue.issued_by, record, seal: { algorithm: 'HMAC-SHA256', value: issue.seal } },
      null,
      2,
    )}\n`,
    'utf8',
  );

/** Celda CSV: comillas si hacen falta y sin que una hoja de calculo la tome como formula. */
export const csvCell = (value: string | number | null): string => {
  if (value === null) return '';
  const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const pairs = (values: RecordCorrection['before']): string => Object.entries(values).map(([key, value]) => `${key}=${value ?? ''}`).join(' ');

export const correctionText = (correction: RecordCorrection): string =>
  [correction.at, correction.cause, correction.by, correction.note, `antes: ${pairs(correction.before)}`, `después: ${pairs(correction.after)}`].filter(Boolean).join(' · ');

const CSV_HEADERS = [
  'folio', 'emitido', 'patron', 'rfc', 'registro_patronal', 'numero_empleado', 'colaborador', 'curp', 'puesto', 'sucursal', 'fecha', 'resultado',
  'turno_entrada', 'turno_salida', 'entrada', 'entrada_origen', 'salida', 'salida_origen', 'descansos', 'descanso_min', 'horas_trabajadas',
  'horas_ordinarias', 'horas_extra', 'excedente_sin_autorizar', 'incidencia', 'en_revision', 'correcciones', 'sello',
];

export const toCsvFile = (record: LaborRecord, issue: RecordIssue): Buffer => {
  const { employer } = record;
  const lines = [CSV_HEADERS.join(',')];
  for (const person of record.people) {
    for (const day of person.days) {
      lines.push(
        [
          issue.folio, issue.issued_at, employer?.legal_name ?? null, employer?.tax_id ?? null, employer?.employer_registration ?? null,
          person.employee_number, person.name, person.curp, person.position, person.branch, day.date, day.result,
          day.shift_start, day.shift_end, day.clock_in, day.clock_in_source, day.clock_out, day.clock_out_source,
          day.breaks.map((item) => `${item.start}/${item.end}`).join(' ') || null, day.break_minutes, day.worked_hours,
          day.ordinary_hours, day.overtime_hours, day.unauthorized_hours, day.incident, day.pending_review ? 'sí' : 'no',
          day.corrections.map(correctionText).join(' | ') || null, issue.seal,
        ].map(csvCell).join(','),
      );
    }
  }
  return Buffer.from(`﻿${lines.join('\r\n')}\r\n`, 'utf8');
};
