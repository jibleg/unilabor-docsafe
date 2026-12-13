/**
 * Crea o actualiza los seguimientos (etapa 4) de todo lo ya capturado en el
 * ANA-REG-053. Se corre una vez al desplegar la etapa 4 (para el historico
 * importado y lo capturado antes) y cuando la sincronizacion automatica de una
 * captura haya fallado. Idempotente; nunca borra.
 *
 *   npx ts-node src/scripts/analytical/sync-analytical-followups.ts            # solo informa
 *   npx ts-node src/scripts/analytical/sync-analytical-followups.ts --apply    # escribe
 *   (en produccion: node dist/scripts/analytical/sync-analytical-followups.js ...)
 */
import pool from '../../config/db';
import { evaluateBranchAnalyte } from '../../services/analytical/capture.service';
import {
  capturedMonths,
  kindForAlert,
  syncFollowups,
  type SyncOutcome,
} from '../../services/analytical/followup-sync.service';

const main = async () => {
  const apply = process.argv.includes('--apply');
  const { rows } = await pool.query<{ id: number; label: string }>(
    `SELECT ba.id::int AS id, u.name || ' · ' || a.name AS label
       FROM analytical.branch_analytes ba
       JOIN analytical.analytes a ON a.id = ba.analyte_id
       JOIN public.helpdesk_asset_units u ON u.id = ba.branch_id
      WHERE EXISTS (SELECT 1 FROM analytical.level_results r WHERE r.branch_analyte_id = ba.id)
      ORDER BY u.name, a.name`,
  );
  const total: SyncOutcome = { created: 0, reopened: 0, refreshed: 0, voided: 0 };
  for (const row of rows) {
    const months = await capturedMonths(row.id);
    if (apply) {
      const outcome = await syncFollowups(row.id, months, null);
      (Object.keys(total) as (keyof SyncOutcome)[]).forEach((key) => (total[key] += outcome[key]));
      console.log(row.label.padEnd(40), JSON.stringify(outcome));
    } else {
      const items = await evaluateBranchAnalyte(row.id, months);
      for (const [month, item] of items) {
        for (const alert of item.performance?.alerts ?? []) {
          console.log(`${month}  ${row.label.padEnd(40)} ${kindForAlert(alert.code).padEnd(13)} ${alert.message}`);
        }
      }
    }
  }
  console.log(
    apply ? `\nTotal: ${JSON.stringify(total)}` : '\nSolo informe. Agregue --apply para crear los seguimientos.',
  );
};

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
