import { describe, expect, it } from 'vitest';
import { analyzeVacationSheet, findHeader, flagHolyWeekDifferences, type ImportEmployeeRef, type RawCell } from './vacation-import';

const t = (value: string): RawCell => ({ kind: 'text', value });
const n = (value: number): RawCell => ({ kind: 'number', value });
const d = (value: string): RawCell => ({ kind: 'date', value });
const empty: RawCell = { kind: 'empty' };

const HEADER: RawCell[] = [t('COLABORADOR'), t('CORREO'), t('FECHA DE INGRESO'), t('TOTAL DÍAS VACACIONES'), t('SEMANA SANTA'), t('ENE-JUN'), t('JUL-DIC')];
const TITLE: RawCell[] = [t('UNILABOR · Directorio de colaboradores activos')];

const employees: ImportEmployeeRef[] = [
  { id: 1, full_name: 'Ada Karen Hernández Arias', account_email: 'calidad.externo@unilabor.mx', employee_email: 'otro@x.mx', hire_date: '2021-02-02', is_active: true },
  { id: 2, full_name: 'David Gustavo Luciano Acosta', account_email: 'a_david_gustavo@unilabor.mx', employee_email: null, hire_date: '2022-08-22', is_active: true },
  { id: 3, full_name: 'Sin Cuenta', account_email: null, employee_email: 'sin.cuenta@unilabor.mx', hire_date: null, is_active: true },
  { id: 4, full_name: 'Dado De Baja', account_email: 'baja@unilabor.mx', employee_email: null, hire_date: null, is_active: false },
];

const analyze = (...rows: RawCell[][]) => analyzeVacationSheet([TITLE, HEADER, ...rows], employees);

describe('findHeader', () => {
  it('encuentra el renglon de encabezados aunque haya un titulo arriba y acepta variantes', () => {
    const header = findHeader([TITLE, [t('Colaborador'), t('Correo'), t('Vacaciones 2027'), t('Semana Santa'), t('Ene–Jun'), t('Jul–Dic')]]);
    expect(header?.row).toBe(1);
    expect(header?.columns).toMatchObject({ name: 0, email: 1, total: 2, holy_week: 3, h1: 4, h2: 5 });
  });

  it('reporta las columnas obligatorias que faltan', () => {
    const result = analyzeVacationSheet([[t('Correo'), t('Ene-Jun')]], employees);
    expect(result.missing_columns).toEqual(['total', 'holy_week', 'h2']);
    expect(result.rows).toHaveLength(0);
  });
});

