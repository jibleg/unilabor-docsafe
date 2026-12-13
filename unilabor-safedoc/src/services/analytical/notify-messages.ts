import { SLOT_SPEC, type ClosureSlot } from './ana-reg-053.format';
import { monthNameEs } from './analytical-shared';

/**
 * Textos de los avisos por correo del modulo (funciones puras, sin BD).
 * Texto plano, como el resto de los correos de SafeDoc; cada aviso dice en que
 * pantalla del modulo se atiende.
 */

export interface MailMessage {
  subject: string;
  body: string;
}

/** Datos de un seguimiento para el texto del correo. */
export interface FollowupMailRef {
  id: number;
  analyte_name: string;
  branch_name: string;
  /** AAAA-MM */
  month: string;
  level: number | null;
  kind: 'NONCONFORMITY' | 'REVIEW';
  alert_message: string;
}

const SIGNATURE = 'Desempeño analítico (ANA-REG-053) · SafeDoc';
const KIND_LABEL: Record<FollowupMailRef['kind'], string> = {
  NONCONFORMITY: 'Ficha de incumplimiento',
  REVIEW: 'Revisión con comentario',
};

const greet = (name: string) => `Hola ${name || 'equipo'},`;
const levelText = (level: number | null) => (level ? ` · nivel ${level}` : '');
const followupLine = (f: FollowupMailRef) =>
  `• ${f.analyte_name} (${f.branch_name}, ${monthNameEs(f.month)}${levelText(f.level)}) — ${KIND_LABEL[f.kind]}: ${f.alert_message}`;
const join = (...parts: Array<string | null | false>) => parts.filter(Boolean).join('\n\n');

/** Al químico: alertas nuevas (o que volvieron a aplicar) en sus analitos. */
export const followupsOpenedMail = (name: string, items: FollowupMailRef[]): MailMessage => ({
  subject:
    items.length === 1
      ? `Seguimiento pendiente: ${items[0]!.analyte_name} ${monthNameEs(items[0]!.month)}`
      : `${items.length} seguimientos pendientes de desempeño analítico`,
  body: join(
    greet(name),
    'Al guardar la captura del mes se generaron alertas en analitos que usted tiene asignados:',
    items.map(followupLine).join('\n'),
    'Llénelos y envíelos a revisión en Desempeño analítico › Seguimiento.',
    SIGNATURE,
  ),
});

/** Al revisor: el químico envió un seguimiento. */
export const followupSubmittedMail = (name: string, f: FollowupMailRef, by: string): MailMessage => ({
  subject: `Seguimiento por revisar: ${f.analyte_name} ${monthNameEs(f.month)}`,
  body: join(
    greet(name),
    `${by} envió a revisión el siguiente seguimiento:`,
    followupLine(f),
    'Revíselo y ciérrelo, o devuélvalo con lo que falte, en Desempeño analítico › Seguimiento.',
    SIGNATURE,
  ),
});

/** Al químico: el revisor devolvió el seguimiento con una nota. */
export const followupReturnedMail = (name: string, f: FollowupMailRef, by: string, note: string): MailMessage => ({
  subject: `Seguimiento devuelto: ${f.analyte_name} ${monthNameEs(f.month)}`,
  body: join(
    greet(name),
    `${by} devolvió el seguimiento para que se complete:`,
    followupLine(f),
    `Nota del revisor: ${note}`,
    'Corríjalo y vuelva a enviarlo en Desempeño analítico › Seguimiento.',
    SIGNATURE,
  ),
});

/** A quien lo envió: el seguimiento quedó cerrado. */
export const followupClosedMail = (name: string, f: FollowupMailRef, by: string, note: string | null): MailMessage => ({
  subject: `Seguimiento cerrado: ${f.analyte_name} ${monthNameEs(f.month)}`,
  body: join(
    greet(name),
    `${by} cerró el seguimiento:`,
    followupLine(f),
    note ? `Comentario: ${note}` : null,
    SIGNATURE,
  ),
});

export interface ClosureMailRef {
  branch_name: string;
  area_name: string;
  /** AAAA-MM */
  month: string;
  version: number;
}

const closureTitle = (c: ClosureMailRef) =>
  `ANA-REG-053 ${c.area_name} · ${c.branch_name} · ${monthNameEs(c.month)}${c.version > 1 ? ` (versión ${c.version})` : ''}`;

