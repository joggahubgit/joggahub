import { describe, expect, it } from 'vitest';
import { balanceLines, balanceSummary, quoteMissText, shortDay, dueDeadlineLabel, type ClassQuote, type PlanTerms } from '../app/lib/membershipPlans';
import { priceWithPlan } from '../app/components/memberships/PlanCoverage';

const terms: PlanTerms = {
  name: 'Vida Ativa', includes_classes: true, classes_per_day: null, classes_per_week: 1, classes_per_month: 5,
  sports: null, includes_day_use: false, day_use_per_month: null,
};
const used = { month_start: '2026-12-14', month_end: '2027-01-14', day: 0, week: 1, month: 2, day_use: 0 };
const quote = (covered: number, total: number, due: number, reason: 'week' | 'month' = 'week'): ClassQuote => ({
  membership_id: 'm', plan: 'Vida Ativa', kind: 'class', total, covered, due,
  sessions: Array.from({ length: total }, (_, i) => ({ id: String(i), starts_at: '', covered: i < covered, reason: i < covered ? null : reason })),
});

describe('saldo do plano', () => {
  it('mostra só os limites que o plano tem', () => {
    expect(balanceLines(terms, used)).toEqual([
      { label: 'Aulas no mês', left: 3, limit: 5 },
      { label: 'Aulas nesta semana', left: 0, limit: 1 },
    ]);
    expect(balanceSummary(terms, used)).toBe('3 de 5 aulas restantes no mês');
  });
  it('nunca fica negativo e fala de day use', () => {
    expect(balanceLines(terms, { ...used, month: 9 })[0].left).toBe(0);
    const t = { ...terms, classes_per_week: null, classes_per_month: null, classes_per_day: 1, includes_day_use: true };
    expect(balanceSummary(t, used)).toBe('1 de 1 aula restante hoje · day use ilimitado');
    expect(balanceSummary({ ...t, day_use_per_month: 4 }, { ...used, day_use: 1 })).toContain('3 de 4 day use');
  });
  it('datas', () => {
    expect(shortDay('2027-01-14')).toBe('14/01');
    expect(dueDeadlineLabel('2026-12-19T17:00:00Z')).toBe('19/12 às 14:00');
  });
});

describe('preço com o plano', () => {
  it('sem plano ou sem saldo: preço cheio + taxa', () => {
    expect(priceWithPlan(100, null)).toMatchObject({ covered: 0, free: false, price: 100, fee: 10.5, total: 110.5 });
    expect(priceWithPlan(100, quote(0, 2, 100)).total).toBe(110.5);
  });
  it('tudo coberto: nada a pagar, nem taxa', () => {
    expect(priceWithPlan(100, quote(2, 2, 0))).toMatchObject({ free: true, fee: 0, total: 0 });
  });
  it('parte coberta: só a diferença', () => {
    expect(priceWithPlan(200, quote(3, 4, 50))).toMatchObject({ covered: 3, free: false, price: 50, fee: 6.5, total: 56.5 });
    expect(quoteMissText(quote(3, 4, 50, 'month'))).toContain('saldo de aulas do mês acabou');
  });
});
