import { describe, expect, it } from 'vitest';
import { bookableSports, courtSports, gameSport } from '@/app/lib/gameConfig';
import { isValidDay, parseWeeklyHours, weeklyHoursText, type WeeklyHours } from '@/app/lib/openingHours';

describe('modalidades da quadra', () => {
  it('quadra antiga (sem lista) tem só a principal', () => {
    expect(courtSports({ sport_type: 'futevolei', sport_types: null })).toEqual(['futevolei']);
    expect(courtSports({ sport_type: 'futevolei' })).toEqual(['futevolei']);
    expect(courtSports(null)).toEqual([]);
  });
  it('a principal vem primeiro e lista desatualizada é ignorada', () => {
    expect(courtSports({ sport_type: 'beach_tennis', sport_types: ['futevolei', 'beach_tennis'] })).toEqual(['beach_tennis', 'futevolei']);
    expect(courtSports({ sport_type: 'society', sport_types: ['futevolei'] })).toEqual(['society']);
  });
  it('jogador só vê as modalidades ativas', () => {
    expect(bookableSports({ sport_type: 'futevolei', sport_types: ['futevolei', 'society', 'beach_tennis'] })).toEqual(['futevolei', 'beach_tennis']);
  });
  it('vale a modalidade da partida; a da quadra só cobre registros antigos', () => {
    expect(gameSport('beach_tennis', 'futevolei')).toBe('beach_tennis');
    expect(gameSport('football', 'futevolei')).toBe('futevolei');
    expect(gameSport(null, 'futsal')).toBe('futsal');
    expect(gameSport('football', undefined)).toBe('football');
  });
});

describe('horário de funcionamento', () => {
  const h = (open: string, close: string) => ({ open, close });
  it('agrupa dias vizinhos iguais, começando na segunda', () => {
    const week: WeeklyHours = [null, h('08:00', '22:00'), h('08:00', '22:00'), h('08:00', '22:00'), h('08:00', '22:00'), h('08:00', '23:00'), h('08:00', '23:00')];
    expect(weeklyHoursText(week)).toBe('Seg a Qui: 08:00 às 22:00\nSex e Sáb: 08:00 às 23:00\nDom: Fechado');
  });
  it('todos iguais viram uma linha', () => {
    expect(weeklyHoursText(Array(7).fill(h('07:00', '00:00')))).toBe('Seg a Dom: 07:00 às 00:00');
  });
  it('fechamento depois da abertura; 00:00 é o fim do dia', () => {
    expect(isValidDay(h('08:00', '00:00'))).toBe(true);
    expect(isValidDay(h('08:00', '08:00'))).toBe(false);
    expect(isValidDay(h('22:00', '08:00'))).toBe(false);
  });
  it('lê do banco e ignora formato estranho', () => {
    expect(parseWeeklyHours(null)).toBeNull();
    expect(parseWeeklyHours([null])).toBeNull();
    expect(parseWeeklyHours([null, h('08:00', '22:00'), null, null, null, null, {}])?.[1]).toEqual(h('08:00', '22:00'));
  });
});
