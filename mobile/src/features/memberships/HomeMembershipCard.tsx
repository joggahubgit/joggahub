// Port of src/app/components/memberships/HomeMembershipCard.tsx (web): só para quem
// assina, com o saldo do mês ou o que precisa resolver.
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { ChevronRight, Crown } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { balanceSummary, membershipIsUsable } from '@/lib/shared';
import type { HomeMembership } from './api';
import palette from '../../../tailwind.palette';

export function HomeMembershipCard({ data }: { data: { rows: HomeMembership[]; due: number } | undefined }) {
  if (!data || (!data.rows.length && !data.due)) return null;
  const open = () => router.push('/memberships');
  return (
    <View className="px-6 pt-5 gap-2">
      {data.due > 0 && (
        <Pressable onPress={open} accessibilityRole="button" className="bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex-row items-center gap-3">
          <Text className="flex-1 text-sm text-amber-900">
            <Text className="text-sm font-bold text-amber-900">Pague para manter sua vaga.</Text> Seu plano não cobre mais aulas que você já marcou.
          </Text>
          <ChevronRight size={16} color={palette.amber['700']} />
        </Pressable>
      )}
      {data.rows.map(m => {
        const late = m.status === 'past_due';
        return (
          <Pressable key={m.id} onPress={open} accessibilityRole="button" className="bg-white border border-gray-200 rounded-2xl px-4 py-3 flex-row items-center gap-3 active:bg-gray-50">
            <View className="w-9 h-9 rounded-full bg-violet-100 items-center justify-center"><Crown size={16} color={palette.violet['600']} /></View>
            <View className="flex-1">
              <Text className="text-sm font-semibold text-gray-900" numberOfLines={1}>
                {m.terms?.name ?? 'Plano'} <Text className="text-sm text-gray-500">· {m.venues?.name}</Text>
              </Text>
              <Text className={`text-xs ${late ? 'text-amber-700 font-semibold' : 'text-gray-500'}`}>
                {late ? (membershipIsUsable(m) ? 'Pagamento recusado. Atualize o cartão' : 'Plano suspenso. Atualize o cartão')
                  : m.terms && m.balance ? balanceSummary(m.terms, m.balance) : 'Ver meu plano'}
              </Text>
            </View>
            <ChevronRight size={16} color={palette.gray['300']} />
          </Pressable>
        );
      })}
    </View>
  );
}
