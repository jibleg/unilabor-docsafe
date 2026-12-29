import { describe, expect, it } from 'vitest';
import {
  contiguousRanges,
  evaluateDraft,
  holidayAdjacentDays,
  markApplies,
  normalizePositionKey,
  rankBySeniority,
  semesterQuota,
  selfVisibleSemesters,
  semesterRange,
  vacationBlocks,
  type CalendarMark,
  type DraftInput,
} from './vacation-rules';
import { addDays, isoWeekday } from './time';

const mondayToSaturday = (from: string, to: string): Set<string> => {
  const set = new Set<string>();
  for (let d = from; d <= to; d = addDays(d, 1)) if (isoWeekday(d) <= 6) set.add(d);
  return set;
};

const base = (overrides: Partial<DraftInput> = {}): DraftInput => ({
  kind: 'request',
  today: '2026-12-10',
  privileged: false,
  windowOpen: true,
  eligible: true,
  semester: semesterRange(2027, 1),
  addDays: [],
  removeDays: [],
  workingDays: mondayToSaturday('2027-01-01', '2027-06-30'),
  holidays: new Set(['2027-01-01', '2027-02-01', '2027-03-15', '2027-05-01']),
  marks: new Map(),
  adjacent: new Map(),
  approvedDays: new Set(),
  collectiveDays: new Set(),
  pendingDays: new Set(),
  rejectedDays: new Set(),
  quotaAvailable: 7,
  legalAvailable: 15,
  sameRoleAbsences: new Map(),
  positionQuota: 1,
  dailyLimit: { max: 0, counts: 'with_pending', action: 'block', taken: new Map() },
  underReview: false,
  bySelf: false,
  settings: { maxConsecutiveDays: 6, privilegedNoticeDays: 1 },
  ...overrides,
});

describe('semesterQuota', () => {
  it('reparte 15 dias al 50 %: 7 en el primero y 8 en el segundo', () => {
    expect(semesterQuota(15, 50, 1)).toBe(7);
    expect(semesterQuota(15, 50, 2)).toBe(8);
  });
  it('12 dias al 50 %: 6 y 6; sin derecho, 0', () => {
    expect(semesterQuota(12, 50, 1)).toBe(6);
    expect(semesterQuota(12, 50, 2)).toBe(6);
    expect(semesterQuota(0, 50, 1)).toBe(0);
  });
});

describe('normalizePositionKey', () => {
  it('iguala mayusculas, acentos y espacios', () => {
    expect(normalizePositionKey(' Responsable de  Hematología ')).toBe('RESPONSABLE DE HEMATOLOGIA');
    expect(normalizePositionKey('RESPONSABLE DE HEMATOLOGIA')).toBe('RESPONSABLE DE HEMATOLOGIA');
    expect(normalizePositionKey('  ')).toBeNull();
  });
});

describe('holidayAdjacentDays', () => {
  it('bloquea un dia habil antes y uno despues; el domingo no cuenta', () => {
    // Lunes 15-mar-2027: antes el sabado 13, despues el martes 16.
    const result = holidayAdjacentDays(new Map([['2027-03-15', 'Juarez']]), 1);
    expect([...result.keys()].sort()).toEqual(['2027-03-13', '2027-03-16']);
  });
  it('con 0 no bloquea nada', () => {
    expect(holidayAdjacentDays(new Map([['2027-03-15', 'Juarez']]), 0).size).toBe(0);
  });
});

describe('markApplies', () => {
  const mark: CalendarMark = { date: '2027-02-10', kind: 'position_blocked', label: 'Analistas', positionKeys: ['ANALISTA B'], branchIds: [1] };
  it('aplica solo al puesto y la sucursal indicados', () => {
    expect(markApplies(mark, 'ANALISTA B', 1)).toBe(true);
    expect(markApplies(mark, 'ANALISTA B', 2)).toBe(false);
    expect(markApplies(mark, 'RECEPCIONISTA', 1)).toBe(false);
  });
});

