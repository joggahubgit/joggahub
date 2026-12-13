// Port of src/app/components/OpenGameCard.tsx (web). Used on Home.
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Clock, Handshake, Trophy, Users } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import type { OpenGame } from '@/features/games/api';
import { formatBRL, gameTypeLabel, isFriendly, wallDate, wallTime } from '@/lib/shared';
import palette from '../../tailwind.palette';

const SPORT_LABELS: Record<string, string> = {
  football: 'Society', society: 'Society', futsal: 'Futsal',
  tennis: 'Tênis', padel: 'Padel', basketball: 'Basquete',
  volleyball: 'Vôlei', beach_tennis: 'Beach Tennis', futevolei: 'Futevôlei',
};

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function OpenGameCard({ game }: { game: OpenGame }) {
  const left = game.maxPlayers - game.currentPlayers;
  const TypeIcon = isFriendly(game.gameType) ? Handshake : Trophy;
  const day = capitalize(wallDate(game.scheduledAt, { weekday: 'short', day: 'numeric', month: 'short' }));
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/game/[id]', params: { id: game.id } })}
      className="bg-white border border-violet-200 rounded-xl p-4"
    >
      <View className="flex-row items-start justify-between mb-3">
        <View className="flex-1">
          <View className="flex-row items-center gap-1 mb-0.5">
            <TypeIcon size={14} color={palette.violet['600']} />
            <Text className="text-[11px] font-bold uppercase tracking-wide text-violet-600 flex-shrink" numberOfLines={1}>
              Partida aberta · {gameTypeLabel(game.gameType)}
            </Text>
          </View>
          <Text className="font-bold text-gray-900 text-base" numberOfLines={1}>{game.venueName || '—'}</Text>
          <Text className="text-sm text-gray-500" numberOfLines={1}>
            {game.courtName}
            {SPORT_LABELS[game.sport] ? ` · ${SPORT_LABELS[game.sport]}` : ''}
          </Text>
        </View>
        <View className="items-end ml-2">
          <Text className="text-xl font-bold text-violet-600">{formatBRL(Number(game.pricePerPlayer))}</Text>
          <Text className="text-xs text-gray-400">por pessoa</Text>
        </View>
      </View>

      <View className="flex-row items-center gap-1.5 mb-3">
        <Clock size={16} color={palette.gray['600']} />
        <Text className="text-sm text-gray-600">
          {day} · {wallTime(game.scheduledAt)}
          {game.endsAt ? `–${wallTime(game.endsAt)}` : ''}
        </Text>
      </View>

      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-2">
          <Users size={16} color={palette.gray['400']} />
          <Text className="text-sm font-semibold text-gray-900">
            {game.currentPlayers}/{game.maxPlayers}
          </Text>
          <Text className="text-sm text-gray-500">jogadores</Text>
        </View>
        <View className="px-2.5 py-1 bg-green-100 rounded-full">
          <Text className="text-green-700 text-xs font-bold">
            {left} {left === 1 ? 'vaga' : 'vagas'}
          </Text>
        </View>
      </View>

      <View className="mt-3 flex-row gap-1">
        {Array.from({ length: game.maxPlayers }).map((_, i) => (
          <View key={i} className={`flex-1 h-1.5 rounded-full ${i < game.currentPlayers ? 'bg-violet-600' : 'bg-gray-200'}`} />
        ))}
      </View>
    </Pressable>
  );
}
