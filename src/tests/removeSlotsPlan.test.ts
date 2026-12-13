import { describe, it, expect } from 'vitest';
import { addDaysIso, inTimeWindow, isFutureSlot, periodError, planRemoval, type PlanGame } from '../gestor/components/removeSlotsPlan';

const NOW = '2026-12-12T12:00';
const slot = (id: string, t: string) => ({ id, court_id: 'c', start_time: `${t}:00+00:00` });
const game = (o: Partial<PlanGame>): PlanGame => ({
  id: 'g', slot_id: 'a', booking_id: null, court_id: 'c', status: 'confirmed_booking',
  scheduled_at: '2026-12-15T10:00:00+00:00', scheduled_end_at: '2026-12-15T11:30:00+00:00', ...o,
});
const day = [slot('a', '2026-12-15T10:00'), slot('b', '2026-12-15T10:30'), slot('c', '2026-12-15T11:00'), slot('d', '2026-12-15T11:30')];

describe('periodError', () => {
  const T = '2026-12-13'; // hoje
  it('a partir de hoje, até 21 dias contando os dois extremos', () => {
    expect(periodError(T, T, T)).toBeNull();
    expect(periodError(T, '2027-01-02', T)).toBeNull();       // 21 dias
    expect(periodError(T, '2027-01-03', T)).toMatch('21 dias'); // 22 dias
    expect(periodError('2027-03-01', '2027-03-21', T)).toBeNull(); // mais para a frente também pode
  });
  it('recusa dias passados, datas invertidas e vazias', () => {
    expect(periodError('2026-12-12', T, T)).toMatch('antes de hoje');
    expect(periodError('2026-12-20', '2026-12-19', T)).toMatch('depois');
    expect(periodError('', T, T)).toMatch('Escolha');
  });
  it('data digitada pela metade não quebra', () => {
    expect(addDaysIso('12026-01-01', 1)).toBe('');
  });
});

describe('inTimeWindow', () => {
  it('filters the hour on every day, end exclusive', () => {
    expect(inTimeWindow('2026-12-18T17:30:00+00:00', '18:00', '20:00')).toBe(false);
    expect(inTimeWindow('2026-12-18T18:00:00+00:00', '18:00', '20:00')).toBe(true);
    expect(inTimeWindow('2026-12-18T19:30:00+00:00', '18:00', '20:00')).toBe(true);
    expect(inTimeWindow('2026-12-18T20:00:00+00:00', '18:00', '20:00')).toBe(false);
    expect(inTimeWindow('2026-12-18T23:30:00+00:00', '00:00', '23:59')).toBe(true);
  });
});

describe('remoção no mesmo dia', () => {
  it('só horários que ainda não começaram', () => {
    const at = (t: string) => isFutureSlot(`2026-12-12T${t}:00+00:00`, NOW);
    expect([at('11:30'), at('12:00'), at('12:30')]).toEqual([false, false, true]);
  });
  it('partida em andamento fica inteira na agenda', () => {
    const today = [slot('b', '2026-12-12T12:30'), slot('c', '2026-12-12T13:00')];
    const p = planRemoval(today, [], [game({ scheduled_at: '2026-12-12T11:30:00+00:00', scheduled_end_at: '2026-12-12T13:00:00+00:00' })], NOW);
    expect(p).toEqual({ free: ['c'], sessions: [], kept: ['b'] });
  });
});

describe('planRemoval', () => {
  it('keeps the three slots of a 1h30 booking together', () => {
    const p = planRemoval(day, [{ id: 'bk', slot_id: 'a', payment_status: 'paid', status: 'confirmed' }], [game({ booking_id: 'bk' })], NOW);
    expect(p.free).toEqual(['d']);
    expect(p.sessions).toEqual([{ kind: 'paid', bookingId: 'bk', gameId: 'g', slotIds: ['a', 'b', 'c'] }]);
  });
  it('booking without a game, and open game without a booking', () => {
    expect(planRemoval(day, [{ id: 'bk', slot_id: 'a', payment_status: 'pending', status: 'confirmed' }], [], NOW).sessions[0]).toMatchObject({ kind: 'pending', slotIds: ['a'] });
    expect(planRemoval(day, [], [game({ status: 'scheduled' })], NOW).sessions[0]).toMatchObject({ kind: 'game', slotIds: ['a', 'b', 'c'] });
  });
  it('never offers to cancel a session that starts outside the filter', () => {
    const p = planRemoval(day.slice(1), [], [game({})], NOW);
    expect(p).toEqual({ free: ['d'], sessions: [], kept: ['b', 'c'] });
  });
  it('keeps the history: past games and past bookings, even cancelled', () => {
    const past = [slot('a', '2026-12-01T10:00'), slot('z', '2026-12-01T12:00'), slot('f', '2026-12-01T13:00')];
    const p = planRemoval(past, [{ id: 'x', slot_id: 'z', payment_status: 'failed', status: 'cancelled' }],
      [game({ status: 'completed', scheduled_at: '2026-12-01T10:00:00+00:00', scheduled_end_at: '2026-12-01T11:30:00+00:00' })], NOW);
    expect(p).toEqual({ free: ['f'], sessions: [], kept: ['a', 'z'] });
  });
  it('a cancelled game leaves the slots free', () => {
    expect(planRemoval(day, [], [game({ status: 'cancelled' })], NOW).free).toHaveLength(4);
  });
  it('keeps the slots when the booking of the game was not found', () => {
    expect(planRemoval(day, [], [game({ booking_id: 'missing' })], NOW).kept).toEqual(['a', 'b', 'c']);
  });
});