describe('evaluateDraft', () => {
  it('una solicitud normal dentro de la ventana pasa sin avisos', () => {
    const result = evaluateDraft(base({ addDays: ['2027-04-12', '2027-04-13', '2027-04-14'] }));
    expect(result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.add_working_days).toBe(3);
    expect(result.extemporaneous).toBe(false);
  });

  it('quien no cumple un anio no puede solicitar', () => {
    const result = evaluateDraft(base({ eligible: false, addDays: ['2027-04-12'] }));
    expect(result.errors.join(' ')).toMatch(/anio de servicio/);
  });

  it('no permite solo el sabado, pero si viernes y sabado', () => {
    expect(evaluateDraft(base({ addDays: ['2027-04-17'] })).errors.join(' ')).toMatch(/solo el sabado/);
    expect(evaluateDraft(base({ addDays: ['2027-04-16', '2027-04-17'] })).errors).toEqual([]);
  });

  it('un sabado junto a vacaciones ya aprobadas no es "solo sabado"', () => {
    const result = evaluateDraft(base({ addDays: ['2027-04-17'], approvedDays: new Set(['2027-04-16']) }));
    expect(result.errors).toEqual([]);
  });

  it('el bloqueo junto a festivo es error sin privilegio y aviso con privilegio', () => {
    const adjacent = new Map([['2027-03-16', 'Juarez']]);
    expect(evaluateDraft(base({ adjacent, addDays: ['2027-03-16', '2027-03-17'] })).errors.join(' ')).toMatch(/bloqueados/);
    const privileged = evaluateDraft(base({ adjacent, privileged: true, windowOpen: false, today: '2027-03-10', addDays: ['2027-03-16', '2027-03-17'] }));
    expect(privileged.errors).toEqual([]);
    expect(privileged.warnings.join(' ')).toMatch(/bloqueados/);
  });

  it('el bloqueo de Direccion General es error sin privilegio y aviso con privilegio o para RH', () => {
    const dg: CalendarMark = { date: '2027-04-14', kind: 'dg_blocked', label: 'Instruccion DG: auditoria', positionKeys: null, branchIds: null };
    const marks = new Map([['2027-04-14', [dg]]]);
    expect(evaluateDraft(base({ marks, addDays: ['2027-04-13', '2027-04-14'] })).errors.join(' ')).toMatch(/Direccion General/);
    const privileged = evaluateDraft(base({ marks, privileged: true, addDays: ['2027-04-13', '2027-04-14'] }));
    expect(privileged.errors.join(' ')).not.toMatch(/Direccion General/);
    expect(privileged.warnings.join(' ')).toMatch(/Direccion General/);
    const direct = evaluateDraft(base({ marks, kind: 'direct_assignment', addDays: ['2027-04-13', '2027-04-14'] }));
    expect(direct.errors).toEqual([]);
    expect(direct.warnings.join(' ')).toMatch(/Direccion General/);
  });

  it('fuera de ventana solo solicita un colaborador con privilegio, con 1 dia de anticipacion', () => {
    const late = evaluateDraft(base({ windowOpen: false, today: '2027-03-01', addDays: ['2027-04-12'] }));
    expect(late.errors.join(' ')).toMatch(/solo un colaborador con privilegio/);
    expect(late.extemporaneous).toBe(true);
    const privileged = evaluateDraft(base({ windowOpen: false, privileged: true, today: '2027-04-11', addDays: ['2027-04-12', '2027-04-13'] }));
    expect(privileged.errors).toEqual([]);
    expect(privileged.extemporaneous).toBe(true);
    const sameDay = evaluateDraft(base({ windowOpen: false, privileged: true, today: '2027-04-12', addDays: ['2027-04-12'] }));
    expect(sameDay.errors.join(' ')).toMatch(/anticipacion|pasados/);
  });

  it('avisa si excede el cupo, el tope continuo o el cupo del puesto', () => {
    const days = ['2027-04-12', '2027-04-13', '2027-04-14', '2027-04-15', '2027-04-16', '2027-04-17', '2027-04-19', '2027-04-20'];
    const result = evaluateDraft(base({ addDays: days, sameRoleAbsences: new Map([['2027-04-12', 1]]) }));
    expect(result.errors).toEqual([]);
    const text = result.warnings.join(' ');
    expect(text).toMatch(/cupo disponible del semestre/);
    expect(text).toMatch(/manera consecutiva \(6 dias\)/);
    expect(text).toMatch(/mismo puesto/);
  });

  it('el colaborador no puede pedir mas que su cupo, ni con privilegio; los descansos no cuentan', () => {
    // 10 sabado, 11 domingo (descanso), 12 lunes
    const three = { addDays: ['2027-04-09', '2027-04-10', '2027-04-11', '2027-04-12'], quotaAvailable: 3, bySelf: true };
    expect(evaluateDraft(base(three)).errors).toEqual([]);
    for (const privileged of [false, true]) {
      const result = evaluateDraft(base({ ...three, addDays: [...three.addDays, '2027-04-13'], privileged }));
      expect(result.errors).toEqual(['Solo tienes 3 dias disponibles en este periodo y elegiste 4: quita 1.']);
    }
    expect(evaluateDraft(base({ ...three, quotaAvailable: 0 })).errors).toEqual(['Ya no tienes dias disponibles en este periodo.']);
  });

  it('un cambio con privilegio solo cuenta lo que agrega de mas', () => {
    const change = { kind: 'privileged_change' as const, privileged: true, bySelf: true, quotaAvailable: 0, approvedDays: new Set(['2027-04-20']), removeDays: ['2027-04-20'] };
    expect(evaluateDraft(base({ ...change, addDays: ['2027-04-12'] })).errors).toEqual([]);
    expect(evaluateDraft(base({ ...change, addDays: ['2027-04-12', '2027-04-13'] })).errors).toEqual(['Ya no tienes dias disponibles en este periodo.']);
  });

  it('festivos y descansos no descuentan', () => {
    const result = evaluateDraft(base({ addDays: ['2027-03-14', '2027-03-15', '2027-03-16'] }));
    // 14 domingo (descanso), 15 festivo, 16 laborable
    expect(result.add_working_days).toBe(1);
  });

  it('no deja pedir de nuevo un dia que RH no aprobo en el semestre', () => {
    const result = evaluateDraft(base({ addDays: ['2027-04-12'], rejectedDays: new Set(['2027-04-12']) }));
    expect(result.errors.join(' ')).toMatch(/no aprobo/);
  });

  it('fuerza mayor solo quita o mueve; no agrega de mas', () => {
    const approved = new Set(['2027-04-12', '2027-04-13']);
    expect(evaluateDraft(base({ kind: 'force_majeure', approvedDays: approved, addDays: ['2027-05-10'] })).errors.join(' ')).toMatch(/quitar o mover/);
    const move = evaluateDraft(base({ kind: 'force_majeure', today: '2027-04-01', approvedDays: approved, removeDays: ['2027-04-12', '2027-04-13'], addDays: ['2027-05-10', '2027-05-11'] }));
    expect(move.errors).toEqual([]);
    expect(move.net_days).toBe(0);
  });

  it('el cambio con privilegio exige el privilegio', () => {
    const result = evaluateDraft(base({ kind: 'privileged_change', approvedDays: new Set(['2027-04-12']), removeDays: ['2027-04-12'] }));
    expect(result.errors.join(' ')).toMatch(/Solo un colaborador con privilegio/);
  });

  it('no se quitan dias ya disfrutados', () => {
    const result = evaluateDraft(base({ kind: 'authority_move', today: '2027-04-13', approvedDays: new Set(['2027-04-12']), removeDays: ['2027-04-12'] }));
    expect(result.errors.join(' ')).toMatch(/ya disfrutados/);
  });

  it('dias colectivos no se vuelven a pedir', () => {
    const result = evaluateDraft(base({ addDays: ['2027-03-25'], collectiveDays: new Set(['2027-03-25']) }));
    expect(result.errors.join(' ')).toMatch(/colectivos/);
  });
});

