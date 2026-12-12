import { describe, it, expect } from 'vitest';
import { planCreation, type ExistingSlot } from '../gestor/components/createSlotsPlan';

const at = (day: string, start: string, end: string) => ({ start_time: `${day}T${start}:00`, end_time: `${day}T${end}:00` });
const old = (id: string, day: string, start: string, end: string, is_available = true): ExistingSlot =>
  ({ id, is_available, start_time: `${day}T${start}:00+00:00`, end_time: `${day}T${end}:00+00:00` });

const SEG = '2026-12-14';
const TER = '2026-12-15';

describe('planCreation', () => {
  it('cria tudo quando não há nada', () => {
    const wanted = [at(SEG, '08:00', '08:30'), at(SEG, '08:30', '09:00')];
    expect(planCreation(wanted, [], new Set())).toEqual({ replace: [], insert: wanted });
  });

  it('não mexe em outros horários nem em outros dias', () => {
    const existing = [old('manha', SEG, '08:00', '08:30'), old('terca', TER, '18:00', '18:30')];
    const plan = planCreation([at(SEG, '18:00', '18:30')], existing, new Set());
    expect(plan.replace).toEqual([]);
    expect(plan.insert).toHaveLength(1);
  });

  it('troca o horário livre que está no mesmo lugar (novo preço)', () => {
    const plan = planCreation([at(SEG, '08:00', '08:30')], [old('a', SEG, '08:00', '08:30')], new Set());
    expect(plan).toMatchObject({ replace: ['a'], insert: [{ start_time: `${SEG}T08:00:00` }] });
  });

  it('não troca reservado nem bloqueado, e não cria por cima', () => {
    const existing = [old('reserva', SEG, '08:00', '08:30'), old('bloqueio', SEG, '09:00', '10:00', false)];
    const wanted = [at(SEG, '08:00', '08:30'), at(SEG, '08:30', '09:00'), at(SEG, '09:00', '09:30'), at(SEG, '09:30', '10:00')];
    const plan = planCreation(wanted, existing, new Set(['reserva']));
    expect(plan.replace).toEqual([]);
    expect(plan.insert.map(s => s.start_time.substring(11, 16))).toEqual(['08:30']);
  });
});
