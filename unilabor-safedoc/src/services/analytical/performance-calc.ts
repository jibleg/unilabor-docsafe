/**
 * Calculo de indicadores de desempeno analitico (ANA-REG-053 / ANA-PRC-003).
 * Funciones puras: sin BD ni redondeos (el redondeo es de presentacion).
 *
 * Por nivel:   sesgo % = (media - media grupo) / media grupo * 100
 *              ICV = CV / CVp     IS = |sesgo| / Sp
 *              ET  = |sesgo| + 1.65 * CV     IET = ET / ETp
 *              sigma = (ETp - |sesgo|) / CV     ESc = sigma - 1.65
 * Unificado:   CV y sesgo = raiz de la media de los cuadrados de los niveles
 *              (asi lo calcula el registro en uso); ET, sigma e indices igual.
 * Conclusion:  indice <= 1 -> «A», si no «R». El dictamen del analito sale del
 *              unificado (decision de Procedimientos Analiticos, 11-dic-2026);
 *              un nivel que no cumpla genera alerta, no cambia el dictamen.
 * Sigma < 4:   solo endurece las reglas de control (no reprueba).
 * Reglas:      salen de la sigma unificada con la tabla de la version vigente
 *              del ANA-PRC-003 (catalogo westgard_policies). Un nivel con sigma
 *              < 4 genera alerta con la regla que le tocaria por si solo.
 * Umbrales:    sigma se compara redondeada a 2 decimales (como se ve en el
 *              registro), para reglas, etiqueta y alertas.
 */

export type Conclusion = 'A' | 'R';

export interface LevelInput {
  level: number;
  cv: number;
  mean: number;
  group_mean: number;
}

export interface LimitValues {
  allowable_cv: number | null;
  allowable_bias: number | null;
  allowable_te: number;
}

export interface Indicators {
  cv: number;
  bias: number;
  te: number;
  sigma: number;
  esc: number;
  cv_index: number | null;
  bias_index: number | null;
  te_index: number;
  cv_conclusion: Conclusion | null;
  bias_conclusion: Conclusion | null;
  te_conclusion: Conclusion;
}

export interface LevelResult extends Indicators {
  level: number;
}

export interface WestgardRule {
  rules: string;
  n: number;
  r: number;
}

/** Renglon de la tabla sigma -> reglas; `min_sigma` null = por debajo de todos los umbrales. */
export interface WestgardTier extends WestgardRule {
  min_sigma: number | null;
}

export type SigmaLabel = 'Excelente' | 'Muy bueno' | 'Bueno' | 'Pobre' | 'Inaceptable';

export type AlertCode = 'LEVEL_OUT' | 'SIGMA_BELOW_4' | 'LEVEL_SIGMA_BELOW_4' | 'RULE_CHANGED' | 'TREND';

export type IndexCode = 'ICV' | 'IS' | 'IET';

/** Detalle de una tendencia: indices que la forman y meses (AAAA-MM) con su valor. */
export interface TrendDetail {
  indices: IndexCode[];
  months: string[];
  values: Partial<Record<IndexCode, number[]>>;
  threshold: number;
}

export interface PerformanceAlert {
  code: AlertCode;
  level: number | null;
  message: string;
  /** Regla que le corresponderia al nivel por si solo (LEVEL_SIGMA_BELOW_4). */
  westgard?: WestgardRule;
  /** Indices y meses que forman la tendencia (TREND). */
  trend?: TrendDetail;
}

export interface AnalytePerformance {
  levels: LevelResult[];
  unified: Indicators;
  verdict: Conclusion;
  sigma_label: SigmaLabel;
  westgard: WestgardRule;
  alerts: PerformanceAlert[];
}

export const MIN_ACCEPTABLE_SIGMA = 4;
const Z = 1.65;

const conclude = (index: number | null): Conclusion | null => (index === null ? null : index > 1 ? 'R' : 'A');
const ratio = (value: number, limit: number | null): number | null => (limit && limit > 0 ? value / limit : null);
const rms = (values: number[]): number => Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length);

/** Sesgo porcentual con signo. */
export const biasPercent = (mean: number, groupMean: number): number => ((mean - groupMean) / groupMean) * 100;

