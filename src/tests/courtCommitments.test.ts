import { describe, expect, it } from 'vitest';
import { commitmentTotal, describeCommitments } from '@/gestor/components/courtCommitments';

describe('courtCommitments', () => {
  it('soma tudo que ainda vai acontecer na quadra', () => {
    expect(commitmentTotal({ games: 2, bookings: 1, classes: 3 })).toBe(6);
    expect(commitmentTotal({ games: 0, bookings: 0, classes: 0 })).toBe(0);
  });

  it('descreve em português, com plural', () => {
    expect(describeCommitments({ games: 1, bookings: 0, classes: 0 })).toBe('1 partida');
    expect(describeCommitments({ games: 2, bookings: 0, classes: 1 })).toBe('2 partidas e 1 aula/day use');
    expect(describeCommitments({ games: 2, bookings: 3, classes: 2 })).toBe('2 partidas, 3 reservas e 2 aulas/day use');
  });
});
