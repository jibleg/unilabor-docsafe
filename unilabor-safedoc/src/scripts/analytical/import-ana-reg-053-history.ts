/**
 * Importa el historico del ANA-REG-053 de CIDE (Quimica Clinica, jun-nov 2026)
 * desde `assets/analytical/ana-reg-053-cide-jun-nov-2026.json`, extraido del
 * archivo «CIDE Corregido». Etapa 3 del modulo Desempeno analitico.
 *
 * Corre por linea de comandos contra la BD del `.env`. Todo va en UNA
 * transaccion: sin `--apply` hace ROLLBACK al final (prueba sin escribir).
 *
 *   npx ts-node src/scripts/analytical/import-ana-reg-053-history.ts --user <correo>            # prueba
 *   npx ts-node src/scripts/analytical/import-ana-reg-053-history.ts --user <correo> --apply    # escribe
 *   --file <ruta.json> usa otro archivo con el mismo formato (por omision, el de assets).
 *     Hematologia de CIDE (jun, jul, ago y nov 2026; sep y oct sin datos por equipo fuera de servicio):
 *     --file dist/assets/analytical/ana-reg-053-cide-hematologia-2026.json
 *   (en produccion: node dist/scripts/analytical/import-ana-reg-053-history.js ...)
 *
 * Al aplicar, tambien crea los seguimientos (etapa 4) de las alertas de esos meses.
 * Reglas:
 *  - Solo se cargan los datos por nivel (CV, media, media del grupo); el sistema recalcula lo demas.
 *  - Origen de la media = PEER_UNRECORDED (no consta si fue el mes o el acumulado de 6 meses).
 *  - Idempotente: lo que ya existe igual se omite; si existe DISTINTO se aborta todo
 *    (es evidencia: nunca se sobrescribe ni se borra).
 *  - Analitos, asignacion a CIDE y limites se crean si faltan; si existen se reutilizan
 *    solo cuando coinciden.
 */
import type { PoolClient } from 'pg';
import pool from '../../config/db';
import { auditAnalytical, monthToDate } from '../../services/analytical/analytical-shared';
import { syncFollowups } from '../../services/analytical/followup-sync.service';
import { findPolicyForMonth, tiersFor } from '../../services/analytical/westgard.service';
import {
  evaluateMonth,
  loadHistory,
  type HistoryAnalyte,
  type HistoryFile,
  type MonthEvaluation,
} from './ana-reg-053-history';

class ImportAbort extends Error {}
const abort = (message: string): never => {
  throw new ImportAbort(message);
};

const parseArgs = (argv: string[]) => {
  const args = { user: '', apply: false, file: '' };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--user') args.user = argv[(i += 1)] ?? '';
    else if (argv[i] === '--apply') args.apply = true;
    else if (argv[i] === '--file') args.file = argv[(i += 1)] ?? '';
  }
  return args;
};

const one = async <T>(client: PoolClient, sql: string, params: unknown[], what: string): Promise<T> => {
  const { rows } = await client.query(sql, params);
  if (rows.length !== 1) abort(`${what}: se esperaba 1 resultado y hubo ${rows.length}.`);
  return rows[0] as T;
};

const sameNumber = (a: unknown, b: number) => a !== null && Math.abs(Number(a) - b) < 1e-9;

interface Counters {
  analytes_created: number;
  assignments_created: number;
  limits_created: number;
  levels_created: number;
  levels_already_loaded: number;
}

const ensureAnalyte = async (
  client: PoolClient,
  analyte: HistoryAnalyte,
  ids: { areaId: number; userId: string },
  history: HistoryFile,
  c: Counters,
) => {
  const { areaId, userId } = ids;
  const { rows } = await client.query<{ id: number; area_id: number; level_count: number }>(
    `SELECT id::int AS id, area_id::int AS area_id, level_count::int AS level_count
       FROM analytical.analytes WHERE public.f_unaccent(name) = public.f_unaccent($1)`,
    [analyte.name],
  );
  if (rows.length) {
    const found = rows[0]!;
    if (found.area_id !== areaId || found.level_count !== history.level_count) {
      abort(`El analito «${analyte.name}» ya existe con otra área o con ${found.level_count} niveles.`);
    }
    return found.id;
  }
  c.analytes_created += 1;
  const created = await one<{ id: number }>(
    client,
    `INSERT INTO analytical.analytes (name, area_id, level_count, notes, created_by_user_id)
     VALUES ($1, $2, $3, $4, $5) RETURNING id::int AS id`,
    [analyte.name, areaId, history.level_count, `Alta por la importación del ${history.source_file}.`, userId],
    'Alta de analito',
  );
  return created.id;
};

