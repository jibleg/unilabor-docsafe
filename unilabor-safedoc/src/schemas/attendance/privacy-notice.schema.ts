import { z } from 'zod';
import { dateString, positiveId } from './incidents.schema';

/** Dia desde el que bloquea las solicitudes; null = no bloquea. Siempre explicito. */
const enforcedFrom = dateString.nullable();

export const noticeEnforcementSchema = z.object({ enforced_from: enforcedFrom });

export const publishNoticeSchema = z.object({
  title: z.string().trim().min(5, 'Escribe el título (mínimo 5 caracteres).').max(160),
  body: z.string().trim().min(100, 'Escribe el texto completo del aviso (mínimo 100 caracteres).').max(40_000),
  enforced_from: enforcedFrom,
});

const signature = z.string().min(100, 'Traza tu firma').max(3_000_000);

export const signNoticeSchema = z.object({ notice_id: positiveId, signature });

export const grantConsentSchema = z.object({ signature });

export const withdrawConsentSchema = z.object({
  reason: z.string().trim().min(5, 'Indica el motivo (mínimo 5 caracteres).').max(500),
});