/** Indicadores a partir de CV y sesgo (con signo o absoluto). */
export const indicatorsFrom = (cv: number, bias: number, limits: LimitValues): Indicators => {
  const absBias = Math.abs(bias);
  const te = absBias + Z * cv;
  const sigma = (limits.allowable_te - absBias) / cv;
  const cvIndex = ratio(cv, limits.allowable_cv);
  const biasIndex = ratio(absBias, limits.allowable_bias);
  const teIndex = te / limits.allowable_te;
  return {
    cv,
    bias,
    te,
    sigma,
    esc: sigma - Z,
    cv_index: cvIndex,
    bias_index: biasIndex,
    te_index: teIndex,
    cv_conclusion: conclude(cvIndex),
    bias_conclusion: conclude(biasIndex),
    te_conclusion: conclude(teIndex)!,
  };
};

export const computeLevel = (input: LevelInput, limits: LimitValues): LevelResult => ({
  level: input.level,
  ...indicatorsFrom(input.cv, biasPercent(input.mean, input.group_mean), limits),
});

/** Sigma redondeada a 2 decimales: la que se compara contra los umbrales. */
export const roundSigma = (sigma: number): number => Math.round((sigma + Number.EPSILON) * 100) / 100;

/** Etiqueta del registro en uso (columna «Conclusion six sigma»). */
export const sigmaLabel = (sigma: number): SigmaLabel => {
  const s = roundSigma(sigma);
  return s > 6 ? 'Excelente' : s > 5 ? 'Muy bueno' : s > 4 ? 'Bueno' : s > 3 ? 'Pobre' : 'Inaceptable';
};

/** Reglas de control segun sigma con la tabla de una version (ya filtrada por numero de niveles). */
export const westgardFor = (sigma: number, tiers: WestgardTier[]): WestgardRule => {
  const s = roundSigma(sigma);
  const ordered = [...tiers].sort((a, b) => (b.min_sigma ?? -Infinity) - (a.min_sigma ?? -Infinity));
  const tier = ordered.find((t) => t.min_sigma === null || s >= t.min_sigma);
  if (!tier) throw new Error('westgardFor: la tabla no cubre sigma ' + s);
  return { rules: tier.rules, n: tier.n, r: tier.r };
};

export const formatRule = (rule: WestgardRule): string => `${rule.rules} (N${rule.n} R${rule.r})`;

const isOut = (i: Indicators) => [i.cv_conclusion, i.bias_conclusion, i.te_conclusion].includes('R');

const outDetail = (i: Indicators): string =>
  [i.cv_conclusion === 'R' && 'CV', i.bias_conclusion === 'R' && 'sesgo', i.te_conclusion === 'R' && 'ET']
    .filter(Boolean)
    .join(', ');

/**
 * Evalua un analito con todos sus niveles capturados. Requiere al menos un nivel;
 * con niveles faltantes el unificado se calcula con los presentes (la UI avisa).
 */
export const computeAnalyte = (levels: LevelInput[], limits: LimitValues, tiers: WestgardTier[]): AnalytePerformance => {
  if (!levels.length) throw new Error('computeAnalyte: sin niveles');
  const results = [...levels].sort((a, b) => a.level - b.level).map((input) => computeLevel(input, limits));
  const unified = indicatorsFrom(
    rms(results.map((r) => r.cv)),
    rms(results.map((r) => r.bias)),
    limits,
  );
  const verdict: Conclusion = isOut(unified) ? 'R' : 'A';
  const westgard = westgardFor(unified.sigma, tiers);

  const alerts: PerformanceAlert[] = [];
  for (const level of results) {
    if (isOut(level)) {
      alerts.push({ code: 'LEVEL_OUT', level: level.level, message: `Nivel ${level.level} fuera de criterio (${outDetail(level)}).` });
    }
    if (roundSigma(level.sigma) < MIN_ACCEPTABLE_SIGMA) {
      const own = westgardFor(level.sigma, tiers);
      alerts.push({
        code: 'LEVEL_SIGMA_BELOW_4',
        level: level.level,
        westgard: own,
        message:
          `Nivel ${level.level} con sigma ${level.sigma.toFixed(2)}, menor a ${MIN_ACCEPTABLE_SIGMA}: por sí solo requeriría ${formatRule(own)}.` +
          (own.rules === westgard.rules ? '' : ' El control se configura con la regla del unificado; vigile este nivel.'),
      });
    }
  }
  if (roundSigma(unified.sigma) < MIN_ACCEPTABLE_SIGMA) {
    alerts.push({
      code: 'SIGMA_BELOW_4',
      level: null,
      message: `Sigma unificado ${unified.sigma.toFixed(2)}, menor a ${MIN_ACCEPTABLE_SIGMA}: aplicar reglas de control más estrictas.`,
    });
  }

  return {
    levels: results,
    unified,
    verdict,
    sigma_label: sigmaLabel(unified.sigma),
    westgard,
    alerts,
  };
};
