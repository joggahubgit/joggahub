import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { BOOKING_DURATIONS } from '../app/lib/gameConfig';

describe('durações de reserva', () => {
  it('o servidor aceita exatamente as durações que a tela oferece', () => {
    const server = readFileSync('supabase/functions/_shared/checkout.ts', 'utf8');
    const list = server.match(/durationOrNull = .*?\[([\d, ]+)\]/)?.[1].split(',').map(Number);
    expect(list).toEqual([...BOOKING_DURATIONS]);
  });
});
