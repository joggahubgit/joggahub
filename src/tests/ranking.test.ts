import { describe, expect, it } from 'vitest';
import { matchesToRanking, matchesToRankingText } from '../app/lib/futevoleiLevels';
import { formatRatingDelta, ratingChartLayout, ratingEvolution, setsFromMySide, RATING_CHART } from '../app/lib/ratingChart';
import { nextQuizSport } from '../app/lib/futevoleiQuiz';

describe('entering the ranking', () => {
  it('needs 3 competitive matches', () => {
    expect(matchesToRanking(0)).toBe(3);
    expect(matchesToRanking(2)).toBe(1);
    expect(matchesToRanking(3)).toBe(0);
    expect(matchesToRanking(33)).toBe(0);
  });

  it('uses singular and plural', () => {
    expect(matchesToRankingText(1, 'futevôlei')).toBe('Falta 1 partida competitiva de futevôlei para você entrar no ranking.');
    expect(matchesToRankingText(4, 'beach tennis')).toBe('Faltam 4 partidas competitivas de beach tennis para você entrar no ranking.');
  });
});

describe('ratingEvolution', () => {
  const start = { rating: 3.5, created_at: '2026-12-01', game_id: null };
  const first = { rating: 3.9, created_at: '2026-12-02', game_id: 'g1' };
  it('has a line from the first match on', () => {
    expect(ratingEvolution([start, first]).map(p => p.rating)).toEqual([3.5, 3.9]);
  });
  it('starts from the default level when the quiz was skipped', () => {
    expect(ratingEvolution([first]).map(p => p.rating)).toEqual([1.5, 3.9]);
  });
  it('has no line before the first match', () => {
    expect(ratingEvolution([start])).toHaveLength(1);
    expect(ratingEvolution([])).toEqual([]);
  });
});

describe('rating chart', () => {
  it('keeps the match and the change of each point', () => {
    const points = ratingEvolution([
      { rating: 5.5, created_at: '2026-12-01', game_id: null },
      { rating: 5.57, created_at: '2026-12-02', game_id: 'g1' },
      { rating: 5.52, created_at: '2026-12-03', game_id: 'g2' },
    ]);
    expect(points.map(p => p.gameId)).toEqual([null, 'g1', 'g2']);
    expect(points[0].delta).toBeNull();
    expect(points.slice(1).map(p => formatRatingDelta(p.delta!))).toEqual(['+0,07', '−0,05']);
    expect(formatRatingDelta(0.001)).toBe('0,00');
  });
  it('draws every point inside the chart, even when the level never changed', () => {
    for (const ratings of [[7, 7], [0.5, 7, 3.2], [5.5, 5.57]]) {
      const { coords } = ratingChartLayout(ratings.map(rating => ({ rating })));
      for (const { x, y } of coords) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(RATING_CHART.width);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(RATING_CHART.height);
      }
    }
  });
  it('shows the score from the side of the profile owner', () => {
    expect(setsFromMySide([{ a: 18, b: 12 }], 'a')).toEqual([{ mine: 18, theirs: 12 }]);
    expect(setsFromMySide([{ a: 18, b: 12 }], 'b')).toEqual([{ mine: 12, theirs: 18 }]);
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
