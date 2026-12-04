import { Loader2, RefreshCw, Send } from 'lucide-react';
import type { RepublishCandidate } from '../../../types/models';
import { qCard, rise } from '../ui/qualityStyles';

interface RepublishCandidatesPanelProps {
  candidates: RepublishCandidate[];
  /** Total sin paginar (para distinguir "no hay" de "página vacía"). */
  total: number;
  republishingId: number | null;
  onRepublish: (candidate: RepublishCandidate) => void;
}

/** Documentos reemplazados en el SGC cuya versión nueva aún no se publica a lectura. */
export const RepublishCandidatesPanel = ({ candidates, total, republishingId, onRepublish }: RepublishCandidatesPanelProps) => (
  <section className={`${qCard} myv-rise relative overflow-hidden px-5 py-4`}>
    {/* Franja ámbar: aviso de acción pendiente sin romper el vidrio del módulo. */}
    <span className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-amber-400 to-amber-600" aria-hidden />
    <div className="flex items-center gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-600/15">
        <RefreshCw size={16} />
      </span>
      <div className="min-w-0">
        <h2 className="text-sm font-semibold tracking-tight text-slate-900">Documentos con versión nueva sin publicar</h2>
        <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
          El documento fue reemplazado en el SGC y su lectura anterior se cerró sola. Quienes ya firmaron conservan su constancia; publica la
          nueva ronda si deben leer la versión vigente.
        </p>
      </div>
    </div>
    {total === 0 ? (
      <p className="mt-3 rounded-xl bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-500 ring-1 ring-slate-900/[0.04]">
        No hay documentos con versión nueva pendiente de publicar.
      </p>
    ) : (
      <ul className="mt-3 space-y-2">
        {candidates.map((candidate, index) => {
          const publishing = republishingId === candidate.publication_id;
          return (
            <li
              key={candidate.publication_id}
              className="myv-rise group flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/70 bg-white/80 px-4 py-2.5 transition duration-200 hover:-translate-y-0.5 hover:border-amber-200 hover:bg-amber-50/40"
              style={rise(Math.min(index, 12), 80, 50)}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900">{candidate.new_title}</p>
                <p className="truncate text-xs text-slate-500">
                  Reemplaza a "{candidate.previous_title}" · {candidate.signed_readers} firmaron la versión anterior
                </p>
              </div>
              <button
                type="button"
                disabled={publishing}
                onClick={() => onRepublish(candidate)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-medium text-white shadow-sm shadow-amber-500/25 transition hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {publishing ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                {publishing ? 'Publicando…' : 'Publicar nueva ronda'}
              </button>
            </li>
          );
        })}
      </ul>
    )}
  </section>
);