describe('analyzeVacationSheet', () => {
  it('fila que cuadra: ok, cruza por el correo de la cuenta', () => {
    const { rows } = analyze([t('Ada Karen Hernández Arias'), t('Calidad.Externo@unilabor.mx '), d('2021-02-02'), n(22), n(-3), n(9), n(10)]);
    expect(rows[0]).toMatchObject({ row_number: 3, status: 'ok', difference: 0, holy_week_days: 3, employee: { id: 1 } });
    expect(rows[0]!.issues).toEqual([]);
  });

  it('usa el correo del expediente si no tiene cuenta', () => {
    const { rows } = analyze([t('Sin Cuenta'), t('sin.cuenta@unilabor.mx'), empty, n(12), n(-3), n(4), n(5)]);
    expect(rows[0]!.employee?.id).toBe(3);
  });

  it('Total − Semana Santa distinto de la suma de semestres: pide revision (criterio especial)', () => {
    const { rows } = analyze([t('David Gustavo Luciano Acosta'), t('a_david_gustavo@unilabor.mx'), empty, n(20), n(-3), n(8), n(10)]);
    expect(rows[0]!.status).toBe('review');
    expect(rows[0]!.difference).toBe(1);
    expect(rows[0]!.issues[0]).toMatchObject({ level: 'review', code: 'sum_mismatch' });
  });

  it('palabras en celdas numericas y celdas vacias: error por columna', () => {
    const { rows } = analyze([t('Ada Karen Hernández Arias'), t('calidad.externo@unilabor.mx'), empty, t('veintidos'), empty, n(9.3), n(10)]);
    const codes = rows[0]!.issues.map((issue) => `${issue.field}:${issue.code}`);
    expect(rows[0]!.status).toBe('error');
    expect(codes).toEqual(expect.arrayContaining(['total:not_a_number', 'holy_week:empty', 'h1:not_half_step']));
    expect(rows[0]!.difference).toBeNull();
  });

  it('numero escrito como texto: se acepta con aviso; Semana Santa positiva se toma como descuento', () => {
    const { rows } = analyze([t('Ada Karen Hernández Arias'), t('calidad.externo@unilabor.mx'), empty, t('22'), n(3), t('9.5'), n(9.5)]);
    expect(rows[0]!.status).toBe('ok');
    expect(rows[0]!.values).toMatchObject({ total: 22, holy_week: 3, h1: 9.5, h2: 9.5 });
    expect(rows[0]!.issues.map((issue) => issue.code)).toEqual(['number_as_text', 'number_as_text', 'holy_week_positive']);
  });

  it('negativos en semestres o total: error', () => {
    const { rows } = analyze([t('Ada Karen Hernández Arias'), t('calidad.externo@unilabor.mx'), empty, n(22), n(-3), n(-1), n(20)]);
    expect(rows[0]!.issues.find((issue) => issue.field === 'h1')?.code).toBe('negative');
  });

  it('correo desconocido, dado de baja, vacio y repetido', () => {
    const { rows } = analyze(
      [t('X'), t('nadie@unilabor.mx'), empty, n(12), n(-3), n(4), n(5)],
      [t('Dado De Baja'), t('baja@unilabor.mx'), empty, n(12), n(-3), n(4), n(5)],
      [t('Sin correo'), empty, empty, n(12), n(-3), n(4), n(5)],
      [t('Ada Karen Hernández Arias'), t('calidad.externo@unilabor.mx'), empty, n(22), n(-3), n(9), n(10)],
      [t('Ada otra vez'), t('calidad.externo@unilabor.mx'), empty, n(22), n(-3), n(9), n(10)],
    );
    expect(rows.map((row) => row.issues.find((issue) => issue.level === 'error')?.code)).toEqual([
      'email_unknown',
      'employee_inactive',
      'email_empty',
      'email_duplicate',
      'email_duplicate',
    ]);
    expect(rows.every((row) => row.status === 'error')).toBe(true);
  });

  it('fecha de ingreso distinta y nombre distinto: solo avisos', () => {
    const { rows } = analyze([t('Ada K. Hernandez'), t('calidad.externo@unilabor.mx'), t('01/12/2019'), n(22), n(-3), n(9), n(10)]);
    expect(rows[0]!.status).toBe('ok');
    expect(rows[0]!.hire_date).toBe('2019-12-01');
    expect(rows[0]!.issues.map((issue) => `${issue.level}:${issue.code}`)).toEqual(['info:name_diff', 'warning:hire_date_diff']);
  });

  it('sin dias en el año: aviso; ignora filas vacias; lista activos que no vienen en el archivo', () => {
    const result = analyze([], [t('Ada Karen Hernández Arias'), t('calidad.externo@unilabor.mx'), empty, n(0), n(0), n(0), n(0)]);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.issues.map((issue) => issue.code)).toEqual(['no_vacation']);
    expect(result.not_in_file.map((item) => item.id)).toEqual([2, 3]);
  });

  it('Semana Santa del Excel distinta a lo que descontaria el sistema: advertencia sin cambiar el estado', () => {
    const { rows } = analyze([t('Ada Karen Hernández Arias'), t('calidad.externo@unilabor.mx'), empty, n(22), n(-3), n(9), n(10)]);
    const id = rows[0]!.employee!.id;
    flagHolyWeekDifferences(rows, new Map([[id, 3]]));
    expect(rows[0]!.issues).toHaveLength(0);
    flagHolyWeekDifferences(rows, new Map([[id, 2]]));
    expect(rows[0]!.issues.map((issue) => `${issue.level}:${issue.code}`)).toEqual(['warning:holy_week_diff']);
    expect(rows[0]!.status).toBe('ok');
  });
});
