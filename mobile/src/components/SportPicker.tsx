// Port of src/app/components/SportPicker.tsx (web).
import { Pressable, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { SportIcon, SportStrip } from '@/components/SportTag';
import { teamSportLabel } from '@/lib/shared';
import palette from '../../tailwind.palette';

/** Required choice on courts with more than one sport; nothing comes preselected. With a single sport, just shows it. */
export function SportPicker({ sports, value, onChange }: { sports: string[]; value: string | null; onChange: (s: string) => void }) {
  if (!sports.length) return null;
  if (sports.length === 1) return <View className="rounded-xl overflow-hidden"><SportStrip sport={sports[0]} large /></View>;
  return (
    <View>
      <Text className="text-sm font-semibold text-gray-700 mb-2">O que vocês vão jogar?</Text>
      <View className="flex-row gap-2" accessibilityRole="radiogroup">
        {sports.map(s => {
          const on = value === s;
          return (
            <Pressable
              key={s}
              onPress={() => onChange(s)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              className={`flex-1 flex-row items-center gap-2.5 p-3 rounded-xl border-2 ${on ? 'border-violet-500 bg-violet-50' : 'border-gray-200'}`}
            >
              <View className={`w-4 h-4 rounded-full border-2 ${on ? 'border-violet-600 bg-violet-600' : 'border-gray-300'}`} />
              <SportIcon sport={s} size={20} color={palette.gray['700']} />
              <Text className="font-semibold text-sm text-gray-900 flex-shrink">{teamSportLabel(s)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
