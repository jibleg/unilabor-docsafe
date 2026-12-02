// Reglas puras de "Ampliar plazo" en la Sala de Lectura (sin BD), compartidas
// por la ampliacion individual y la masiva para que ambas decidan igual.
//
//   - Solo lecturas pending / in_progress / read / expired. Una firmada es
//     evidencia y una cancelada ya no esta en juego.
//   - Las lecturas de Induccion NO se amplian aqui: su plazo lo gobierna la
//     inscripcion. RH usa "Ampliar lectura" / "Reabrir lectura".
//   - Si el colaborador ya tiene OTRA lectura activa en la publicacion (se le
//     reasigno tras vencer), la vencida no se reactiva: el indice unico
//     ux_qra_active admite una sola activa por (publicacion, usuario). Se
//     amplia la activa.
//   - El nuevo limite debe quedar despues del actual: ampliar nunca acorta.
//   - En un lote, a lo sumo una lectura por colaborador queda activa: si trae
//     dos vencidas del mismo usuario se amplia la mas reciente.

export type ExtendSkipCode =
  | 'NOT_FOUND'
  | 'SIGNED'
  | 'CANCELLED'
  | 'INDUCTION_LINKED'
  | 'HAS_ACTIVE'
  | 'DUPLICATE_USER'
  | 'NOT_LATER'
  | 'CLOSED';

export const EXTENDABLE_STATUSES = ['pending', 'in_progress', 'read', 'expired'];
export const ACTIVE_STATUSES = ['pending', 'in_progress', 'read'];

export interface ExtendCandidate {
  reading_id: number;
  /** Solo en la ampliacion por colaborador, que cruza publicaciones. */
  publication_id?: number;
  user_id: string;
  user_name: string;
  status: string;
  deadline_at: Date | null;
  induction_linked: boolean;
  /** Otra lectura del mismo usuario en la publicacion en pending/in_progress/read. */
  has_other_active: boolean;
  other_active_deadline_at: Date | null;
}

export interface ExtendSkip {
  reading_id: number;
  user_id: string | null;
  user_name: string;
  reason_code: ExtendSkipCode;
  reason: string;
}

export interface ExtendPlan {
  eligible: ExtendCandidate[];
  skipped: ExtendSkip[];
}

export const formatStamp = (value: Date): string =>
  value.toLocaleString('es-MX', {
    timeZone: 'America/Mexico_City',
    dateStyle: 'medium',
    timeStyle: 'short',
  });

/** Motivo legible de una omision (o del rechazo, en la ampliacion individual). */
export const describeSkip = (code: ExtendSkipCode, candidate?: ExtendCandidate): string => {
  switch (code) {
    case 'NOT_FOUND':
      return 'La lectura no pertenece a esta publicación.';
    case 'SIGNED':
      return 'Ya firmó: no requiere más plazo.';
    case 'CANCELLED':
      return 'La lectura fue cancelada: para que vuelva a leer, asígnala de nuevo.';
    case 'INDUCTION_LINKED':
      return 'Es parte de la Inducción: el plazo lo amplía RH desde RH › Inducción («Ampliar lectura» o «Reabrir lectura»).';
    case 'HAS_ACTIVE':
      return candidate?.other_active_deadline_at
        ? `Ya tiene otra lectura activa en esta publicación (vence el ${formatStamp(candidate.other_active_deadline_at)}): amplía esa.`
        : 'Ya tiene otra lectura activa en esta publicación: amplía esa.';
    case 'DUPLICATE_USER':
      return 'Tiene otra lectura sin firmar más reciente en esta publicación: se amplía esa.';
    case 'NOT_LATER':
      return candidate?.deadline_at
        ? `Su plazo actual vence el ${formatStamp(candidate.deadline_at)}: con esas horas el límite no se amplía.`
        : 'Con esas horas el límite no se amplía.';
    case 'CLOSED':
      return 'La publicación está cerrada (el documento se reemplazó o se dio por concluida): no se amplía.';
    default:
      return 'No se puede ampliar.';
  }
};

/** Primer motivo por el que una lectura NO se puede ampliar, o null si se puede. */
export const evaluateCandidate = (candidate: ExtendCandidate, newDeadline: Date): ExtendSkipCode | null => {
  if (candidate.status === 'signed') return 'SIGNED';
  if (!EXTENDABLE_STATUSES.includes(candidate.status)) return 'CANCELLED';
  if (candidate.induction_linked) return 'INDUCTION_LINKED';
  if (candidate.has_other_active) return 'HAS_ACTIVE';
  if (candidate.deadline_at && newDeadline.getTime() <= candidate.deadline_at.getTime()) return 'NOT_LATER';
  return null;
};

export const skipOf = (candidate: ExtendCandidate, code: ExtendSkipCode): ExtendSkip => ({
  reading_id: candidate.reading_id,
  user_id: candidate.user_id,
  user_name: candidate.user_name,
  reason_code: code,
  reason: describeSkip(code, candidate),
});

/**
 * Decide que lecturas se amplian y cuales se omiten (con motivo).
 * `requestedIds` (seleccion explicita) marca como NOT_FOUND los ids que no
 * aparecieron en la publicacion.
 */
export const planExtension = (
  candidates: ExtendCandidate[],
  newDeadline: Date,
  requestedIds?: number[],
): ExtendPlan => {
  const skipped: ExtendSkip[] = [];
  const found = new Set(candidates.map((candidate) => candidate.reading_id));
  for (const id of requestedIds ?? []) {
    if (!found.has(id)) {
      skipped.push({ reading_id: id, user_id: null, user_name: '', reason_code: 'NOT_FOUND', reason: describeSkip('NOT_FOUND') });
    }
  }

  const passing: ExtendCandidate[] = [];
  for (const candidate of candidates) {
    const code = evaluateCandidate(candidate, newDeadline);
    if (code) {
      skipped.push(skipOf(candidate, code));
    } else {
      passing.push(candidate);
    }
  }

  // Una sola por usuario: la activa si la hay; si no, la de mayor id.
  const keepByUser = new Map<string, ExtendCandidate>();
  for (const candidate of passing) {
    const kept = keepByUser.get(candidate.user_id);
    const rank = (item: ExtendCandidate) => (ACTIVE_STATUSES.includes(item.status) ? 1 : 0);
    if (
      !kept ||
      rank(candidate) > rank(kept) ||
      (rank(candidate) === rank(kept) && candidate.reading_id > kept.reading_id)
    ) {
      keepByUser.set(candidate.user_id, candidate);
    }
  }

  const eligible: ExtendCandidate[] = [];
  for (const candidate of passing) {
    if (keepByUser.get(candidate.user_id) === candidate) {
      eligible.push(candidate);
    } else {
      skipped.push(skipOf(candidate, 'DUPLICATE_USER'));
    }
  }

  return { eligible, skipped };
};
