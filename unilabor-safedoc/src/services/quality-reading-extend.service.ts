import { toIsoDateTime } from '../utils/date-serialization';
import { withTransaction } from '../utils/transaction';

// Sala de Lectura: "Ampliar plazo" de una lectura que aun no se firma.
//
// Calidad da N horas a partir de ahora a un lector, haya vencido o no su
// plazo. A diferencia de reasignar, se conserva la MISMA lectura: paginas
// vistas, tiempo acumulado y fecha de inicio no se pierden.
//
// Reglas:
//   - Solo lecturas pending / in_progress / read / expired. Una firmada es
//     evidencia y una cancelada ya no esta en juego.
//   - Solo en publicaciones abiertas: una cerrada pertenece a una version que
//     ya se reemplazo (o que Calidad dio por concluida).
//   - Las lecturas de Induccion NO se amplian aqui: su plazo lo gobierna la
//     inscripcion (reading_deadline_at abre el examen). RH usa "Ampliar
//     lectura" / "Reabrir lectura" en RH -> Induccion.
//   - El nuevo limite debe quedar despues del actual: ampliar nunca acorta.
//   - Si estaba vencida vuelve a read / in_progress / pending segun su avance,
//     y se limpia reminder_sent_at para que el recordatorio de <=24 h vuelva a
//     enviarse antes del nuevo vencimiento.

export interface ExtendReadingDeadlineInput {
  publicationId: number;
  readingId: number;
  hours: number;
}

export interface ExtendReadingDeadlineResult {
  reading_id: number;
  publication_id: number;
  user_id: string;
  previous_status: string;
  status: string;
  previous_deadline_at: string | null;
  new_deadline_at: string;
}

const EXTENDABLE_STATUSES = ['pending', 'in_progress', 'read', 'expired'];

const fail = (code: string, message: string): never => {
  const error = new Error(code);
  (error as any).code = code;
  (error as any).publicMessage = message;
  throw error;
};

const formatStamp = (value: Date): string =>
  value.toLocaleString('es-MX', {
    timeZone: 'America/Mexico_City',
    dateStyle: 'medium',
    timeStyle: 'short',
  });

export const extendReadingDeadline = async (
  input: ExtendReadingDeadlineInput,
): Promise<ExtendReadingDeadlineResult> =>
  withTransaction(async (client) => {
    // Bloquea la lectura: si el colaborador firma en este instante, se evalua
    // con el estado ya comprometido y no se "amplia" una lectura firmada.
    const current = await client.query(
      `SELECT a.id, a.publication_id, a.user_id, a.status, a.deadline_at,
              p.status AS publication_status,
              NOW() + make_interval(hours => $3::int) AS new_deadline_at,
              EXISTS (
                SELECT 1 FROM public.rh_induction_reading_items ri
                 WHERE ri.acknowledgement_id = a.id
              ) AS induction_linked
         FROM public.quality_reading_acknowledgements a
         INNER JOIN public.quality_reading_publications p ON p.id = a.publication_id
        WHERE a.id = $1 AND a.publication_id = $2
        FOR UPDATE OF a;`,
      [input.readingId, input.publicationId, input.hours],
    );
    if (current.rows.length === 0) {
      return fail('QUALITY_READING_NOT_FOUND', 'La lectura no existe en esta publicacion.');
    }

    const row = current.rows[0];
    const previousStatus = String(row.status);
    if (previousStatus === 'signed') {
      return fail('QUALITY_READING_ALREADY_SIGNED', 'Esta lectura ya fue firmada: no requiere mas plazo.');
    }
    if (!EXTENDABLE_STATUSES.includes(previousStatus)) {
      return fail(
        'QUALITY_READING_NOT_EXTENDABLE',
        'Esta lectura fue cancelada: para que vuelva a leer, asignala de nuevo.',
      );
    }
    if (String(row.publication_status) !== 'open') {
      return fail(
        'QUALITY_READING_CLOSED',
        'La publicacion esta cerrada (el documento se reemplazo o se dio por concluida): no se puede ampliar el plazo.',
      );
    }
    if (row.induction_linked) {
      return fail(
        'QUALITY_READING_INDUCTION_LINKED',
        'Esta lectura es parte de la Induccion: el plazo lo amplia RH desde RH > Induccion con "Ampliar lectura" o "Reabrir lectura".',
      );
    }

    const newDeadline = new Date(row.new_deadline_at);
    const previousDeadline: Date | null = row.deadline_at ? new Date(row.deadline_at) : null;
    if (previousDeadline && newDeadline.getTime() <= previousDeadline.getTime()) {
      return fail(
        'QUALITY_READING_EXTEND_SHORTER',
        `Su plazo actual vence el ${formatStamp(previousDeadline)}: con esas horas el limite no se amplia. Indica mas horas.`,
      );
    }

    const updated = await client.query(
      `UPDATE public.quality_reading_acknowledgements
          SET deadline_at = $2::timestamptz,
              status = CASE
                         WHEN status = 'expired' AND read_completed_at IS NOT NULL THEN 'read'
                         WHEN status = 'expired' AND started_at IS NOT NULL THEN 'in_progress'
                         WHEN status = 'expired' THEN 'pending'
                         ELSE status
                       END,
              reminder_sent_at = NULL,
              updated_at = NOW()
        WHERE id = $1
        RETURNING status, deadline_at;`,
      [input.readingId, newDeadline.toISOString()],
    );

    return {
      reading_id: Number(row.id),
      publication_id: Number(row.publication_id),
      user_id: String(row.user_id),
      previous_status: previousStatus,
      status: String(updated.rows[0].status),
      previous_deadline_at: previousDeadline ? toIsoDateTime(previousDeadline) : null,
      new_deadline_at: toIsoDateTime(updated.rows[0].deadline_at),
    };
  });
