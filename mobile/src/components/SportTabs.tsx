// Port of src/app/components/SportTabs.tsx (web).
import { Pressable, View } from 'react-native';
import { Text } from '@/components/ui/Text';
import { ACTIVE_SPORTS, TEAM_SPORTS, teamSportLabel } from '@/lib/shared';

const OPTIONS = TEAM_SPORTS.filter(s => ACTIVE_SPORTS.includes(s));

/** Futevôlei | Beach Tennis — each sport has its own rating, ranking and level quiz. */
export function SportTabs({ value, onChange, options = OPTIONS }: { value: string; onChange: (sport: string) => void; options?: string[] }) {
  return (
    <View className="flex-row gap-1 bg-gray-100 rounded-xl p-1">
      {options.map(s => {
        const on = value === s;
        return (
          <Pressable key={s} onPress={() => onChange(s)} accessibilityRole="tab" accessibilityState={{ selected: on }} className={`flex-1 py-2 rounded-lg items-center ${on ? 'bg-white' : ''}`}>
            <Text className={`text-sm font-semibold ${on ? 'text-violet-600' : 'text-gray-500'}`}>{teamSportLabel(s)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
