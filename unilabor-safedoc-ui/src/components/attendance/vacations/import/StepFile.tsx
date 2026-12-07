import { useRef, useState, type DragEvent } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Download, FileSpreadsheet, History, Loader2, UploadCloud } from 'lucide-react';
import type { VacationImportItem } from '../../../../types/vacationImport';
import { fmtDate } from '../vacationFormat';
import { ATTENDANCE, attendanceGradient } from './importUi';

interface StepFileProps {
  year: number;
  years: number[];
  onYear: (year: number) => void;
  fileName: string | null;
  loading: boolean;
  /** Mensaje si el archivo no se pudo usar (columnas faltantes, sin filas...). */
  problem: string | null;
  history: VacationImportItem[];
  onFile: (file: File) => void;
  onTemplate: () => void;
}

/** Paso 1: año de las vacaciones y archivo (arrastrar y soltar o elegir), plantilla e historial. */
export const StepFile = ({ year, years, onYear, fileName, loading, problem, history, onFile, onTemplate }: StepFileProps) => {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const reduce = useReducedMotion();

  const pick = (file: File | undefined) => {
    if (file) onFile(file);
  };
  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setOver(false);
    if (!loading) pick(event.dataTransfer.files[0]);
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_18rem]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-[var(--unilabor-neutral)]">Año</span>
          <div className="inline-flex overflow-hidden rounded-xl border border-[rgba(0,65,106,0.12)]">
            {years.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => onYear(item)}
                className={`px-4 py-1.5 text-sm font-semibold transition ${item === year ? 'text-white' : 'bg-white text-[var(--unilabor-neutral)] hover:bg-pink-50'}`}
                style={item === year ? { background: attendanceGradient } : undefined}
              >
                {item}
              </button>
            ))}
          </div>
          <button type="button" onClick={onTemplate} className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-pink-200 bg-pink-50 px-3 py-1.5 text-xs font-semibold text-pink-700 transition hover:bg-pink-100" title={`Plantilla ${year} con los colaboradores activos`} aria-label={`Descarga plantilla ${year}`}>
            <Download size={14} aria-hidden="true" /> Descarga plantilla
          </button>
        </div>

        <motion.div
          role="button"
          tabIndex={0}
          onClick={() => !loading && input.current?.click()}
          onKeyDown={(event) => (event.key === 'Enter' || event.key === ' ') && !loading && input.current?.click()}
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={drop}
          animate={{ scale: over && !reduce ? 1.015 : 1 }}
          className={`flex min-h-[15rem] cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-8 text-center transition ${
            over ? 'border-pink-500 bg-pink-50' : 'border-pink-200 bg-gradient-to-br from-pink-50/60 to-white hover:border-pink-400'
          }`}
        >
          <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(event) => {
            pick(event.target.files?.[0]);
            event.target.value = '';
          }} />
          <motion.div
            className="flex h-16 w-16 items-center justify-center rounded-2xl text-white shadow-lg"
            style={{ background: attendanceGradient, boxShadow: `0 10px 30px ${ATTENDANCE.glow}` }}
            animate={reduce ? undefined : { y: over ? -6 : [0, -4, 0] }}
            transition={over ? { duration: 0.2 } : { duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          >
            {loading ? <Loader2 size={28} className="animate-spin" aria-hidden="true" /> : <UploadCloud size={30} aria-hidden="true" />}
          </motion.div>
          <div>
            <p className="text-base font-bold text-[var(--unilabor-ink)]">{loading ? 'Revisando el archivo…' : over ? 'Suelta el archivo aquí' : 'Arrastra el Excel de vacaciones'}</p>
            <p className="text-xs text-[var(--unilabor-neutral)]">o haz clic para elegirlo · .xlsx hasta 2 MB</p>
          </div>
          {fileName ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-pink-700 shadow-sm">
              <FileSpreadsheet size={14} aria-hidden="true" /> {fileName}
            </span>
          ) : null}
        </motion.div>

        {problem ? <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{problem}</p> : null}
        <p className="text-xs text-[var(--unilabor-neutral)]">
          Columnas: Colaborador, Correo, Fecha de ingreso, Total días, Semana Santa, Ene–Jun y Jul–Dic. Regla: Total − Semana Santa = Ene–Jun + Jul–Dic.
        </p>
      </div>

      <aside className="rounded-2xl bg-[rgba(248,251,253,0.95)] p-4">
        <h3 className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold uppercase text-[var(--unilabor-neutral)]">
          <History size={13} aria-hidden="true" /> Importaciones {year}
        </h3>
        {history.length === 0 ? (
          <p className="text-xs text-[var(--unilabor-neutral)]">Sin importaciones.</p>
        ) : (
          <ul className="space-y-2">
            {history.map((item) => (
              <li key={item.id} className="rounded-xl bg-white p-2.5 text-xs shadow-sm">
                <p className="truncate font-semibold text-[var(--unilabor-ink)]" title={item.file_name}>{item.file_name}</p>
                <p className="text-[var(--unilabor-neutral)]">
                  {fmtDate(item.created_at.slice(0, 10))} · {item.imported_rows} colab. · {item.total_h1} / {item.total_h2} días
                </p>
                {item.created_by_name ? <p className="text-[var(--unilabor-neutral)]">{item.created_by_name}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
};
