import { z } from 'zod';

// Sala de Lectura (Calidad). Todo endpoint de escritura valida aqui; el
// controlador ya recibe la forma correcta.

export const publishReadingSchema = z
  .object({
    document_id: z.string().uuid('El documento del SGC es obligatorio.'),
    deadline_hours: z.number().int().min(1).max(8760).optional(),
    min_seconds_per_page: z.number().int().min(1).max(120).optional(),
    instructions: z.string().trim().max(2000).nullish(),
  })
  .passthrough();

// Las tres formas de asignar acordadas con el negocio. El discriminante evita
// que llegue un `mode: 'area'` sin area, o un 'users' con la lista vacia.
export const assignReadersSchema = z
  .discriminatedUnion('mode', [
    z.object({
      mode: z.literal('users'),
      user_ids: z.array(z.string().uuid()).min(1, 'Debes seleccionar al menos un lector.'),
      deadline_hours: z.number().int().min(1).max(8760).optional(),
    }),
    z.object({
      mode: z.literal('area'),
      area: z.string().trim().min(1, 'El area es obligatoria.'),
      deadline_hours: z.number().int().min(1).max(8760).optional(),
    }),
    z.object({
      mode: z.literal('all'),
      deadline_hours: z.number().int().min(1).max(8760).optional(),
    }),
  ]);

// El progreso NO acepta segundos a proposito: si el cliente pudiera reportar
// tiempo, bastaria un POST con un numero grande para saltarse el gate. El
// servidor mide con su propio reloj.
export const readingProgressSchema = z
  .object({
    page: z.coerce.number().int().min(1, 'La pagina reportada es invalida.'),
  })
  .strict();

export const signReadingSchema = z
  .object({
    signature: z.string().min(1, 'La firma autografa es obligatoria.'),
  })
  .passthrough();

/**
 * "Ampliar plazo" de una lectura sin firmar: horas a partir de ahora
 * (1..720 = 30 dias) y motivo opcional que queda en la auditoria.
 */
export const EXTEND_READING_MAX_HOURS = 720;

const extendHoursField = z.coerce
  .number({ message: 'Las horas del nuevo plazo son obligatorias.' })
  .int('Las horas deben ser un numero entero.')
  .min(1, 'Debes dar al menos 1 hora.')
  .max(EXTEND_READING_MAX_HOURS, `Maximo ${EXTEND_READING_MAX_HOURS} horas (30 dias).`);

const extendNoteField = z
  .string()
  .trim()
  .max(500, 'El motivo no puede exceder 500 caracteres.')
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined));

export const extendReadingDeadlineSchema = z.object({
  hours: extendHoursField,
  note: extendNoteField,
});

/**
 * "Ampliar plazo" masivo de una publicacion: todas las vencidas, todas las
 * sin firmar o una seleccion de lecturas (1..500), con las mismas horas y
 * motivo que la ampliacion individual.
 */
export const BULK_EXTEND_MAX_READINGS = 500;

export const bulkExtendReadingDeadlineSchema = z.discriminatedUnion('scope', [
  z.object({ scope: z.literal('expired'), hours: extendHoursField, note: extendNoteField }),
  z.object({ scope: z.literal('unsigned'), hours: extendHoursField, note: extendNoteField }),
  z.object({
    scope: z.literal('selected'),
    reading_ids: z
      .array(z.number().int('Cada lectura debe ser un ID entero.').positive('Cada lectura debe ser un ID positivo.'), {
        message: 'Selecciona al menos una lectura.',
      })
      .min(1, 'Selecciona al menos una lectura.')
      .max(BULK_EXTEND_MAX_READINGS, `Maximo ${BULK_EXTEND_MAX_READINGS} lecturas por ampliacion.`)
      .transform((ids) => [...new Set(ids)]),
    hours: extendHoursField,
    note: extendNoteField,
  }),
]);

export const republishSchema = z
  .object({
    deadline_hours: z.number().int().min(1).max(8760).optional(),
    min_seconds_per_page: z.number().int().min(1).max(120).optional(),
    include_unsigned: z.boolean().optional(),
  })
  .passthrough();

// Tablero de la Sala de Lectura: origen de las lecturas a resumir. Inducción
// genera la mayoría; Calidad puede verlas juntas o por separado.
export const readingBoardQuerySchema = z.object({
  origin: z.enum(['all', 'quality', 'induction']).default('all'),
});

export const readingBoardUserParamsSchema = z.object({
  userId: z.string().uuid('Colaborador inválido.'),
});

/** «Ampliar plazo» de las vencidas de varios documentos a la vez (pestaña Documentos). */
export const EXTEND_DOCUMENTS_MAX = 300;

export const extendExpiredDocumentsSchema = z.object({
  publication_ids: z
    .array(z.number().int('Cada documento debe ser un ID entero.').positive('Cada documento debe ser un ID positivo.'), {
      message: 'Selecciona al menos un documento.',
    })
    .min(1, 'Selecciona al menos un documento.')
    .max(EXTEND_DOCUMENTS_MAX, `Maximo ${EXTEND_DOCUMENTS_MAX} documentos por ampliacion.`)
    .transform((ids) => [...new Set(ids)]),
  hours: extendHoursField,
  note: extendNoteField,
});
