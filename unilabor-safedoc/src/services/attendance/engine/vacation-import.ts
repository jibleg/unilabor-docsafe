/**
 * Reglas puras de la importacion del Excel de vacaciones (asistente de RH en
 * /attendance/vacations). Recibe las celdas ya leidas del libro y los
 * colaboradores de SafeDoc, y devuelve cada fila con sus observaciones:
 *
 *  - error   impide importar la fila (celda sin numero, correo desconocido...);
 *            RH corrige el archivo o excluye la fila.
 *  - review  Total − Semana Santa no da Ene–Jun + Jul–Dic: RH lo acepta como
 *            criterio especial (con motivo) o excluye la fila.
 *  - ok      se importa tal cual (puede traer avisos informativos).
 *
 * Lo que se importa por semestre es Ene–Jun y Jul–Dic: los dias que cada quien
 * puede elegir, con Semana Santa ya descontada.
 */

export type RawCell =
  | { kind: 'empty' }
  | { kind: 'number'; value: number }
  | { kind: 'text'; value: string }
  | { kind: 'date'; value: string };

export type ImportColumn = 'name' | 'email' | 'hire_date' | 'total' | 'holy_week' | 'h1' | 'h2';
export type NumericColumn = 'total' | 'holy_week' | 'h1' | 'h2';

export const IMPORT_COLUMN_LABELS: Record<ImportColumn, string> = {
  name: 'Colaborador',
  email: 'Correo',
  hire_date: 'Fecha de ingreso',
  total: 'Total días',
  holy_week: 'Semana Santa',
  h1: 'Ene–Jun',
  h2: 'Jul–Dic',
};

const REQUIRED: readonly ImportColumn[] = ['email', 'total', 'holy_week', 'h1', 'h2'];
const NUMERIC: readonly NumericColumn[] = ['total', 'holy_week', 'h1', 'h2'];
const MAX_DAYS = 60;

/** Encabezados aceptados (normalizados: minusculas, sin acentos, _ entre palabras). */
const HEADER_PATTERNS: Array<[ImportColumn, RegExp]> = [
  ['email', /^(correo|email|e_mail|correo_electronico)$/],
  ['name', /^(colaborador|nombre|nombre_completo)$/],
  ['hire_date', /^(fecha_de_ingreso|fecha_ingreso|ingreso)$/],
  ['holy_week', /^semana_santa$/],
  ['h1', /^(ene_jun|enero_junio|1er_semestre|primer_semestre)$/],
  ['h2', /^(jul_dic|julio_diciembre|2do_semestre|segundo_semestre)$/],
  ['total', /^(total|total_dias|total_dias_vacaciones|total_de_dias|dias|dias_\d{4}|vacaciones|vacaciones_\d{4})$/],
];

export const normalizeHeader = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

const normalizeName = (text: string): string => normalizeHeader(text).replace(/_/g, ' ');

export interface ImportEmployeeRef {
  id: number;
  full_name: string;
  /** Correo de la cuenta del sistema (el que trae el Excel). */
  account_email: string | null;
  /** Correo del expediente (respaldo si no tiene cuenta). */
  employee_email: string | null;
  hire_date: string | null;
  is_active: boolean;
}

export type IssueLevel = 'error' | 'review' | 'warning' | 'info';

export interface ImportIssue {
  level: IssueLevel;
  field: ImportColumn | 'row';
  code: string;
  message: string;
}

export interface ImportRow {
  /** Renglon del Excel (1 = primera fila de la hoja). */
  row_number: number;
  name: string;
  email: string;
  hire_date: string | null;
  /** Texto tal como venia en cada columna numerica (para mostrarlo). */
  raw: Record<NumericColumn, string>;
  values: Record<NumericColumn, number | null>;
  /** Dias de Semana Santa (valor absoluto). */
  holy_week_days: number | null;
  /** (Ene–Jun + Jul–Dic) − (Total − Semana Santa); null si falta algun numero. */
  difference: number | null;
  employee: { id: number; full_name: string; hire_date: string | null } | null;
  issues: ImportIssue[];
  status: 'ok' | 'review' | 'error';
}

export interface ImportAnalysis {
  sheet_header_row: number | null;
  missing_columns: ImportColumn[];
  rows: ImportRow[];
  /** Colaboradores activos que no vienen en el archivo: conservan su calculo. */
  not_in_file: Array<{ id: number; full_name: string; email: string | null }>;
}

const cellText = (cell: RawCell | undefined): string => {
  if (!cell || cell.kind === 'empty') return '';
  return String(cell.value).trim();
};

const isHalfStep = (value: number): boolean => Math.abs(value * 2 - Math.round(value * 2)) < 1e-9;

const fmt = (value: number): string => (Number.isInteger(value) ? String(value) : value.toFixed(1));
const signed = (value: number): string => (value > 0 ? `+${fmt(value)}` : fmt(value));

