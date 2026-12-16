import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Save, ScanText } from 'lucide-react';
import { listCurpCandidates, saveCurpBatch, type CurpCandidate } from '../../../api/service.api-attendance-employers';
import { getApiErrorMessage } from '../../../api/service.parsers';
import { notifySuccess } from '../../../utils/notify';
import { DrawerShell } from '../schedule/DrawerShell';
import { Toggle } from '../shared/Toggle';
import { readPdfLines } from './curpPdf';
import { readCurpLines, type CurpReading } from './curpReading';
import { downloadExpedientCurp } from './expedientCurp';
import { primaryButtonClass, secondaryButtonClass } from './ui';

/** Constancias que se leen a la vez: mas no acelera y satura la conexion. */
const PARALLEL = 3;

type Outcome = CurpReading | { error: string };

interface BodyProps {
  busy: boolean;
  setBusy: (value: boolean) => void;
  onClose: () => void;
  onSaved: () => void;
}

const isReading = (outcome: Outcome | undefined): outcome is CurpReading => outcome !== undefined && 'curp' in outcome;

const readOne = async (documentId: number, fullName: string): Promise<Outcome> => {
  try {
    return readCurpLines(await readPdfLines(await downloadExpedientCurp(documentId)), fullName);
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'No se pudo leer el PDF.' };
  }
};

