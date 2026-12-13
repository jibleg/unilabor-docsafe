import { readFileSync } from 'fs';
import { join } from 'path';
import {
  computeAnalyte,
  formatRule,
  roundSigma,
  type AnalytePerformance,
  type LimitValues,
  type WestgardTier,
} from '../../services/analytical/performance-calc';

/**
 * Parte pura de la importacion del historico ANA-REG-053 (sin BD): lee el JSON
 * versionado, evalua cada analito-mes y lo compara con lo registrado en el Excel.
 */

export interface HistoryAnalyte {
  excel_name: string;
  name: string;
  excel_source: string;
  /** Nombre en analytical.spec_sources */
  source: string;
  allowable_cv: number;
  allowable_bias: number;
  allowable_te: number;
}

export interface HistoryLevel {
  analyte: string;
  level: number;
  cv: number;
  mean: number;
  group_mean: number;
}

export interface HistoryMonth {
  /** AAAA-MM */
  month: string;
  excel_sheet: string;
  levels: HistoryLevel[];
  /** Lo que el Excel trae en la hoja «UNIFICADO»: sigma y reglas escritas a mano. */
  recorded: Record<string, { sigma: number; rules: string }>;
}

export interface HistoryFile {
  description: string;
  source_file: string;
  branch_name: string;
  area_name: string;
  level_count: number;
  /** AAAA-MM */
  limits_valid_from: string;
  analytes: HistoryAnalyte[];
  months: HistoryMonth[];
}

export const HISTORY_FILE = join(__dirname, '..', '..', 'assets', 'analytical', 'ana-reg-053-cide-jun-nov-2026.json');

export const loadHistory = (path = HISTORY_FILE): HistoryFile => JSON.parse(readFileSync(path, 'utf8')) as HistoryFile;

/** Nota de origen de la media (respuesta de Procedimientos Analiticos, 11-dic-2026). */
export const ORIGIN_NOTE =
  'Importado del ANA-REG-053 CIDE «Corregido». Origen de la media: grupo par de Unity del mes, o acumulado de 6 meses si el mes tuvo menos de 100 datos (Procedimientos Analíticos, 11-dic-2026); el Excel no registra cuál aplicó.';

/** «13S / 22S / R4S» y «13s / 22s / R4s» son la misma regla; solo cuenta el contenido. */
export const sameRules = (recorded: string, system: string): boolean =>
  recorded.replace(/\s+/g, '').toUpperCase() === system.replace(/\s+/g, '').toUpperCase();

export const limitsOf = (analyte: HistoryAnalyte): LimitValues => ({
  allowable_cv: analyte.allowable_cv,
  allowable_bias: analyte.allowable_bias,
  allowable_te: analyte.allowable_te,
});

export interface MonthEvaluation {
  month: string;
  analyte: HistoryAnalyte;
  levels: HistoryLevel[];
  performance: AnalytePerformance;
  recorded: { sigma: number; rules: string } | null;
  sigmaMatches: boolean;
  rulesMatch: boolean;
  /** Nota que se guarda en cada nivel del analito-mes. */
  note: string;
}

/** Evalua un analito en un mes con la tabla de reglas vigente y lo compara con el Excel. */
export const evaluateMonth = (
  month: HistoryMonth,
  analyte: HistoryAnalyte,
  tiers: WestgardTier[],
): MonthEvaluation => {
  const levels = month.levels.filter((level) => level.analyte === analyte.excel_name);
  const performance = computeAnalyte(levels, limitsOf(analyte), tiers);
  const recorded = month.recorded[analyte.excel_name] ?? null;
  const sigmaMatches = recorded !== null && roundSigma(recorded.sigma) === roundSigma(performance.unified.sigma);
  const rulesMatch = recorded !== null && sameRules(recorded.rules, performance.westgard.rules);
  const note =
    recorded && !rulesMatch
      ? `${ORIGIN_NOTE} Regla escrita en el Excel: «${recorded.rules}»; con sigma unificada ${performance.unified.sigma.toFixed(2)} corresponde ${formatRule(performance.westgard)}.`
      : ORIGIN_NOTE;
  return { month: month.month, analyte, levels, performance, recorded, sigmaMatches, rulesMatch, note };
};
