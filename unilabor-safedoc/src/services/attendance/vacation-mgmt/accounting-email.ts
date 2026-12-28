import { escapeHtml } from '../../email.service';
import { formatFormDate } from '../../rh-form-pdf.kit';
import type { AccountingRow } from './accounting.service';

/** Correo de la relacion quincenal para Contabilidad: resumen, lista y Excel adjunto. */

export interface AccountingEmailInput {
  period_from: string;
  period_to: string;
  rows: AccountingRow[];
  /** Mensaje opcional de RH. */
  message: string;
  sender: string;
}

/** Los demas van solo en el Excel. */
const MAX_ROWS = 20;
const BLUE = '#0B4F8A';
const FONT = "font-family:Arial,Helvetica,sans-serif;";
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** «1 al 15 de enero de 2027», o con ambos meses si son distintos. */
export const periodLabel = (from: string, to: string): string => {
  const [, m1, d1] = from.split('-').map(Number) as [number, number, number];
  const [y2, m2, d2] = to.split('-').map(Number) as [number, number, number];
  return `${d1}${m1 === m2 ? '' : ` de ${MONTHS[m1 - 1]}`} al ${d2} de ${MONTHS[m2 - 1]} de ${y2}`;
};

export const accountingEmailSubject = (input: Pick<AccountingEmailInput, 'period_from' | 'period_to'>): string =>
  `Relación de vacaciones para prima vacacional · ${periodLabel(input.period_from, input.period_to)}`;

const cell = (value: string, extra = ''): string =>
  `<td style="${FONT}padding:9px 10px;border-bottom:1px solid #E5EAF0;font-size:13px;line-height:1.35;color:#1F2D3D;${extra}">${value}</td>`;
const head = (value: string, extra = ''): string =>
  `<th align="left" style="${FONT}padding:9px 10px;background:#EAF1F8;font-size:11px;color:${BLUE};${extra}">${value}</th>`;

const number = (value: number | null | undefined, extra = ''): string => cell(value == null ? '—' : String(value), `text-align:right;${extra}`);

const rowsTable = (rows: AccountingRow[]): string => {
  if (rows.length === 0) {
    return `<p style="${FONT}margin:0;padding:14px;background:#F6F8FB;border-radius:8px;font-size:14px;color:#4A5B6C;">Ningún colaborador inicia su primera vacación del semestre en este periodo.</p>`;
  }
  const body = rows
    .slice(0, MAX_ROWS)
    .map(
      (row) =>
        `<tr>${cell(`<strong>${escapeHtml(row.full_name)}</strong><br><span style="font-size:11px;color:#6B7B8C;">${escapeHtml([row.employee_code, row.branch_name].filter(Boolean).join(' · '))}<br>Inicia el ${formatFormDate(row.start_date)}</span>`)}${number(row.semester_days, 'font-weight:bold;')}${number(row.authorized_days)}${number(row.requested_days)}${number(row.unrequested_days)}</tr>`,
    )
    .join('');
  const hidden = rows.length - MAX_ROWS;
  const more = hidden > 0 ? `<p style="${FONT}margin:10px 0 0;font-size:12px;color:#6B7B8C;">Y ${hidden} más en el Excel adjunto.</p>` : '';
  const note = `<p style="${FONT}margin:10px 0 0;font-size:12px;color:#6B7B8C;">Los días no incluyen los colectivos. «Solicitados» son los que Recursos Humanos aún no resuelve.</p>`;
  return `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #E5EAF0;">
    <tr>${head('Colaborador')}${['Días del semestre', 'Autorizados', 'Solicitados', 'No solicitados'].map((label) => head(label, 'text-align:right;')).join('')}</tr>${body}</table>${more}${note}`;
};

export const buildAccountingEmail = (input: AccountingEmailInput, logoSrc: string | null): string => {
  const count = input.rows.length;
  const logo = logoSrc
    ? `<img src="${logoSrc}" alt="UNILABOR" width="150" style="display:block;width:150px;height:auto;border:0;">`
    : `<strong style="${FONT}font-size:20px;color:${BLUE};">UNILABOR</strong>`;
  const message = input.message
    ? `<tr><td style="padding:0 28px 20px;"><div style="${FONT}border-left:3px solid ${BLUE};padding:4px 0 4px 14px;font-size:14px;line-height:1.5;color:#1F2D3D;">${escapeHtml(input.message).replace(/\n/g, '<br>')}</div></td></tr>`
    : '';
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F1F4F8;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F1F4F8;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#FFFFFF;border:1px solid #DDE4EC;">
  <tr><td style="padding:22px 28px;">${logo}</td></tr>
  <tr><td style="padding:22px 28px;background:${BLUE};">
    <h1 style="${FONT}margin:0;font-size:21px;line-height:1.3;color:#FFFFFF;">Relación de vacaciones para prima vacacional</h1>
    <p style="${FONT}margin:6px 0 0;font-size:15px;color:#DCE9F5;">Del ${periodLabel(input.period_from, input.period_to)}</p>
  </td></tr>
  <tr><td style="${FONT}padding:24px 28px 18px;font-size:15px;line-height:1.55;color:#1F2D3D;">
    Se adjunta el Excel con <strong>${count} ${count === 1 ? 'colaborador' : 'colaboradores'}</strong> cuya primera vacación del semestre inicia en este periodo, para el pago de la prima vacacional.
  </td></tr>
  ${message}
  <tr><td style="padding:0 28px 26px;">${rowsTable(input.rows)}</td></tr>
  <tr><td style="${FONT}padding:16px 28px;background:#F6F8FB;border-top:1px solid #E5EAF0;font-size:12px;line-height:1.5;color:#5B6B7B;">
    Enviado por ${escapeHtml(input.sender)}, Recursos Humanos, desde SafeDoc.<br>Contiene datos personales: úsalo solo para el pago de la prima vacacional.
  </td></tr>
</table></td></tr></table></body></html>`;
};