describe('vacationBlocks', () => {
  it('une dias separados solo por descanso', () => {
    const working = mondayToSaturday('2027-04-01', '2027-04-30');
    const blocks = vacationBlocks(new Set(['2027-04-16', '2027-04-17', '2027-04-19']), working);
    expect(blocks).toEqual([['2027-04-16', '2027-04-17', '2027-04-19']]);
  });
});

describe('rankBySeniority', () => {
  it('1.a subventana por antiguedad, 2.a por fecha de solicitud, extemporaneas al final; empates solo en la 1.a', () => {
    const ranked = rankBySeniority([
      { requestId: 1, employeeId: 10, hireDate: '2015-01-01', submittedAt: '2026-12-20T10:00:00Z', tier: 3 },
      { requestId: 2, employeeId: 11, hireDate: '2022-05-01', submittedAt: '2026-12-02T10:00:00Z', tier: 1 },
      { requestId: 3, employeeId: 12, hireDate: '2019-03-01', submittedAt: '2026-12-05T10:00:00Z', tier: 1 },
      { requestId: 4, employeeId: 13, hireDate: '2019-03-01', submittedAt: '2026-12-03T09:00:00Z', tier: 1 },
      { requestId: 5, employeeId: 14, hireDate: '2010-01-01', submittedAt: '2026-12-12T10:00:00Z', tier: 2 },
      { requestId: 6, employeeId: 15, hireDate: '2024-01-01', submittedAt: '2026-12-10T10:00:00Z', tier: 2 },
    ]);
    // 1.a: 2019 (llego primero el 4) antes que 2022; 2.a: el 6 solicito antes que el 5 aunque tiene menos antiguedad.
    expect(ranked.map((r) => r.requestId)).toEqual([4, 3, 2, 6, 5, 1]);
    expect(ranked.find((r) => r.requestId === 4)?.tie).toBe(true);
    expect(ranked.find((r) => r.requestId === 2)?.tie).toBe(false);
    expect(ranked.find((r) => r.requestId === 5)?.tie).toBe(false);
  });
});

