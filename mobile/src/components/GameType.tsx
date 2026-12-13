// Port of src/app/components/GameTypePicker.tsx (web).
import { Pressable, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { GAME_TYPES, GAME_TYPE_HINT, gameTypeLabel, isFriendly, type GameType } from '@/lib/shared';

/** Required choice when creating a game; nothing comes preselected. */
export function GameTypePicker({ value, onChange }: { value: GameType | null; onChange: (t: GameType) => void }) {
  return (
    <View>
      <Text className="text-sm font-semibold text-gray-700 mb-2">Qual o tipo de partida?</Text>
      <View className="gap-2" accessibilityRole="radiogroup">
        {GAME_TYPES.map(t => {
          const on = value === t;
          return (
            <Pressable
              key={t}
              onPress={() => onChange(t)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              className={`w-full flex-row items-center gap-3 p-3 rounded-xl border-2 ${on ? 'border-violet-500 bg-violet-50' : 'border-gray-200'}`}
            >
              <View className={`w-4 h-4 rounded-full border-2 ${on ? 'border-violet-600 bg-violet-600' : 'border-gray-300'}`} />
              <View className="flex-1">
                <Text className="font-semibold text-sm text-gray-900">{gameTypeLabel(t)}</Text>
                <Text className="text-xs text-gray-500">{GAME_TYPE_HINT[t]}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function GameTypeTag({ gameType, hint = false }: { gameType: string | null | undefined; hint?: boolean }) {
  const friendly = isFriendly(gameType);
  return (
    <View className="flex-row flex-wrap items-center gap-2">
      <View className={`px-2 py-0.5 rounded-full ${friendly ? 'bg-sky-100' : 'bg-violet-100'}`}>
        <Text className={`text-xs font-semibold ${friendly ? 'text-sky-700' : 'text-violet-700'}`}>{gameTypeLabel(gameType)}</Text>
      </View>
      {hint && <Text className="text-xs text-gray-500">{GAME_TYPE_HINT[friendly ? 'casual' : 'competitive']}</Text>}
    </View>
  );
}
