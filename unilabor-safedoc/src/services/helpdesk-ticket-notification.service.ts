import pool from '../config/db';
import { sendEmailNotification } from './notification.service';

interface TicketNotifyRow {
  ticket_code: string;
  title: string;
  assigned_name: string | null;
  assigned_email: string | null;
  requester_name: string | null;
  requester_email: string | null;
}

const getTicketNotifyContext = async (ticketId: number): Promise<TicketNotifyRow | null> => {
  const result = await pool.query(
    `
      SELECT
        t.ticket_code, t.title,
        ae.full_name AS assigned_name, ae.email AS assigned_email,
        re.full_name AS requester_name, re.email AS requester_email
      FROM public.helpdesk_tickets t
      LEFT JOIN public.employees ae ON ae.id = t.assigned_employee_id
      LEFT JOIN public.employees re ON re.id = t.requester_employee_id
      WHERE t.id = $1
      LIMIT 1;
    `,
    [ticketId],
  );
  return result.rows[0] ?? null;
};

// Ambas notificaciones son best-effort (fire-and-forget desde las mutations,
// nunca relanzan) y se omiten en silencio si no hay correo capturado. Solo
// correo: los tickets no mandan SMS (decision RH 2026-12-04).
export const notifyTicketAssigned = async (ticketId: number): Promise<void> => {
  try {
    const row = await getTicketNotifyContext(ticketId);
    if (!row?.assigned_email) {
      return;
    }
    const emailBody =
      `Hola ${row.assigned_name ?? ''},\n` +
      `Se te asigno la solicitud de soporte ${row.ticket_code}: "${row.title}".\n` +
      `Ingresa a SafeDoc, modulo de Mesa de Ayuda, para atenderla.`;
    await sendEmailNotification(row.assigned_email, `Se te asigno la solicitud ${row.ticket_code}`, emailBody, 'HELPDESK_TICKET_ASSIGNED');
  } catch (error) {
    console.error(`No se pudo notificar la asignacion del ticket ${ticketId}:`, error);
  }
};

export const notifyTicketSolved = async (ticketId: number): Promise<void> => {
  try {
    const row = await getTicketNotifyContext(ticketId);
    if (!row?.requester_email) {
      return;
    }
    const emailBody =
      `Hola ${row.requester_name ?? ''},\n` +
      `Tu solicitud de soporte ${row.ticket_code}: "${row.title}" fue atendida.\n` +
      `Ingresa a SafeDoc, portal de autoservicio, para confirmar el funcionamiento y firmar tu conformidad.`;
    await sendEmailNotification(row.requester_email, `Tu solicitud ${row.ticket_code} fue atendida`, emailBody, 'HELPDESK_TICKET_SOLVED');
  } catch (error) {
    console.error(`No se pudo notificar la solucion del ticket ${ticketId}:`, error);
  }
};