const BatchBody = ({ busy, setBusy, onClose, onSaved }: BodyProps) => {
  const mounted = useRef(true);
  const [candidates, setCandidates] = useState<CurpCandidate[] | null>(null);
  const [outcomes, setOutcomes] = useState<Map<number, Outcome>>(new Map());
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [phase, setPhase] = useState<'idle' | 'reading' | 'review'>('idle');
  const [error, setError] = useState('');

  useEffect(() => {
    mounted.current = true;
    listCurpCandidates()
      .then((list) => mounted.current && setCandidates(list))
      .catch((err) => mounted.current && setError(getApiErrorMessage(err, 'No se pudo cargar la lista.')));
    return () => {
      mounted.current = false;
    };
  }, []);

  const withDocument = (candidates ?? []).filter((item) => item.document_id !== null);
  const without = (candidates ?? []).length - withDocument.length;

  const start = async () => {
    setPhase('reading');
    const queue = [...withDocument];
    const worker = async () => {
      // Al cerrar el panel se deja de leer.
      for (let item = queue.shift(); item && mounted.current; item = queue.shift()) {
        const { employee_id: id, document_id: documentId, full_name: name } = item;
        const outcome = await readOne(documentId as number, name);
        if (!mounted.current) return;
        setOutcomes((current) => new Map(current).set(id, outcome));
        // Solo se propone lo que coincide con el nombre; lo demas lo activa quien revisa.
        if (isReading(outcome) && outcome.matchesName) setSelected((current) => new Set(current).add(id));
      }
    };
    await Promise.all(Array.from({ length: PARALLEL }, worker));
    if (mounted.current) setPhase('review');
  };

  const save = async () => {
    const items = [...selected].flatMap((id) => {
      const outcome = outcomes.get(id);
      return isReading(outcome) ? [{ employee_id: id, curp: outcome.curp }] : [];
    });
    setBusy(true);
    setError('');
    try {
      const { saved, failed } = await saveCurpBatch(items);
      if (saved.length > 0) {
        notifySuccess(`CURP guardada en ${saved.length} ${saved.length === 1 ? 'colaborador' : 'colaboradores'}.`);
        onSaved();
      }
      if (failed.length === 0) return onClose();
      // Quedan a la vista solo los que faltan, con su motivo.
      setCandidates((current) => (current ?? []).filter((item) => !saved.includes(item.employee_id)));
      setOutcomes((current) => {
        const next = new Map(current);
        failed.forEach((row) => next.set(row.employee_id, { error: row.message }));
        return next;
      });
      setSelected(new Set());
    } catch (err) {
      setError(getApiErrorMessage(err, 'No se pudieron guardar las CURP.'));
    } finally {
      setBusy(false);
    }
  };

  const toggle = (ids: number[], on: boolean) =>
    setSelected((current) => {
      const next = new Set(current);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });

  if (!candidates) {
    return error
      ? <p role="alert" className="text-sm text-red-800">{error}</p>
      : <p className="flex items-center gap-2 py-6 text-sm text-[var(--unilabor-neutral)]"><Loader2 size={16} className="animate-spin" /> Cargando…</p>;
  }
  if (candidates.length === 0) return <p className="py-6 text-center text-sm text-[var(--unilabor-neutral)]">Todos los colaboradores activos tienen CURP.</p>;

  if (phase === 'idle') {
    return (
      <div className="space-y-4">
        <dl className="grid grid-cols-2 gap-3 text-center">
          {[['Con constancia en RH', withDocument.length], ['Sin constancia', without]].map(([label, count]) => (
            <div key={label} className="rounded-xl border border-[rgba(15,23,42,0.1)] px-3 py-4">
              <dd className="text-2xl font-bold text-[var(--unilabor-ink)]">{count}</dd>
              <dt className="text-xs text-[var(--unilabor-neutral)]">{label}</dt>
            </div>
          ))}
        </dl>
        <p className="text-sm text-[var(--unilabor-neutral)]">Colaboradores activos sin CURP capturada. Nada se guarda hasta que lo confirmes.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className={secondaryButtonClass} onClick={onClose}>Cancelar</button>
          <button type="button" className={primaryButtonClass} disabled={withDocument.length === 0} onClick={() => void start()}>
            <ScanText size={15} aria-hidden="true" /> Leer {withDocument.length}
          </button>
        </div>
      </div>
    );
  }

  const readable = withDocument.filter((item) => isReading(outcomes.get(item.employee_id)));
  const allSelected = readable.length > 0 && readable.every((item) => selected.has(item.employee_id));
  const reading = phase === 'reading';
  // Primero lo que requiere atencion y se puede guardar, luego lo listo y al final lo que no se pudo leer.
  const rank = (item: CurpCandidate): number => {
    const outcome = outcomes.get(item.employee_id);
    if (isReading(outcome)) return outcome.matchesName ? 1 : 0;
    return item.document_id === null ? 3 : 2;
  };
  const rows = reading ? withDocument : [...candidates].sort((a, b) => rank(a) - rank(b));

  return (
    <div className="space-y-3">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-3 text-sm">
        {reading ? (
          <p role="status" className="flex items-center gap-2 text-[var(--unilabor-neutral)]">
            <Loader2 size={16} className="animate-spin" aria-hidden="true" /> Leyendo {outcomes.size} de {withDocument.length}…
          </p>
        ) : (
          <p className="text-[var(--unilabor-ink)]">{readable.length} leídas · {rows.length - readable.length} por capturar</p>
        )}
        {!reading && readable.length > 0 ? (
          <Toggle checked={allSelected} disabled={busy} onChange={(on) => toggle(readable.map((item) => item.employee_id), on)} label={`Elegir las ${readable.length}`} />
        ) : null}
      </div>
      <ul className="divide-y divide-[rgba(15,23,42,0.08)] rounded-xl border border-[rgba(15,23,42,0.1)]">
        {rows.map((item) => {
          const outcome = outcomes.get(item.employee_id);
          return (
            <li key={item.employee_id} className="flex items-center gap-3 px-3 py-2">
              <Toggle
                ariaLabel={`Guardar la CURP de ${item.full_name}`}
                checked={selected.has(item.employee_id)}
                disabled={reading || busy || !isReading(outcome)}
                onChange={(on) => toggle([item.employee_id], on)}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[var(--unilabor-ink)]" title={item.full_name}>{item.full_name}</p>
                {isReading(outcome) ? (
                  <p className={`flex items-center gap-1 text-xs ${outcome.matchesName ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {outcome.matchesName ? <CheckCircle2 size={13} aria-hidden="true" /> : <AlertTriangle size={13} aria-hidden="true" />}
                    {outcome.matchesName ? 'El nombre coincide' : 'El nombre no coincide: revisa la constancia'}
                  </p>
                ) : (
                  <p className="text-xs text-[var(--unilabor-neutral)]">{outcome?.error ?? (item.document_id === null ? 'Sin CURP en el expediente.' : 'En espera…')}</p>
                )}
              </div>
              {isReading(outcome) ? <span className="shrink-0 font-mono text-xs text-[var(--unilabor-ink)]">{outcome.curp}</span> : null}
            </li>
          );
        })}
      </ul>
      {error ? <p role="alert" className="text-sm font-medium text-red-700">{error}</p> : null}
      <div className="sticky -bottom-4 -mx-4 flex justify-end gap-2 border-t border-[rgba(15,23,42,0.08)] bg-white px-4 py-3">
        <button type="button" className={secondaryButtonClass} onClick={onClose} disabled={busy}>Cancelar</button>
        <button type="button" className={primaryButtonClass} onClick={() => void save()} disabled={reading || busy || selected.size === 0}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} aria-hidden="true" />} Guardar {selected.size}
        </button>
      </div>
    </div>
  );
};

/** Lee la CURP de las constancias del expediente de RH y guarda solo las que se confirmen. */
export const CurpBatchDrawer = ({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) => {
  const [busy, setBusy] = useState(false);
  return (
    <DrawerShell open={open} title="Leer CURP de los expedientes" onClose={onClose} busy={busy} widthClass="max-w-2xl">
      <BatchBody busy={busy} setBusy={setBusy} onClose={onClose} onSaved={onSaved} />
    </DrawerShell>
  );
};