/** Busca el renglon de encabezados (el primero, en las 15 primeras filas, que tenga la columna Correo). */
export const findHeader = (matrix: RawCell[][]): { row: number; columns: Partial<Record<ImportColumn, number>> } | null => {
  for (let r = 0; r < Math.min(matrix.length, 15); r += 1) {
    const columns: Partial<Record<ImportColumn, number>> = {};
    (matrix[r] ?? []).forEach((cell, c) => {
      const key = normalizeHeader(cellText(cell));
      if (!key) return;
      const match = HEADER_PATTERNS.find(([, pattern]) => pattern.test(key));
      if (match && columns[match[0]] === undefined) columns[match[0]] = c;
    });
    if (columns.email !== undefined) return { row: r, columns };
  }
  return null;
};

/** Lee una celda numerica: numero, o texto que sea un numero (con aviso). */
const readNumber = (
  cell: RawCell | undefined,
  column: NumericColumn,
  issues: ImportIssue[],
): number | null => {
  const label = IMPORT_COLUMN_LABELS[column];
  if (!cell || cell.kind === 'empty') {
    issues.push({ level: 'error', field: column, code: 'empty', message: `${label}: la celda está vacía; escribe un número (0 si no aplica).` });
    return null;
  }
  let value: number;
  if (cell.kind === 'number') {
    value = cell.value;
  } else {
    const text = String(cell.value).trim().replace(',', '.');
    if (!/^[-+]?\d+(\.\d+)?$/.test(text)) {
      issues.push({ level: 'error', field: column, code: 'not_a_number', message: `${label}: «${String(cell.value).trim()}» no es un número.` });
      return null;
    }
    value = Number(text);
    issues.push({ level: 'warning', field: column, code: 'number_as_text', message: `${label}: el número viene como texto; se toma ${fmt(value)}.` });
  }
  if (!isHalfStep(value)) {
    issues.push({ level: 'error', field: column, code: 'not_half_step', message: `${label}: ${value} no es un número de días válido (enteros o medios días).` });
    return null;
  }
  if (column !== 'holy_week' && value < 0) {
    issues.push({ level: 'error', field: column, code: 'negative', message: `${label}: no puede ser negativo (${fmt(value)}).` });
    return null;
  }
  if (Math.abs(value) > MAX_DAYS) {
    issues.push({ level: 'error', field: column, code: 'too_many', message: `${label}: ${fmt(value)} días rebasa el máximo de ${MAX_DAYS}.` });
    return null;
  }
  return value;
};

const parseHireDate = (cell: RawCell | undefined): string | null => {
  if (!cell || cell.kind === 'empty') return null;
  if (cell.kind === 'date') return cell.value;
  const text = cellText(cell);
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (dmy) return `${dmy[3]}-${dmy[2]!.padStart(2, '0')}-${dmy[1]!.padStart(2, '0')}`;
  return null;
};

const emailKey = (text: string): string => text.trim().toLowerCase();

const findEmployee = (email: string, employees: ImportEmployeeRef[]): ImportEmployeeRef[] =>
  employees.filter((employee) => emailKey(employee.account_email ?? employee.employee_email ?? '') === email);

