import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { bookingPrice, openForWhole } from '../app/lib/courtPricing';

const MON = '2026-12-14';
const slots = (day: string, from: number, to: number) => Array.from({ length: (to - from) / 30 }, (_, i) => {
  const t = (m: number) => `${day}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00+00:00`;
  return { start_time: t(from + i * 30), end_time: t(from + (i + 1) * 30) };
});

describe('preço da reserva', () => {
  it('servidor usa exatamente a mesma regra do site e do app', () => {
    const read = (f: string) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
    expect(read('supabase/functions/_shared/courtPricing.ts')).toBe(read('src/app/lib/courtPricing.ts'));
  });
  it('1ª hora + hora adicional', () => {
    expect([60, 90, 120, 150, 180].map(d => bookingPrice(180, 120, d))).toEqual([180, 240, 300, 360, 420]);
    expect([60, 90, 120].map(d => bookingPrice(180, 150, d))).toEqual([180, 255, 330]);
  });
  it('sem hora adicional, todas as horas custam o mesmo', () => {
    expect([60, 90, 120].map(d => bookingPrice(150, null, d))).toEqual([150, 225, 300]);
    expect(bookingPrice(99.9, undefined, 90)).toBe(149.85);
  });
});

describe('fechamento', () => {
  it('nenhuma partida passa do fechamento', () => {
    const day = slots(MON, 21 * 60, 23 * 60);
    expect(openForWhole(day, `${MON}T21:00:00`, 120)).toBe(true);
    expect(openForWhole(day, `${MON}T21:30:00`, 120)).toBe(false);
    expect(openForWhole(day, `${MON}T22:30:00`, 60)).toBe(false);
  });
  it('um buraco no meio (horário removido) também impede', () => {
    const day = [...slots(MON, 18 * 60, 19 * 60), ...slots(MON, 19 * 60 + 30, 22 * 60)];
    expect(openForWhole(day, `${MON}T18:00:00`, 60)).toBe(true);
    expect(openForWhole(day, `${MON}T18:00:00`, 90)).toBe(false);
  });
  it('quadra aberta até meia-noite', () => {
    const day = [{ start_time: `${MON}T23:00:00+00:00`, end_time: '2026-12-15T00:00:00+00:00' }];
    expect(openForWhole(day, `${MON}T23:00:00`, 60)).toBe(true);
    expect(openForWhole(day, `${MON}T23:00:00`, 90)).toBe(false);
  });
});
