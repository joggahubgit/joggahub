/** Evolution chart of a player's level, shared by the web and the mobile app. */

/** Level of who never answered the quiz — mirrors submit-game-result. */
const RATING_DEFAULT = 1.5;

export interface RatingPoint {
  rating: number;
  createdAt: string;
  /** Match that changed the level; null = starting point or manual adjustment. */
  gameId: string | null;
  /** Change since the previous point; null on the starting point. */
  delta: number | null;
}

/**
 * Points of the chart, oldest first. Who skipped the level quiz has no
 * starting point saved, so the default level is added before the first match:
 * the chart then shows from the very first match on.
 */
export function ratingEvolution(rows: { rating: number; created_at: string; game_id: string | null }[]): RatingPoint[] {
  const all = rows[0]?.game_id ? [{ rating: RATING_DEFAULT, created_at: rows[0].created_at, game_id: null }, ...rows] : rows;
  return all.map((r, i) => ({
    rating: r.rating,
    createdAt: r.created_at,
    gameId: r.game_id,
    delta: i === 0 ? null : r.rating - all[i - 1].rating,
  }));
}

/** Only the latest changes are drawn, so each point is easy to read and tap. */
export const RATING_CHART_MAX_POINTS = 5;

export const RATING_CHART = { width: 320, height: 170, left: 20, right: 46, top: 24, bottom: 14, dot: 4, bubble: 16 };

/** Position of everything in the drawing (units of RATING_CHART). Needs 2+ points. */
export function ratingChartLayout(points: { rating: number }[]) {
  const { width, height, left, right, top, bottom } = RATING_CHART;
  const values = points.map(p => p.rating);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const slack = Math.max((max - min) * 0.08, 0.02);
  const low = min - slack;
  const high = max + slack;
  const floorY = height - bottom;
  const step = (width - left - right) / (points.length - 1);
  const coords = points.map((p, i) => ({ x: left + i * step, y: floorY - ((p.rating - low) / (high - low)) * (floorY - top) }));
  const line = coords.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const last = coords[coords.length - 1];
  return {
    coords,
    line,
    area: `${line} L${last.x.toFixed(1)},${floorY} L${coords[0].x.toFixed(1)},${floorY} Z`,
    length: coords.reduce((sum, c, i) => (i ? sum + Math.hypot(c.x - coords[i - 1].x, c.y - coords[i - 1].y) : 0), 0),
    step,
    floorY,
    endX: last.x,
    gridY: [0, 1, 2, 3, 4].map(i => top + (i * (floorY - top)) / 4),
    low,
    high,
  };
}

/** 6.2 → "6,20" */
export const formatRating = (value: number): string => value.toFixed(2).replace('.', ',');

/** 0.07 → "+0,07"; a change too small to show is "0,00", without sign. */
export function formatRatingDelta(delta: number): string {
  const text = formatRating(Math.abs(delta));
  return text === '0,00' ? text : `${delta > 0 ? '+' : '−'}${text}`;
}

/** Scores with the profile's owner first, whichever team they were on. */
export const setsFromMySide = (sets: { a: number; b: number }[], myTeam: string) =>
  sets.map(s => (myTeam === 'b' ? { mine: s.b, theirs: s.a } : { mine: s.a, theirs: s.b }));
