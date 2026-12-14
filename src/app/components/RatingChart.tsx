import { useEffect, useState, type ReactNode } from 'react';
import { ChevronRight, TrendingDown, TrendingUp } from 'lucide-react';
import { wallDate } from '@/app/lib/wallClock';
import {
  RATING_CHART, RATING_CHART_MAX_POINTS, formatRating, formatRatingDelta, ratingChartLayout, setsFromMySide, type RatingPoint,
} from '@/app/lib/ratingChart';

const VIOLET = '#7c3aed';
const DATE = { day: '2-digit', month: '2-digit', year: 'numeric' } as const;

export interface ChartMatch {
  gameId: string;
  date: string | null;
  sets: { a: number; b: number }[];
  myTeam: string;
  won: boolean | null;
}

interface Props {
  points: RatingPoint[];
  matchOf: (gameId: string) => ChartMatch | undefined;
  /** The two small pictures of each side. */
  renderTeam: (gameId: string, side: 'mine' | 'theirs') => ReactNode;
  onOpenMatch: (gameId: string) => void;
}

/** What changed the level at the selected point: the match, the starting level or an adjustment. */
function PointCard({ point, matchOf, renderTeam, onOpenMatch }: Omit<Props, 'points'> & { point: RatingPoint }) {
  const match = point.gameId ? matchOf(point.gameId) : undefined;
  const date = match?.date ? wallDate(match.date, DATE) : new Date(point.createdAt).toLocaleDateString('pt-BR', DATE);
  const title = point.gameId ? 'Partida competitiva' : point.delta === null ? 'Nível inicial' : 'Ajuste de nível';
  const sets = match ? setsFromMySide(match.sets, match.myTeam) : [];
  const up = (point.delta ?? 0) >= 0;

  const header = (
    <div className="flex items-center gap-2">
      <p className="flex-1 min-w-0 truncate text-left text-sm font-semibold text-gray-900">{title}</p>
      <span className="rounded-full border border-gray-200 px-2 py-0.5 text-[11px] text-gray-500">{date}</span>
      {match && <ChevronRight className="w-4 h-4 text-gray-500" />}
    </div>
  );
  const change = point.delta !== null && (
    <div className="flex flex-col items-center justify-between py-0.5 pl-3">
      <span className="text-[11px] text-gray-500">{up ? 'Subiu' : 'Caiu'}</span>
      <span className={`text-sm font-bold ${up ? 'text-green-600' : 'text-gray-600'}`}>{formatRatingDelta(point.delta)}</span>
    </div>
  );
  const box = 'w-full min-h-[104px] rounded-xl border border-gray-200 p-3 mt-3';

  if (!match) {
    return (
      <div className={box}>
        {header}
        <div className="mt-2 flex items-center justify-between">
          <p className="text-xs text-gray-500">{point.gameId ? 'Detalhes desta partida não disponíveis.' : `Nível ${formatRating(point.rating)}`}</p>
          {change}
        </div>
      </div>
    );
  }
  return (
    <button type="button" onClick={() => onOpenMatch(match.gameId)} className={`${box} hover:border-violet-200 transition-colors`}>
      {header}
      <div className="mt-2 flex items-stretch divide-x divide-gray-100">
        <div className="flex-1 min-w-0">
          {(['mine', 'theirs'] as const).map(side => (
            <div key={side} className={`flex items-center h-8 ${side === 'theirs' ? 'border-t border-gray-100' : ''}`}>
              <div className="w-14 flex-shrink-0">{renderTeam(match.gameId, side)}</div>
              {sets.map((s, i) => {
                const wonSet = side === 'mine' ? s.mine > s.theirs : s.theirs > s.mine;
                return <span key={i} className={`flex-1 text-center text-sm ${wonSet ? 'font-bold text-gray-900' : 'text-gray-400'}`}>{s[side]}</span>;
              })}
            </div>
          ))}
        </div>
        <div className="flex flex-col items-center justify-between py-0.5 px-3">
          <span className="text-[11px] text-gray-500">{match.won ? 'Vitória' : 'Derrota'}</span>
          {match.won ? <TrendingUp className="w-5 h-5 text-green-600" /> : <TrendingDown className="w-5 h-5 text-gray-400" />}
        </div>
        {change}
      </div>
    </button>
  );
}