describe('contiguousRanges', () => {
  it('agrupa fechas seguidas', () => {
    expect(contiguousRanges(['2027-04-14', '2027-04-12', '2027-04-13', '2027-04-20'])).toEqual([
      ['2027-04-12', '2027-04-14'],
      ['2027-04-20', '2027-04-20'],
    ]);
  });
});

describe('selfVisibleSemesters', () => {
  const s = (year: number, half: 1 | 2, window_status = 'draft') => ({
    year,
    window_status,
    start_date: `${year}-${half === 1 ? '01-01' : '07-01'}`,
    end_date: `${year}-${half === 1 ? '06-30' : '12-31'}`,
  });
  const all = [s(2026, 2, 'closed'), s(2027, 1, 'open'), s(2027, 2), s(2028, 1), s(2028, 2), s(2033, 1)];

  it('en dic-2026: solo los semestres vigentes de 2027 (Ene–Jun 2028 en borrador no aparece)', () => {
    expect(selfVisibleSemesters(all, '2027-01-01').map((x) => `${x.year}-${x.start_date.slice(5, 7)}`)).toEqual(['2027-01', '2027-07']);
  });

  it('el semestre en curso del año actual y, de años siguientes, solo los publicados', () => {
    const published = [s(2027, 2, 'open'), s(2028, 1, 'open'), s(2028, 2)];
    expect(selfVisibleSemesters(published, '2027-12-07').map((x) => x.year)).toEqual([2027, 2028]);
    // 2026-2 sigue vigente; de 2027 solo Ene–Jun, que ya tiene la ventana abierta.
    expect(selfVisibleSemesters(all, '2026-12-07').map((x) => `${x.year}-${x.start_date.slice(5, 7)}`)).toEqual(['2026-07', '2027-01']);
  });
});