const ensureAssignment = async (
  client: PoolClient,
  analyteId: number,
  branchId: number,
  userId: string,
  c: Counters,
) => {
  const { rows } = await client.query<{ id: number; is_active: boolean }>(
    `SELECT id::int AS id, is_active FROM analytical.branch_analytes
      WHERE analyte_id = $1 AND branch_id = $2 AND asset_id IS NULL`,
    [analyteId, branchId],
  );
  if (rows.length) {
    if (!rows[0]!.is_active) abort('Un analito está dado de baja en CIDE; actívelo antes de importar.');
    return rows[0]!.id;
  }
  c.assignments_created += 1;
  return (
    await one<{ id: number }>(
      client,
      `INSERT INTO analytical.branch_analytes (analyte_id, branch_id, created_by_user_id)
       VALUES ($1, $2, $3) RETURNING id::int AS id`,
      [analyteId, branchId, userId],
      'Asignación a CIDE',
    )
  ).id;
};

interface LimitRow {
  id: number;
  source_name: string;
  allowable_cv: number | null;
  allowable_bias: number | null;
  allowable_te: number;
}

const limitMatches = (limit: LimitRow, analyte: HistoryAnalyte) =>
  limit.source_name === analyte.source &&
  sameNumber(limit.allowable_cv, analyte.allowable_cv) &&
  sameNumber(limit.allowable_bias, analyte.allowable_bias) &&
  sameNumber(limit.allowable_te, analyte.allowable_te);

const LIMIT_AT_MONTH = `
  SELECT l.id::int AS id, s.name AS source_name, l.allowable_cv::float8 AS allowable_cv,
         l.allowable_bias::float8 AS allowable_bias, l.allowable_te::float8 AS allowable_te
    FROM analytical.branch_analyte_limits l JOIN analytical.spec_sources s ON s.id = l.source_id
   WHERE l.branch_analyte_id = $1 AND l.valid_from <= $2::date
   ORDER BY l.valid_from DESC LIMIT 1`;

const ensureLimit = async (
  client: PoolClient,
  branchAnalyteId: number,
  analyte: HistoryAnalyte,
  history: HistoryFile,
  userId: string,
  c: Counters,
): Promise<LimitRow> => {
  const validFrom = monthToDate(history.limits_valid_from);
  const { rows } = await client.query<LimitRow>(LIMIT_AT_MONTH, [branchAnalyteId, validFrom]);
  if (rows.length) {
    if (!limitMatches(rows[0]!, analyte)) {
      abort(`«${analyte.name}» ya tiene en ${history.branch_name} un límite distinto vigente en ${history.limits_valid_from}.`);
    }
    return rows[0]!;
  }
  const source = await one<{ id: number }>(
    client,
    'SELECT id::int AS id FROM analytical.spec_sources WHERE name = $1',
    [analyte.source],
    `Fuente «${analyte.source}»`,
  );
  c.limits_created += 1;
  await client.query(
    `INSERT INTO analytical.branch_analyte_limits
       (branch_analyte_id, source_id, valid_from, allowable_cv, allowable_bias, allowable_te, notes, created_by_user_id)
     VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8)`,
    [
      branchAnalyteId,
      source.id,
      validFrom,
      analyte.allowable_cv,
      analyte.allowable_bias,
      analyte.allowable_te,
      `Del ${history.source_file} (en el Excel la fuente dice «${analyte.excel_source}»).`,
      userId,
    ],
  );
  return (await client.query<LimitRow>(LIMIT_AT_MONTH, [branchAnalyteId, validFrom])).rows[0]!;
};