export const analyzeVacationSheet = (matrix: RawCell[][], employees: ImportEmployeeRef[]): ImportAnalysis => {
  const header = findHeader(matrix);
  if (!header) {
    return { sheet_header_row: null, missing_columns: [...REQUIRED], rows: [], not_in_file: [] };
  }
  const missing = REQUIRED.filter((column) => header.columns[column] === undefined);
  if (missing.length > 0) return { sheet_header_row: header.row + 1, missing_columns: missing, rows: [], not_in_file: [] };

  const at = (row: RawCell[], column: ImportColumn): RawCell | undefined => {
    const index = header.columns[column];
    return index === undefined ? undefined : row[index];
  };

  const rows: ImportRow[] = [];
  for (let r = header.row + 1; r < matrix.length; r += 1) {
    const cells = matrix[r] ?? [];
    if (cells.every((cell) => !cell || cell.kind === 'empty')) continue;
    const issues: ImportIssue[] = [];
    const email = emailKey(cellText(at(cells, 'email')));
    const name = cellText(at(cells, 'name')).replace(/\s+/g, ' ');
    const hireDate = parseHireDate(at(cells, 'hire_date'));
    const values = {} as Record<NumericColumn, number | null>;
    const raw = {} as Record<NumericColumn, string>;
    for (const column of NUMERIC) {
      raw[column] = cellText(at(cells, column));
      values[column] = readNumber(at(cells, column), column, issues);
    }

    let employee: ImportRow['employee'] = null;
    if (!email) {
      issues.push({ level: 'error', field: 'email', code: 'email_empty', message: 'Falta el correo: es lo que identifica al colaborador.' });
    } else {
      const matches = findEmployee(email, employees);
      const active = matches.filter((item) => item.is_active);
      if (active.length > 1) {
        issues.push({ level: 'error', field: 'email', code: 'email_ambiguous', message: `El correo ${email} pertenece a más de un colaborador activo.` });
      } else if (active.length === 1) {
        const found = active[0]!;
        employee = { id: found.id, full_name: found.full_name, hire_date: found.hire_date };
        if (name && normalizeName(name) !== normalizeName(found.full_name)) {
          issues.push({ level: 'info', field: 'name', code: 'name_diff', message: `En SafeDoc se llama «${found.full_name}».` });
        }
        if (hireDate && found.hire_date && hireDate !== found.hire_date) {
          issues.push({
            level: 'warning',
            field: 'hire_date',
            code: 'hire_date_diff',
            message: `La fecha de ingreso del archivo (${hireDate}) no coincide con SafeDoc (${found.hire_date}). Se importan los días; la fecha no se cambia.`,
          });
        }
      } else if (matches.length > 0) {
        issues.push({ level: 'error', field: 'email', code: 'employee_inactive', message: `${matches[0]!.full_name} está dado de baja en SafeDoc.` });
      } else {
        issues.push({ level: 'error', field: 'email', code: 'email_unknown', message: `No hay ningún colaborador activo con el correo ${email}.` });
      }
    }

    const { total, holy_week: holyWeek, h1, h2 } = values;
    const holyWeekDays = holyWeek === null ? null : Math.abs(holyWeek);
    if (holyWeek !== null && holyWeek > 0) {
      issues.push({ level: 'info', field: 'holy_week', code: 'holy_week_positive', message: `Semana Santa viene positiva (${fmt(holyWeek)}): se toma como ${fmt(holyWeek)} días descontados.` });
    }
    let difference: number | null = null;
    if (total !== null && holyWeekDays !== null && h1 !== null && h2 !== null) {
      difference = Math.round((h1 + h2 - (total - holyWeekDays)) * 10) / 10;
      if (difference !== 0) {
        issues.push({
          level: 'review',
          field: 'row',
          code: 'sum_mismatch',
          message:
            `Ene–Jun + Jul–Dic = ${fmt(h1 + h2)}, pero Total − Semana Santa = ${fmt(total - holyWeekDays)} ` +
            `(${signed(difference)} día(s)). Acéptalo como criterio especial o corrige el archivo.`,
        });
      }
      if (total === 0 && h1 === 0 && h2 === 0) {
        issues.push({ level: 'info', field: 'row', code: 'no_vacation', message: 'Sin días en el año: no podrá solicitar vacaciones.' });
      }
    }

    rows.push({
      row_number: r + 1,
      name,
      email,
      hire_date: hireDate,
      raw,
      values,
      holy_week_days: holyWeekDays,
      difference,
      employee,
      issues,
      status: 'ok',
    });
  }

  // Correos repetidos en el archivo: error en todas sus filas.
  const counts = new Map<string, number>();
  for (const row of rows) if (row.email) counts.set(row.email, (counts.get(row.email) ?? 0) + 1);
  for (const row of rows) {
    if (row.email && (counts.get(row.email) ?? 0) > 1) {
      row.issues.push({ level: 'error', field: 'email', code: 'email_duplicate', message: `El correo ${row.email} aparece ${counts.get(row.email)} veces en el archivo.` });
    }
    row.status = row.issues.some((issue) => issue.level === 'error') ? 'error' : row.issues.some((issue) => issue.level === 'review') ? 'review' : 'ok';
  }

  const inFile = new Set(rows.map((row) => row.employee?.id).filter((id): id is number => id !== undefined));
  const notInFile = employees
    .filter((employee) => employee.is_active && !inFile.has(employee.id))
    .map((employee) => ({ id: employee.id, full_name: employee.full_name, email: employee.account_email ?? employee.employee_email }))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, 'es'));

  return { sheet_header_row: header.row + 1, missing_columns: [], rows, not_in_file: notInFile };
};

/**
 * Semana Santa del Excel contra lo que el sistema descontará según el turno de
 * cada quien (o el supuesto de Parámetros si no tiene turno). El «Libre» que se
 * importa no cambia; si no coinciden, RH lo ve como advertencia para cargar o
 * corregir el turno antes de «Aplicar días colectivos».
 */
export const flagHolyWeekDifferences = (rows: ImportRow[], deductedById: ReadonlyMap<number, number>): void => {
  for (const row of rows) {
    if (!row.employee || row.holy_week_days === null) continue;
    const system = deductedById.get(row.employee.id) ?? 0;
    if (Math.abs(system - row.holy_week_days) < 1e-9) continue;
    row.issues.push({
      level: 'warning',
      field: 'holy_week',
      code: 'holy_week_diff',
      message:
        `El Excel descuenta ${row.holy_week_days} día(s) colectivo(s); según su turno el sistema descontaría ${system}. ` +
        'El «Libre» queda como en el Excel; revisa su turno antes de aplicar los días colectivos.',
    });
  }
};