describe('evaluateDraft · descanso obligatorio por ley', () => {
  const message = /Son descanso obligatorio por ley .*: 15\/03\/2027\./;

  it.each<[string, Partial<DraftInput>]>([
    ['colaborador', {}],
    ['colaborador con privilegio', { privileged: true }],
    ['asignación directa de RH', { kind: 'direct_assignment' }],
  ])('no deja pedir un festivo: %s', (_name, overrides) => {
    const result = evaluateDraft(base({ addDays: ['2027-03-15', '2027-03-17'], ...overrides }));
    expect(result.errors.some((error) => message.test(error))).toBe(true);
  });

  it('las vacaciones alrededor de un festivo se pueden pedir y siguen siendo un solo periodo', () => {
    const result = evaluateDraft(base({ addDays: ['2027-03-13', '2027-03-16'] }));
    expect(result.errors.join()).not.toMatch(/descanso obligatorio|solo el sabado/);
  });
});

describe('evaluateDraft · límite de colaboradores por día', () => {
  // Lunes 5 y martes 6 de abril de 2027.
  const days = ['2027-04-05', '2027-04-06'];
  const limit = (max: number, action: 'block' | 'warn' = 'block') => ({ max, counts: 'with_pending' as const, action, taken: new Map([['2027-04-05', { authorized: 3, total: 3 }], ['2027-04-06', { authorized: 2, total: 2 }]]) });
  const message = /Limite de vacaciones alcanzado \(3 colaboradores por dia\) en: 05\/04\/2027\./;

  it('bloquea solo el día que ya tiene N personas', () => {
    const result = evaluateDraft(base({ addDays: days, dailyLimit: limit(3) }));
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatch(message);
  });

  it('sin límite (0) o por debajo de él no dice nada', () => {
    for (const max of [0, 4]) {
      const result = evaluateDraft(base({ addDays: days, dailyLimit: limit(max) }));
      expect([...result.errors, ...result.warnings].join()).not.toMatch(/Limite de vacaciones/);
    }
  });

  it.each<[string, Partial<DraftInput>]>([
    ['configurado como «Advertir»', { dailyLimit: limit(3, 'warn') }],
    ['colaborador con privilegio', { privileged: true }],
    ['asignación directa de RH', { kind: 'direct_assignment' }],
    ['solicitud ya enviada que RH revisa', { underReview: true }],
  ])('solo avisa: %s', (_name, overrides) => {
    const result = evaluateDraft(base({ addDays: days, dailyLimit: limit(3), ...overrides }));
    expect(result.errors).toEqual([]);
    expect(result.warnings.some((warning) => message.test(warning))).toBe(true);
  });

  it('las solicitudes por resolver también ocupan lugar y bloquean', () => {
    const taken = new Map([['2027-04-05', { authorized: 1, total: 3 }], ['2027-04-06', { authorized: 1, total: 2 }]]);
    const result = evaluateDraft(base({ addDays: days, dailyLimit: { max: 3, counts: 'with_pending', action: 'block', taken } }));
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toMatch(message);
  });

  it('con «Solo autorizados», las solicitudes por resolver avisan y dejan solicitar', () => {
    const taken = new Map([['2027-04-05', { authorized: 2, total: 5 }]]);
    const result = evaluateDraft(base({ addDays: days, dailyLimit: { max: 3, counts: 'authorized_only', action: 'block', taken } }));
    expect(result.errors).toEqual([]);
    expect(result.warnings.join()).toMatch(/Con las solicitudes por resolver se llega al limite de vacaciones \(3 colaboradores por dia\) en: 05\/04\/2027\. RH decide/);
  });

  it('un día de descanso no cuenta para el límite', () => {
    const working = mondayToSaturday('2027-01-01', '2027-06-30');
    working.delete('2027-04-05');
    expect(evaluateDraft(base({ addDays: days, workingDays: working, dailyLimit: limit(3) })).errors).toEqual([]);
  });
});
