import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, ClipboardCheck, FileSpreadsheet, ListChecks, Rocket, TableProperties } from 'lucide-react';
import { applyVacationImport, listVacationImports, previewVacationImport, VACATION_PATHS } from '../../../../api/service.api-vacations';
import { downloadAttendanceFile } from '../../../../api/service.api-attendance-common';
import { getApiErrorMessage } from '../../../../api/service.parsers';
import type { ImportColumn, VacationImportItem, VacationImportPreview } from '../../../../types/vacationImport';
import { notifyError, notifySuccess } from '../../../../utils/notify';
import { cardClass } from '../../employees/ui';
import { ImportStepper, type WizardStep } from './ImportStepper';
import { buildPayload, buildPlan, type Decisions, type RowDecision } from './importPlan';
import { attendanceGradient, gradientButtonClass } from './importUi';
import { StepContent } from './StepContent';
import { StepFile } from './StepFile';
import { StepObservations } from './StepObservations';
import { StepRun, type RunState } from './StepRun';
import { StepSummary } from './StepSummary';

const STEPS: WizardStep[] = [
  { label: 'Archivo', icon: FileSpreadsheet },
  { label: 'Contenido', icon: TableProperties },
  { label: 'Observaciones', icon: ListChecks },
  { label: 'Resumen', icon: ClipboardCheck },
  { label: 'Importar', icon: Rocket },
];

const COLUMN_NAMES: Record<ImportColumn, string> = {
  name: 'Colaborador', email: 'Correo', hire_date: 'Fecha de ingreso', total: 'Total días', holy_week: 'Semana Santa', h1: 'Ene–Jun', h2: 'Jul–Dic',
};

interface ImportWizardProps {
  /** Año propuesto (el del semestre elegido en el tablero). */
  defaultYear: number;
  currentYear: number;
  onImported: () => void;
  onSeeEmployees: () => void;
}

/**
 * Asistente para importar el Excel de vacaciones: archivo → contenido →
 * observaciones → resumen → importar. Fija el libre de cada semestre de los
 * colaboradores del archivo en una sola transaccion.
 */
