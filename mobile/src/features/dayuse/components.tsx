// Port of the cards in src/app/components/dayuse/dayUse.tsx (web).
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { Clock, Sun, Users } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { SportStrip } from '@/components/SportTag';
import { CLASSES_ENABLED } from '@/lib/features';
import { formatBRL, wallDate, wallTime } from '@/lib/shared';
import { fetchOpenDayUses, type DayUseCard } from './api';
import palette from '../../../tailwind.palette';

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Card no mesmo estilo dos jogos abertos, com o selo "Day use". */
export function DayUseListCard({ d, compact, distance }: { d: DayUseCard; compact?: boolean; distance?: string }) {
  const left = d.capacity - d.enrolled;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/day-use/[id]', params: { id: d.id } })}
      className={`bg-white border border-sky-200 overflow-hidden ${compact ? 'rounded-xl' : 'rounded-2xl'}`}
    >
      <SportStrip sport={d.sport} right={
        <View className="flex-row items-center gap-1 px-2 py-0.5 rounded-full bg-sky-100">
          <Sun size={14} color={palette.sky['700']} />
          <Text className="text-xs font-semibold text-sky-700">Day use</Text>
        </View>
      } />
      <View className="p-4">
        <View className="flex-row items-start justify-between mb-3">
          <View className="flex-1">
            <Text className="font-bold text-gray-900 text-base" numberOfLines={1}>{d.venueName}</Text>
            <View className="flex-row">
              <Text className="text-sm text-gray-500 shrink" numberOfLines={1}>{d.courtName}</Text>
              {!!distance && <Text className="text-sm text-gray-500 shrink-0"> · {distance}</Text>}
            </View>
          </View>
          <View className="items-end ml-2">
            <Text className="text-xl font-bold text-sky-600">{formatBRL(d.price)}</Text>
            <Text className="text-xs text-gray-400">por pessoa</Text>
          </View>
        </View>
        <View className="flex-row items-center gap-1.5 mb-3">
          <Clock size={16} color={palette.gray['600']} />
          <Text className="text-sm text-gray-600">
            {capitalize(wallDate(d.startsAt, { weekday: 'short', day: 'numeric', month: 'short' }))} · {wallTime(d.startsAt)}–{wallTime(d.endsAt)}
          </Text>
        </View>
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-2">
            <Users size={16} color={palette.gray['400']} />
            <Text className="text-sm font-semibold text-gray-900">{d.enrolled}/{d.capacity}</Text>
            <Text className="text-sm text-gray-500">jogadores</Text>
          </View>
          <View className={`px-2.5 py-1 rounded-full ${left > 0 ? 'bg-green-100' : 'bg-red-100'}`}>
            <Text className={`text-xs font-bold ${left > 0 ? 'text-green-700' : 'text-red-600'}`}>{left > 0 ? `${left} ${left === 1 ? 'vaga' : 'vagas'}` : 'Completo'}</Text>
          </View>
        </View>
        <View className="mt-3 flex-row gap-1">
          {Array.from({ length: d.capacity }).map((_, i) => (
            <View key={i} className={`flex-1 h-1.5 rounded-full ${i < d.enrolled ? 'bg-sky-500' : 'bg-gray-200'}`} />
          ))}
        </View>
      </View>
    </Pressable>
  );
}

/** Aba "Jogos Abertos" da quadra: day uses do clube no dia escolhido. */
export function CourtDayUses({ courtIds, date }: { courtIds: string[]; date: string }) {
  const q = useQuery({ queryKey: ['dayUses', date], queryFn: () => fetchOpenDayUses(date), enabled: CLASSES_ENABLED });
  const items = (q.data ?? []).filter(d => courtIds.includes(d.courtId));
  if (!items.length) return null;
  return <View className="gap-3">{items.map(d => <DayUseListCard key={d.id} d={d} />)}</View>;
}
