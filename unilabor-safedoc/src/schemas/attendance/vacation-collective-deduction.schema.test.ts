import { describe, expect, it } from 'vitest';
import { calendarDaySchema, calendarDaysDeductionSchema } from './vacation-mgmt.schema';

describe('dias colectivos que descuentan o no', () => {
  it('el alta acepta deducts_vacation opcional', () => {
    const base = { day_date: '2027-12-24', kind: 'collective', label: 'Nochebuena' };
    expect(calendarDaySchema.parse(base)).not.toHaveProperty('deducts_vacation');
    expect(calendarDaySchema.parse({ ...base, deducts_vacation: false }).deducts_vacation).toBe(false);
    expect(calendarDaySchema.safeParse({ ...base, deducts_vacation: 'no' }).success).toBe(false);
  });

  it('el cambio exige ids y el valor booleano', () => {
    expect(calendarDaysDeductionSchema.safeParse({ ids: [4, 5], deducts_vacation: false }).success).toBe(true);
    expect(calendarDaysDeductionSchema.safeParse({ ids: [], deducts_vacation: false }).success).toBe(false);
    expect(calendarDaysDeductionSchema.safeParse({ ids: [4] }).success).toBe(false);
  });
});