/** A quien sigue en el orden de firmas. */
export const closureSignatureDueMail = (
  name: string,
  c: ClosureMailRef,
  signed: ClosureSlot,
  by: string,
  next: ClosureSlot,
): MailMessage => ({
  subject: `Firma pendiente (${SLOT_SPEC[next].label}): ${closureTitle(c)}`,
  body: join(
    greet(name),
    `${by} firmó «${SLOT_SPEC[signed].label}» en el registro ${closureTitle(c)}.`,
    `Sigue la firma «${SLOT_SPEC[next].label}». Revise el registro y firme en Desempeño analítico › Cierre mensual.`,
    SIGNATURE,
  ),
});

/** A quienes firmaron antes: el registro quedó aprobado y su PDF archivado. */
export const closureApprovedMail = (name: string, c: ClosureMailRef, by: string): MailMessage => ({
  subject: `Registro aprobado: ${closureTitle(c)}`,
  body: join(
    greet(name),
    `${by} aprobó el registro ${closureTitle(c)}. El PDF quedó archivado y la captura del mes, bloqueada.`,
    'Puede descargarlo en Desempeño analítico › Cierre mensual.',
    SIGNATURE,
  ),
});

/** A firmantes y químicos del área: se reabrió el registro. */
export const closureReopenedMail = (name: string, c: ClosureMailRef, by: string, reason: string): MailMessage => ({
  subject: `Registro reabierto: ${closureTitle(c)}`,
  body: join(
    greet(name),
    `${by} reabrió el registro ${closureTitle(c)}. Las firmas anteriores quedaron sin efecto y la captura del mes está desbloqueada.`,
    `Motivo: ${reason}`,
    'Cuando se corrija, el registro se vuelve a firmar en orden en Desempeño analítico › Cierre mensual.',
    SIGNATURE,
  ),
});

/** Analito con niveles por capturar en el mes. */
export interface CaptureDueRef {
  analyte_name: string;
  branch_name: string;
  captured: number;
  level_count: number;
}

/** Recordatorio mensual al químico: analitos del mes anterior sin capturar completos. */
export const captureDueMail = (name: string, month: string, items: CaptureDueRef[]): MailMessage => ({
  subject: `Captura pendiente de ${monthNameEs(month)}: ${items.length} analito(s)`,
  body: join(
    greet(name),
    `Faltan por capturar los resultados de control de ${monthNameEs(month)} de estos analitos:`,
    items
      .map((i) => `• ${i.analyte_name} (${i.branch_name}) — ${i.captured} de ${i.level_count} niveles capturados`)
      .join('\n'),
    'Captúrelos en Desempeño analítico › Captura.',
    SIGNATURE,
  ),
});

/** Resumen semanal de lo que el usuario tiene pendiente en el módulo. */
export interface DigestInput {
  /** Seguimientos abiertos de sus analitos (químico). */
  toFill: FollowupMailRef[];
  /** Seguimientos enviados esperando revisión (revisor). */
  toReview: FollowupMailRef[];
  /** Registros que esperan su firma. */
  toSign: Array<ClosureMailRef & { slot: ClosureSlot }>;
}

export const digestIsEmpty = (d: DigestInput) => !d.toFill.length && !d.toReview.length && !d.toSign.length;

export const weeklyDigestMail = (name: string, d: DigestInput): MailMessage => {
  const total = d.toFill.length + d.toReview.length + d.toSign.length;
  return {
    subject: `Pendientes de desempeño analítico: ${total}`,
    body: join(
      greet(name),
      'Este es su resumen semanal de pendientes en Desempeño analítico:',
      d.toFill.length > 0 && `Seguimientos por llenar (${d.toFill.length}):\n${d.toFill.map(followupLine).join('\n')}`,
      d.toReview.length > 0 && `Seguimientos por revisar (${d.toReview.length}):\n${d.toReview.map(followupLine).join('\n')}`,
      d.toSign.length > 0 &&
        `Registros por firmar (${d.toSign.length}):\n${d.toSign.map((c) => `• ${closureTitle(c)} — ${SLOT_SPEC[c.slot].label}`).join('\n')}`,
      SIGNATURE,
    ),
  };
};