export const ImportWizard = ({ defaultYear, currentYear, onImported, onSeeEmployees }: ImportWizardProps) => {
  const reduce = useReducedMotion();
  const years = [currentYear, currentYear + 1];
  const [year, setYear] = useState(years.includes(defaultYear) ? defaultYear : currentYear + 1);
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [fileName, setFileName] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<VacationImportPreview | null>(null);
  const [decisions, setDecisions] = useState<Decisions>({});
  const [history, setHistory] = useState<VacationImportItem[]>([]);
  const [run, setRun] = useState<RunState>({ status: 'idle' });

  const loadHistory = useCallback((target: number) => {
    void listVacationImports(target).then(setHistory).catch(() => setHistory([]));
  }, []);
  useEffect(() => loadHistory(year), [year, loadHistory]);

  const plan = useMemo(() => buildPlan(preview?.rows ?? [], decisions), [preview, decisions]);
  const problem = !preview
    ? null
    : preview.missing_columns.length > 0
      ? `Al archivo le faltan columnas: ${preview.missing_columns.map((column) => COLUMN_NAMES[column]).join(', ')}.`
      : preview.rows.length === 0
        ? 'El archivo no trae filas de colaboradores.'
        : null;

  const go = (next: number) => {
    setDirection(next > step ? 1 : -1);
    setStep(next);
  };

  const changeYear = (next: number) => {
    setYear(next);
    setPreview(null);
    setFileName(null);
    setDecisions({});
  };

  const loadFile = async (file: File) => {
    if (!/\.xlsx$/i.test(file.name)) {
      notifyError('El archivo debe ser un libro de Excel (.xlsx).');
      return;
    }
    setLoading(true);
    setFileName(file.name);
    try {
      const result = await previewVacationImport(file, year);
      setPreview(result);
      setDecisions({});
      setRun({ status: 'idle' });
      if (result.missing_columns.length === 0 && result.rows.length > 0) go(1);
    } catch (err) {
      setPreview(null);
      notifyError(getApiErrorMessage(err, 'No se pudo revisar el archivo.'));
    } finally {
      setLoading(false);
    }
  };

  const decide = (rowNumber: number, decision: RowDecision | null) =>
    setDecisions((current) => {
      const copy = { ...current };
      if (decision) copy[rowNumber] = decision;
      else delete copy[rowNumber];
      return copy;
    });

  const execute = async () => {
    if (!preview) return;
    setRun({ status: 'running' });
    try {
      const [result] = await Promise.all([applyVacationImport(buildPayload(preview, plan, decisions)), new Promise((resolve) => setTimeout(resolve, 1200))]);
      setRun({ status: 'done', result });
      notifySuccess(`Vacaciones ${result.year} importadas: ${result.imported} colaboradores.`);
      loadHistory(year);
      onImported();
    } catch (err) {
      setRun({ status: 'failed', message: getApiErrorMessage(err, 'No se pudo importar.') });
    }
  };

  const restart = () => {
    setPreview(null);
    setFileName(null);
    setDecisions({});
    setRun({ status: 'idle' });
    go(0);
  };

  const locked = run.status === 'running' || run.status === 'done';
  const canNext = [
    Boolean(preview) && !problem,
    true,
    plan.pending.length === 0 && plan.toImport.length > 0,
    plan.toImport.length > 0,
    false,
  ][step];
  const nextHint =
    step === 2 && plan.pending.length > 0
      ? `Resuelve ${plan.pending.length} fila(s): excluye las que tienen error y acepta (con motivo) o excluye las que no cuadran.`
      : step === 2 && plan.toImport.length === 0
        ? 'No queda ninguna fila para importar.'
        : undefined;

  return (
    <div className={`${cardClass} space-y-5 overflow-hidden`}>
      <div className="-mx-5 -mt-5 px-5 pb-3 pt-4 text-white" style={{ background: attendanceGradient }}>
        <h2 className="text-lg font-black">Importar vacaciones {year}</h2>
        <p className="text-xs opacity-90">Días por colaborador y su reparto Ene–Jun / Jul–Dic desde el Excel de RH.</p>
      </div>

      <ImportStepper steps={STEPS} current={step} canGoTo={(index) => !locked && index < step} onGo={go} />

      <div className="relative min-h-[22rem]">
        <AnimatePresence mode="wait" custom={direction} initial={false}>
          <motion.div
            key={step}
            custom={direction}
            initial={reduce ? { opacity: 0 } : { opacity: 0, x: direction * 40 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, x: direction * -40 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
          >
            {step === 0 ? (
              <StepFile
                year={year}
                years={years}
                onYear={changeYear}
                fileName={fileName}
                loading={loading}
                problem={problem}
                history={history}
                onFile={(file) => void loadFile(file)}
                onTemplate={() => void downloadAttendanceFile(VACATION_PATHS.importTemplate, { year }, `Vacaciones-UNILABOR-${year}-Plantilla.xlsx`).catch((err) => notifyError(getApiErrorMessage(err, 'No se pudo descargar la plantilla.')))}
              />
            ) : null}
            {step === 1 && preview ? <StepContent preview={preview} /> : null}
            {step === 2 && preview ? <StepObservations rows={preview.rows} decisions={decisions} onDecide={decide} onReload={() => go(0)} /> : null}
            {step === 3 && preview ? <StepSummary preview={preview} plan={plan} decisions={decisions} /> : null}
            {step === 4 && preview ? (
              <StepRun
                state={run}
                count={plan.toImport.length}
                needsCalc={preview.context.semesters.some((semester) => !semester.calculated)}
                onRun={() => void execute()}
                onRestart={restart}
                onSeeEmployees={onSeeEmployees}
              />
            ) : null}
          </motion.div>
        </AnimatePresence>
      </div>

      {step < 4 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[rgba(0,65,106,0.06)] pt-4">
          <button type="button" disabled={step === 0} onClick={() => go(step - 1)} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-[var(--unilabor-neutral)] transition hover:bg-slate-100 disabled:invisible">
            <ArrowLeft size={16} aria-hidden="true" /> Atrás
          </button>
          {nextHint ? <p className="flex-1 text-right text-xs font-semibold text-amber-700">{nextHint}</p> : null}
          <button type="button" disabled={!canNext} onClick={() => go(step + 1)} className={gradientButtonClass} style={{ background: attendanceGradient }}>
            {step === 3 ? 'Continuar a importar' : 'Siguiente'} <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
      ) : run.status === 'idle' || run.status === 'failed' ? (
        <div className="border-t border-[rgba(0,65,106,0.06)] pt-4">
          <button type="button" onClick={() => go(3)} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold text-[var(--unilabor-neutral)] hover:bg-slate-100">
            <ArrowLeft size={16} aria-hidden="true" /> Atrás
          </button>
        </div>
      ) : null}
    </div>
  );
};