/** Level over time. Each point can be picked and shows the match behind the change. */
export default function RatingChart({ points: all, ...card }: Props) {
  const points = all.slice(-RATING_CHART_MAX_POINTS);
  const [picked, setPicked] = useState<number | null>(null); // null = the latest
  const [drawn, setDrawn] = useState(false);

  useEffect(() => {
    setDrawn(false);
    const t = requestAnimationFrame(() => requestAnimationFrame(() => setDrawn(true)));
    return () => cancelAnimationFrame(t);
  }, [all.length]);

  if (points.length < 2) {
    return <p className="text-xs text-gray-400 text-center py-8">A evolução aparece aqui a partir da primeira partida competitiva.</p>;
  }

  const { width: W, height: H, left, dot, bubble } = RATING_CHART;
  const { coords, line, area, step, floorY, endX, gridY, low, high } = ratingChartLayout(points);
  const selected = picked ?? points.length - 1;
  const at = coords[selected];

  return (
    <div>
      <PointCard point={points[selected]} {...card} />
      <div className="relative mt-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full h-auto" aria-hidden="true">
          <defs>
            <linearGradient id="ratingGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={VIOLET} stopOpacity={0.35} />
              <stop offset="100%" stopColor={VIOLET} stopOpacity={0} />
            </linearGradient>
          </defs>
          {gridY.map(y => <line key={y} x1={left} x2={endX} y1={y} y2={y} stroke="#e5e7eb" strokeWidth={1} strokeDasharray="6 8" />)}
          <path d={area} fill="url(#ratingGradient)" opacity={drawn ? 1 : 0} style={{ transition: 'opacity 0.6s ease-out 0.6s' }} />
          <line x1={at.x} x2={at.x} y1={at.y} y2={floorY} stroke={VIOLET} strokeWidth={1.5} strokeDasharray="4 4" opacity={drawn ? 1 : 0} />
          <path
            d={line} fill="none" stroke={VIOLET} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
            pathLength={1} strokeDasharray={1} strokeDashoffset={drawn ? 0 : 1} style={{ transition: 'stroke-dashoffset 0.9s ease-out' }}
          />
          {coords.map((c, i) => i !== selected && <circle key={i} cx={c.x} cy={c.y} r={dot} fill={VIOLET} stroke="white" strokeWidth={1.5} />)}
          <circle cx={at.x} cy={at.y} r={bubble + 5} fill={VIOLET} opacity={0.2} />
          <circle cx={at.x} cy={at.y} r={bubble} fill={VIOLET} />
          <text x={at.x} y={at.y} dy="0.35em" textAnchor="middle" fontSize={11} fontWeight={700} fill="white">{formatRating(points[selected].rating)}</text>
          <text x={W} y={gridY[0]} dy="0.35em" textAnchor="end" fontSize={10} fill="#9ca3af">{formatRating(high)}</text>
          <text x={W} y={floorY} dy="0.35em" textAnchor="end" fontSize={10} fill="#9ca3af">{formatRating(low)}</text>
        </svg>
        {coords.map((c, i) => (
          <button
            key={i}
            type="button"
            onClick={() => setPicked(i)}
            aria-pressed={i === selected}
            aria-label={`Nível ${formatRating(points[i].rating)}, ponto ${i + 1} de ${points.length}`}
            className="absolute inset-y-0 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-400"
            style={{ left: `${((c.x - Math.min(step, 40) / 2) / W) * 100}%`, width: `${(Math.min(step, 40) / W) * 100}%` }}
          />
        ))}
      </div>
      <p className="text-[11px] text-gray-400 text-center mt-1">
        Toque em um ponto para ver a partida.{all.length > points.length ? ` Mostrando as últimas ${points.length} mudanças.` : ''}
      </p>
    </div>
  );
}
