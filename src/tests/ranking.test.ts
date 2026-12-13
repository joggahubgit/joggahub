import { describe, expect, it } from 'vitest';
import { matchesToRanking, matchesToRankingText } from '../app/lib/futevoleiLevels';
import { nextQuizSport } from '../app/lib/futevoleiQuiz';

describe('entering the ranking', () => {
  it('needs 10 competitive matches', () => {
    expect(matchesToRanking(0)).toBe(10);
    expect(matchesToRanking(9)).toBe(1);
    expect(matchesToRanking(10)).toBe(0);
    expect(matchesToRanking(33)).toBe(0);
  });

  it('uses singular and plural', () => {
    expect(matchesToRankingText(1, 'futevôlei')).toBe('Falta 1 partida competitiva de futevôlei para você entrar no ranking.');
    expect(matchesToRankingText(4, 'beach tennis')).toBe('Faltam 4 partidas competitivas de beach tennis para você entrar no ranking.');
  });
});

describe('nextQuizSport', () => {
  const done = [2, 2, 2, 2, 2];
  const both = ['futevolei', 'beach_tennis'];
  it('moves on only when the current quiz is finished', () => {
    expect(nextQuizSport(both, 'futevolei', {})).toBeNull();
    expect(nextQuizSport(both, 'futevolei', { futevolei: [2, 2, 2, 2, null] })).toBeNull();
    expect(nextQuizSport(both, 'futevolei', { futevolei: done })).toBe('beach_tennis');
  });
  it('stops when every sport is answered or there is only one', () => {
    expect(nextQuizSport(both, 'futevolei', { futevolei: done, beach_tennis: done })).toBeNull();
    expect(nextQuizSport(['futevolei'], 'futevolei', { futevolei: done })).toBeNull();
  });
});
