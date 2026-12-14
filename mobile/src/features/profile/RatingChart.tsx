// Port of src/app/components/RatingChart.tsx (web): level over time, each point
// can be picked and shows the match behind the change.
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import { ChevronRight, TrendingDown, TrendingUp } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import {
  RATING_CHART,
  RATING_CHART_MAX_POINTS,
  formatRating,
  formatRatingDelta,
  ratingChartLayout,
  setsFromMySide,
  wallDate,
  type RatingPoint,
} from '@/lib/shared';
import type { MatchSummary } from './api';
import palette from '../../../tailwind.palette';

const VIOLET = '#7c3aed'; // the web hardcodes this hex in the SVGs
const AnimatedPath = Animated.createAnimatedComponent(Path);
const DATE = { day: '2-digit', month: '2-digit', year: 'numeric' } as const;

interface Props {
  points: RatingPoint[];
  matchOf: (gameId: string) => MatchSummary | undefined;
  /** The two small pictures of each side. */
  renderTeam: (match: MatchSummary, side: 'mine' | 'theirs') => ReactNode;
  onOpenMatch: (gameId: string) => void;
}

function PointCard({ point, matchOf, renderTeam, onOpenMatch }: Omit<Props, 'points'> & { point: RatingPoint }) {
  const match = point.gameId ? matchOf(point.gameId) : undefined;
  const date = match?.date ? wallDate(match.date, DATE) : new Date(point.createdAt).toLocaleDateString('pt-BR', DATE);
  const title = point.gameId ? 'Partida competitiva' : point.delta === null ? 'Nível inicial' : 'Ajuste de nível';
  const sets = match ? setsFromMySide(match.sets, match.myTeam) : [];
  const up = (point.delta ?? 0) >= 0;

  const header = (
    <View className="flex-row items-center gap-2">
      <Text className="flex-1 text-sm font-semibold text-gray-900" numberOfLines={1}>
        {title}
      </Text>
      <View className="rounded-full border border-gray-200 px-2 py-0.5">
        <Text className="text-[11px] text-gray-500">{date}</Text>
      </View>
      {match && <ChevronRight size={16} color={palette.gray['500']} />}
    </View>
  );
  const change = point.delta !== null && (
    <View className={`items-center justify-between py-0.5 pl-3 ${match ? 'border-l border-gray-100' : ''}`}>
      <Text className="text-[11px] text-gray-500">{up ? 'Subiu' : 'Caiu'}</Text>
      <Text className={`text-sm font-bold ${up ? 'text-green-600' : 'text-gray-600'}`}>{formatRatingDelta(point.delta)}</Text>
    </View>
  );

  if (!match) {
    return (
      <View className="rounded-xl border border-gray-200 p-3 mt-3" style={{ minHeight: 104 }}>
        {header}
        <View className="mt-2 flex-row items-center justify-between">
          <Text className="text-xs text-gray-500 flex-1">
            {point.gameId ? 'Detalhes desta partida não disponíveis.' : `Nível ${formatRating(point.rating)}`}
          </Text>
          {change}
        </View>
      </View>
    );
  }
  return (
    <Pressable onPress={() => onOpenMatch(match.gameId)} accessibilityRole="button" className="rounded-xl border border-gray-200 p-3 mt-3" style={{ minHeight: 104 }}>
      {header}
      <View className="mt-2 flex-row items-stretch">
        <View className="flex-1">
          {(['mine', 'theirs'] as const).map(side => (
            <View key={side} className={`flex-row items-center h-8 ${side === 'theirs' ? 'border-t border-gray-100' : ''}`}>
              <View className="w-14">{renderTeam(match, side)}</View>
              {sets.map((s, i) => {
                const wonSet = side === 'mine' ? s.mine > s.theirs : s.theirs > s.mine;
                return (
                  <Text key={i} className={`flex-1 text-center text-sm ${wonSet ? 'font-bold text-gray-900' : 'text-gray-400'}`}>
                    {s[side]}
                  </Text>
                );
              })}
            </View>
          ))}
        </View>
        <View className="items-center justify-between py-0.5 px-3 border-l border-gray-100">
          <Text className="text-[11px] text-gray-500">{match.won ? 'Vitória' : 'Derrota'}</Text>
          {match.won ? <TrendingUp size={20} color={palette.green['600']} /> : <TrendingDown size={20} color={palette.gray['400']} />}
        </View>
        {change}
      </View>
    </Pressable>
  );
}

