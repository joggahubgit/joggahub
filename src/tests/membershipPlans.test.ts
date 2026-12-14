import { describe, expect, it } from 'vitest';
import {
  classLimitsText, clubNet, discountedPrice, draftFromPlan, firstMonthDiscount, inCommitment, membershipIsUsable,
  membershipStatusLabel, parseMoney, planErrors, planExcludesText, planIncludes, planRow, type MembershipPlan, type PlanDraft,
} from '../app/lib/membershipPlans';

const draft = (over: Partial<PlanDraft> = {}): PlanDraft => ({
  ...draftFromPlan(null), name: 'Vida Ativa', includes_classes: true, classes_per_week: '1', classes_per_month: '5',
  prices: [{ months: '0', price: '329,50' }, { months: '12', price: '249,50' }], ...over,
});

describe('editor do plano', () => {
  it('novo plano não inclui nada por padrão', () => {
    const d = draftFromPlan(null);
    expect(d.includes_classes).toBe(false);
    expect(d.day_use).toBe('none');
    expect(planErrors(d).length).toBeGreaterThan(0);
  });
  it('aceita o plano da Arena da Vila e grava em ordem', () => {
    const d = draft({ prices: [{ months: '12', price: '249,50' }, { months: '0', price: '329,50' }] });
    expect(planErrors(d)).toEqual([]);
    const row = planRow(d);
    expect(row.prices).toEqual([{ months: 0, price: 329.5 }, { months: 12, price: 249.5 }]);
    expect(row).toMatchObject({ classes_per_day: null, classes_per_week: 1, classes_per_month: 5, includes_day_use: false, sports: null });
  });
  it('recusa período repetido, 1 mês, preço vazio e limites trocados', () => {
    expect(planErrors(draft({ prices: [{ months: '4', price: '10' }, { months: '4', price: '20' }] }))).toHaveLength(1);
    expect(planErrors(draft({ prices: [{ months: '1', price: '10' }] }))).toHaveLength(1);
    expect(planErrors(draft({ prices: [{ months: '', price: '10' }] }))).toHaveLength(1);
    expect(planErrors(draft({ prices: [{ months: '0', price: '' }] }))).toHaveLength(1);
    expect(planErrors(draft({ classes_per_week: '6' }))).toHaveLength(1);
    expect(planErrors(draft({ classes_per_week: '', classes_per_month: '' }))).toHaveLength(1);
  });
  it('day use: quantidade, ilimitado, e desligar aulas limpa os limites', () => {
    expect(planErrors(draft({ day_use: 'limited' }))).toHaveLength(1);
    const row = planRow(draft({ includes_classes: false, day_use: 'unlimited', day_use_per_month: '3' }));
    expect(row).toMatchObject({ classes_per_week: null, includes_day_use: true, day_use_per_month: null });
  });
  it('desconto só para fidelidade precisa de um período com fidelidade', () => {
    const d = { discount: true, discount_percent: '50', prices: [{ months: '0', price: '100' }] };
    expect(planErrors(draft(d))).toHaveLength(1);
    expect(planErrors(draft({ ...d, discount_needs_term: false }))).toEqual([]);
  });
  it('lê dinheiro digitado de várias formas', () => {
    expect(parseMoney('329,50')).toBe(329.5);
    expect(parseMoney('329.50')).toBe(329.5);
    expect(parseMoney('1.329,50')).toBe(1329.5);
    expect(parseMoney('1.329')).toBe(1329);
    expect(parseMoney('R$ 40')).toBe(40);
    expect(parseMoney('abc')).toBeNaN();
    expect(parseMoney('')).toBeNaN();
  });
});

describe('textos e valores', () => {
  const terms = { name: 'x', includes_classes: true, classes_per_day: 1, classes_per_week: null, classes_per_month: 9, sports: ['futevolei'], includes_day_use: false, day_use_per_month: null };
  it('mostra o que inclui e o que é pago à parte', () => {
    expect(classLimitsText(terms)).toBe('1 por dia · 9 por mês');
    expect(planIncludes(terms, () => 'Futevôlei')).toEqual(['Aulas com professor: até 1 por dia · 9 por mês', 'Modalidades: Futevôlei']);
    expect(planExcludesText(terms)).toBe('Reservas de quadra, jogos abertos e day use são pagos à parte, como qualquer jogador.');
    expect(planExcludesText({ ...terms, includes_day_use: true })).toBe('Reservas de quadra e jogos abertos são pagos à parte, como qualquer jogador.');
  });
  it('desconto do primeiro mês vale até a data e só com fidelidade', () => {
    const p = { first_month_discount_percent: 50, first_month_discount_until: '2026-12-31', first_month_discount_needs_term: true };
    expect(firstMonthDiscount(p, 4, '2026-12-31')).toBe(50);
    expect(firstMonthDiscount(p, 4, '2027-01-01')).toBe(0);
    expect(firstMonthDiscount(p, 0, '2026-12-14')).toBe(0);
    expect(firstMonthDiscount({ ...p, first_month_discount_needs_term: false }, 0, '2026-12-14')).toBe(50);
    expect(discountedPrice(329.5, 50)).toBe(164.75);
    expect(discountedPrice(99.99, 50)).toBe(49.99);
  });
  it('a taxa sai do clube', () => {
    expect(clubNet(329.5)).toBe(303.14);
    expect(clubNet(100, 6)).toBe(94);
  });
});

describe('situação da assinatura', () => {
  const now = new Date('2026-12-14T12:00:00Z');
  it('recusado vale por 7 dias e depois suspende', () => {
    const m = { status: 'past_due' as const, ends_at: null, past_due_since: '2026-12-08T12:00:00Z' };
    expect(membershipIsUsable(m, now)).toBe(true);
    expect(membershipStatusLabel(m, now).label).toBe('Pagamento recusado');
    const late = { ...m, past_due_since: '2026-12-07T12:00:00Z' };
    expect(membershipIsUsable(late, now)).toBe(false);
    expect(membershipStatusLabel(late, now).label).toBe('Plano suspenso');
  });
  it('fidelidade e término marcado', () => {
    expect(inCommitment({ commitment_ends_at: '2027-04-14T00:00:00Z' }, now)).toBe(true);
    expect(inCommitment({ commitment_ends_at: null }, now)).toBe(false);
    // 01:00 UTC ainda é o dia anterior em Brasília
    expect(membershipStatusLabel({ status: 'active', ends_at: '2027-01-15T01:00:00Z', past_due_since: null }, now).label).toBe('Termina em 14/01/2027');
  });
  it('abrir e salvar um plano sem mexer não muda nada', () => {
    const plan = {
      id: '1', venue_id: 'v', name: 'Ritmo', description: null, prices: [{ months: 0, price: 429 }, { months: 8, price: 389.9 }],
      includes_classes: true, classes_per_day: null, classes_per_week: 2, classes_per_month: 9, sports: ['beach_tennis'],
      includes_day_use: true, day_use_per_month: 2, first_month_discount_percent: 50, first_month_discount_until: '2026-12-31',
      first_month_discount_needs_term: true, is_active: true, sort_order: 0,
    } satisfies MembershipPlan;
    const { id: _i, venue_id: _v, sort_order: _s, ...rest } = plan;
    expect(planRow(draftFromPlan(plan))).toEqual(rest);
  });
});
