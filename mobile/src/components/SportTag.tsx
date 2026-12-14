// Port of src/app/components/SportTag.tsx (web).
import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';
import { Calendar, Trophy } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { sportLabel, wallDate } from '@/lib/shared';
import palette from '../../tailwind.palette';

const STROKE = { fill: 'none', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Raquete de beach tennis (sem cordas, com furos) e bolinha. */
function BeachRacket({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...STROKE}>
      <G transform="rotate(45 12 12)">
        <Ellipse cx="12" cy="7" rx="5.5" ry="6.5" />
        <Path d="M12 13.5V23" />
        <Path d="M10 6h.01M14 6h.01M12 9h.01" />
      </G>
      <Circle cx="19" cy="19" r="1.75" />
    </Svg>
  );
}

/** Bola de futevôlei: gomos com o pentágono no centro (a de vôlei é de faixas). */
function FootvolleyBall({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...STROKE}>
      <Circle cx="12" cy="12" r="10" />
      <Path d="M12 7.2l4.6 3.3-1.8 5.4H9.2l-1.8-5.4z" fill={color} />
      <Path d="M12 7.2V2M16.6 10.5l4.9-1.6M14.8 15.9l3.1 4.2M9.2 15.9l-3.1 4.2M7.4 10.5L2.5 8.9" />
    </Svg>
  );
}

export function SportIcon({ sport, size, color }: { sport: string | null | undefined; size: number; color: string }) {
  if (sport === 'beach_tennis') return <BeachRacket size={size} color={color} />;
  if (sport === 'futevolei') return <FootvolleyBall size={size} color={color} />;
  return <Trophy size={size} color={color} />;
}

/** Selo compacto, para listas e cards pequenos. */
export function SportTag({ sport }: { sport: string | null | undefined }) {
  if (!sport) return null;
  return (
    <View className="flex-row items-center gap-1 self-start px-2 py-0.5 rounded-full bg-violet-50">
      <SportIcon sport={sport} size={13} color={palette.violet['700']} />
      <Text className="text-xs font-semibold text-violet-700">{sportLabel(sport)}</Text>
    </View>
  );
}

/** Faixa no topo do card: a modalidade de um lado, a situação do outro. `large` nas telas de revisão e confirmação. */
export function SportStrip({ sport, right, large = false }: { sport: string | null | undefined; right?: ReactNode; large?: boolean }) {
  return (
    <View className={`flex-row items-center justify-between gap-3 border-b border-violet-100 bg-violet-50 ${large ? 'px-5 py-2.5' : 'px-4 py-2'}`}>
      <View className="flex-row items-center gap-2 flex-1">
        {large ? (
          <View className="w-8 h-8 rounded-full bg-violet-600 items-center justify-center">
            <SportIcon sport={sport} size={18} color="#ffffff" />
          </View>
        ) : sport ? (
          <SportIcon sport={sport} size={16} color={palette.violet['600']} />
        ) : (
          <Calendar size={16} color={palette.violet['600']} />
        )}
        <View className="flex-1">
          {large && <Text className="text-[12px] text-gray-500">Modalidade</Text>}
          <Text className={`font-bold ${large ? 'text-base text-gray-900' : 'text-sm text-violet-700'}`} numberOfLines={1}>
            {sport ? sportLabel(sport) : 'Reserva de quadra'}
          </Text>
        </View>
      </View>
      {right}
    </View>
  );
}

const part = (iso: string, o: Intl.DateTimeFormatOptions) => wallDate(iso, o).replace('.', '').replace(/^./, c => c.toUpperCase());

/** Dia da partida em destaque, à esquerda do card. */
export function DateTile({ iso }: { iso: string }) {
  return (
    <View className="w-12 self-start rounded-lg bg-gray-100 py-1 items-center">
      <Text className="text-[11px] text-gray-500">{part(iso, { weekday: 'short' })}</Text>
      <Text className="text-lg font-bold text-gray-900">{part(iso, { day: 'numeric' })}</Text>
      <Text className="text-[11px] text-gray-500">{part(iso, { month: 'short' })}</Text>
    </View>
  );
}