export function RatingChart({ points: all, ...card }: Props) {
  const points = all.slice(-RATING_CHART_MAX_POINTS);
  const [picked, setPicked] = useState<number | null>(null); // null = the latest
  const [draw] = useState(() => new Animated.Value(0));
  useEffect(() => {
    draw.setValue(0);
    Animated.timing(draw, { toValue: 1, duration: 1200, easing: Easing.out(Easing.quad), useNativeDriver: false }).start();
  }, [all.length, draw]);

  if (points.length < 2) {
    return <Text className="text-xs text-gray-400 text-center py-8">A evolução aparece aqui a partir da primeira partida competitiva.</Text>;
  }

  const { width: W, height: H, left, dot, bubble } = RATING_CHART;
  const { coords, line, area, length, step, floorY, endX, gridY, low, high } = ratingChartLayout(points);
  const selected = Math.min(picked ?? points.length - 1, points.length - 1);
  const at = coords[selected];
  const hit = Math.min(step, 40);
  // Same timings as the web: line 0–0.9s, area fades in from 0.6s.
  const dashOffset = draw.interpolate({ inputRange: [0, 0.75, 1], outputRange: [length, 0, 0] });
  const areaOpacity = draw.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0, 1] });

  return (
    <View>
      <PointCard point={points[selected]} {...card} />
      <View className="mt-2" style={{ width: '100%', aspectRatio: W / H }}>
        <Svg viewBox={`0 0 ${W} ${H}`} width="100%" height="100%">
          <Defs>
            <LinearGradient id="ratingGradient" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={VIOLET} stopOpacity={0.35} />
              <Stop offset="100%" stopColor={VIOLET} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {gridY.map(y => (
            <Line key={y} x1={left} x2={endX} y1={y} y2={y} stroke={palette.gray['200']} strokeWidth={1} strokeDasharray={[6, 8]} />
          ))}
          <AnimatedPath d={area} fill="url(#ratingGradient)" opacity={areaOpacity} />
          <Line x1={at.x} x2={at.x} y1={at.y} y2={floorY} stroke={VIOLET} strokeWidth={1.5} strokeDasharray={[4, 4]} />
          <AnimatedPath d={line} fill="none" stroke={VIOLET} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={[length, length]} strokeDashoffset={dashOffset} />
          {coords.map((c, i) => (i === selected ? null : <Circle key={i} cx={c.x} cy={c.y} r={dot} fill={VIOLET} stroke="white" strokeWidth={1.5} />))}
          <Circle cx={at.x} cy={at.y} r={bubble + 5} fill={VIOLET} opacity={0.2} />
          <Circle cx={at.x} cy={at.y} r={bubble} fill={VIOLET} />
          <SvgText x={at.x} y={at.y + 4} textAnchor="middle" fontSize={11} fontWeight="700" fill="white">
            {formatRating(points[selected].rating)}
          </SvgText>
          <SvgText x={W} y={gridY[0] + 3.5} textAnchor="end" fontSize={10} fill={palette.gray['400']}>
            {formatRating(high)}
          </SvgText>
          <SvgText x={W} y={floorY + 3.5} textAnchor="end" fontSize={10} fill={palette.gray['400']}>
            {formatRating(low)}
          </SvgText>
        </Svg>
        {coords.map((c, i) => (
          <Pressable
            key={i}
            onPress={() => setPicked(i)}
            accessibilityRole="button"
            accessibilityState={{ selected: i === selected }}
            accessibilityLabel={`Nível ${formatRating(points[i].rating)}, ponto ${i + 1} de ${points.length}`}
            style={{ position: 'absolute', top: 0, bottom: 0, left: `${((c.x - hit / 2) / W) * 100}%`, width: `${(hit / W) * 100}%` }}
          />
        ))}
      </View>
      <Text className="text-[11px] text-gray-400 text-center mt-1">
        Toque em um ponto para ver a partida.{all.length > points.length ? ` Mostrando as últimas ${points.length} mudanças.` : ''}
      </Text>
    </View>
  );
}