const insertLevels = async (
  client: PoolClient,
  params: { branchAnalyteId: number; evaluation: MonthEvaluation; limit: LimitRow; policyId: number; userId: string },
  c: Counters,
) => {
  const { branchAnalyteId, evaluation, limit, policyId, userId } = params;
  for (const level of evaluation.levels) {
    const { rows } = await client.query<{ cv: number; mean: number; group_mean: number }>(
      `SELECT cv::float8 AS cv, mean_value::float8 AS mean, group_mean::float8 AS group_mean
         FROM analytical.level_results WHERE branch_analyte_id = $1 AND period_month = $2::date AND level = $3`,
      [branchAnalyteId, monthToDate(evaluation.month), level.level],
    );
    if (rows.length) {
      const saved = rows[0]!;
      if (
        !sameNumber(saved.cv, level.cv) ||
        !sameNumber(saved.mean, level.mean) ||
        !sameNumber(saved.group_mean, level.group_mean)
      ) {
        abort(
          `${evaluation.analyte.name} ${evaluation.month} nivel ${level.level} ya está capturado con otros valores.`,
        );
      }
      c.levels_already_loaded += 1;
      continue;
    }
    // El limite vigente ese mes debe ser el del Excel (si hubiera uno posterior distinto, se aborta).
    const { rows: atMonth } = await client.query<LimitRow>(LIMIT_AT_MONTH, [
      branchAnalyteId,
      monthToDate(evaluation.month),
    ]);
    if (atMonth[0]?.id !== limit.id) abort(`${evaluation.analyte.name}: en ${evaluation.month} rige otro límite.`);
    c.levels_created += 1;
    await client.query(
      `INSERT INTO analytical.level_results
         (branch_analyte_id, period_month, level, cv, mean_value, group_mean, mean_source, notes,
          limit_id, source_name, allowable_cv, allowable_bias, allowable_te, westgard_policy_id, captured_by_user_id)
       VALUES ($1, $2::date, $3, $4, $5, $6, 'PEER_UNRECORDED', $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        branchAnalyteId,
        monthToDate(evaluation.month),
        level.level,
        level.cv,
        level.mean,
        level.group_mean,
        evaluation.note,
        limit.id,
        limit.source_name,
        limit.allowable_cv,
        limit.allowable_bias,
        limit.allowable_te,
        policyId,
        userId,
      ],
    );
  }
};

const printReport = (evaluations: MonthEvaluation[]) => {
  console.log('\nMes      Analito          σ sistema  σ Excel  Regla del sistema                Excel');
  for (const e of evaluations) {
    const flag = e.rulesMatch ? '' : '  ⚠ regla distinta';
    console.log(
      `${e.month}  ${e.analyte.name.padEnd(15)}  ${e.performance.unified.sigma.toFixed(2).padStart(9)}  ${(
        e.recorded?.sigma ?? NaN
      )
        .toFixed(2)
        .padStart(7)}  ${e.performance.westgard.rules.padEnd(31)}  ${e.recorded?.rules ?? '—'}${flag}`,
    );
  }
  const off = evaluations.filter((e) => !e.sigmaMatches);
  if (off.length) console.log(`\n⚠ ${off.length} sigma(s) no coinciden con el Excel.`);
  console.log(
    `\nReglas del Excel que no corresponden: ${evaluations.filter((e) => !e.rulesMatch).length} (quedan anotadas en el registro).`,
  );
};

const main = async () => {
  const args = parseArgs(process.argv.slice(2));
  if (!args.user) {
    console.error('Falta --user <correo> (quien queda como capturista de lo importado).');
    process.exitCode = 1;
    return;
  }
  const history = args.file ? loadHistory(args.file) : loadHistory();
  const counters: Counters = {
    analytes_created: 0,
    assignments_created: 0,
    limits_created: 0,
    levels_created: 0,
    levels_already_loaded: 0,
  };
  const evaluations: MonthEvaluation[] = [];
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const user = await one<{ id: string }>(
      client,
      'SELECT id FROM public.users WHERE lower(email) = lower($1) AND is_active',
      [args.user],
      `Usuario ${args.user}`,
    );
    const branch = await one<{ id: number }>(
      client,
      'SELECT id::int AS id FROM public.helpdesk_asset_units WHERE name = $1',
      [history.branch_name],
      `Sucursal ${history.branch_name}`,
    );
    const area = await one<{ id: number }>(
      client,
      'SELECT id::int AS id FROM analytical.areas WHERE name = $1',
      [history.area_name],
      `Área ${history.area_name}`,
    );

    const imported: number[] = [];
    for (const analyte of history.analytes) {
      const analyteId = await ensureAnalyte(client, analyte, { areaId: area.id, userId: user.id }, history, counters);
      const branchAnalyteId = await ensureAssignment(client, analyteId, branch.id, user.id, counters);
      imported.push(branchAnalyteId);
      const limit = await ensureLimit(client, branchAnalyteId, analyte, history, user.id, counters);
      for (const month of history.months) {
        const policy =
          (await findPolicyForMonth(monthToDate(month.month), client)) ??
          abort(`Sin versión de reglas para ${month.month}.`);
        const evaluation = evaluateMonth(month, analyte, tiersFor(policy, history.level_count), history.origin_note);
        evaluations.push(evaluation);
        await insertLevels(
          client,
          { branchAnalyteId, evaluation, limit, policyId: policy.id, userId: user.id },
          counters,
        );
      }
    }

    evaluations.sort((a, b) => a.month.localeCompare(b.month));
    printReport(evaluations);
    console.log('\nResumen:', counters);
    if (args.apply) {
      await client.query('COMMIT');
      await auditAnalytical(user.id, 'analytical_history_imported', 'analytical_branch', branch.id, {
        source_file: history.source_file,
        months: history.months.map((m) => m.month),
        ...counters,
      });
      console.log('\n✔ Importación aplicada.');
      // Alertas de los meses importados -> seguimiento (etapa 4). Idempotente.
      const months = history.months.map((m) => m.month);
      for (const id of imported) console.log(`Seguimiento ${id}:`, JSON.stringify(await syncFollowups(id, months, user.id)));
    } else {
      await client.query('ROLLBACK');
      console.log('\nPrueba sin escribir (ROLLBACK). Agregue --apply para guardar.');
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.error(error instanceof ImportAbort ? `\n✖ Importación detenida: ${error.message}` : error);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
};

void main();
