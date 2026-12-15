// Port of src/app/components/memberships/ClubPlans.tsx (web): aba "Planos" da
// quadra, onde o jogador compara os planos do clube e assina.
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  brToday, discountedPrice, firstMonthDiscount, formatBRL, lowestPrice, membershipDate, periodHint, periodLabel,
  planExcludesText, planIncludes, sortPrices, sportLabel, type MembershipPlan,
} from '@/lib/shared';
import { fetchMineAtClub, startMembership } from './api';
import palette from '../../../tailwind.palette';

export function ClubPlans({ plans }: { plans: MembershipPlan[] }) {
  const { session } = useAuth();
  const userId = session!.user.id;
  const venueId = plans[0].venue_id;
  const [openId, setOpenId] = useState<string | null>(null);
  // Desconto do 1º mês só para quem nunca assinou aqui
  const q = useQuery({ queryKey: ['mineAtClub', venueId, userId], queryFn: () => fetchMineAtClub(venueId, userId) });

  if (q.isPending) return <View className="items-center py-10"><ActivityIndicator color={palette.violet['600']} /></View>;
  if (q.isError) {
    return (
      <Pressable onPress={() => q.refetch()} className="items-center py-10">
        <Text className="text-sm text-gray-500">Não foi possível carregar.</Text>
        <Text className="text-sm font-semibold text-violet-600 mt-1">Tentar de novo</Text>
      </Pressable>
    );
  }
  const mine = q.data;
  const current = mine.find(m => m.status !== 'canceled');

  return (
    <View className="gap-3">
      {current && (
        <Pressable onPress={() => router.push('/memberships')} accessibilityRole="button" className="bg-violet-50 border border-violet-200 rounded-2xl px-4 py-3">
          <Text className="text-sm text-violet-900">
            Você já é membro deste clube. <Text className="text-sm font-semibold text-violet-900 underline">Ver minha assinatura</Text>
          </Text>
        </Pressable>
      )}
      {plans.map(p => (
        <PlanCard key={p.id} plan={p} isFirst={mine.length === 0} isCurrent={current?.plan_id === p.id} blocked={!!current}
          open={openId === p.id} onToggle={() => setOpenId(openId === p.id ? null : p.id)} />
      ))}
    </View>
  );
}

function PlanCard({ plan, isFirst, isCurrent, blocked, open, onToggle }: {
  plan: MembershipPlan; isFirst: boolean; isCurrent: boolean; blocked: boolean; open: boolean; onToggle: () => void;
}) {
  const qc = useQueryClient();
  const prices = sortPrices(plan.prices);
  const [months, setMonths] = useState(prices[0].months);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = brToday();
  const discountOf = (m: number) => (isFirst ? firstMonthDiscount(plan, m, today) : 0);
  const best = Math.max(...prices.map(x => discountOf(x.months)));
  const chosen = prices.find(x => x.months === months) ?? prices[0];
  const price = Number(chosen.price);
  const discount = discountOf(chosen.months);

  async function subscribe() {
    setBusy(true);
    setError('');
    try {
      await startMembership(plan.id, chosen.months, price);
      qc.invalidateQueries({ queryKey: ['mineAtClub'] });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className={`bg-white rounded-2xl border p-4 ${open ? 'border-violet-300' : 'border-gray-200'}`}>
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <Text className="font-bold text-gray-900 text-base">{plan.name}</Text>
          {!!plan.description && <Text className="text-sm text-gray-500">{plan.description}</Text>}
        </View>
        <View className="items-end">
          {prices.length > 1 && <Text className="text-[11px] text-gray-400">a partir de</Text>}
          <Text className="font-bold text-violet-700 text-base">
            {formatBRL(lowestPrice(plan.prices) ?? 0)}<Text className="text-xs text-gray-400">/mês</Text>
          </Text>
        </View>
      </View>

      <View className="mt-3 gap-1">
        {planIncludes(plan, sportLabel).map(l => (
          <View key={l} className="flex-row gap-2">
            <Check size={16} color={palette.violet['600']} />
            <Text className="flex-1 text-sm text-gray-700">{l}</Text>
          </View>
        ))}
      </View>
      {best > 0 && (
        <Text className="mt-2 text-xs font-semibold text-violet-700">
          {best}% de desconto no primeiro mês{plan.first_month_discount_needs_term && prices.some(x => x.months === 0) ? ', nos períodos com fidelidade' : ''}
          {plan.first_month_discount_until ? `, até ${membershipDate(`${plan.first_month_discount_until}T12:00:00Z`)}` : ''}
        </Text>
      )}

      {open && !blocked && (
        <View className="mt-4 pt-4 border-t border-gray-100 gap-3">
          <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel="Período">
            {prices.map(x => {
              const on = x.months === chosen.months;
              return (
                <Pressable key={x.months} onPress={() => setMonths(x.months)} accessibilityRole="radio" accessibilityState={{ checked: on }}
                  className={`flex-row items-center justify-between gap-3 px-3 py-2.5 rounded-xl border ${on ? 'border-violet-600 bg-violet-50' : 'border-gray-200'}`}>
                  <View className="flex-1">
                    <Text className="text-sm font-semibold text-gray-900">{periodLabel(x.months)}</Text>
                    <Text className="text-xs text-gray-500">{periodHint(x.months)}</Text>
                  </View>
                  <Text className="text-sm font-bold text-gray-900">{formatBRL(Number(x.price))}<Text className="text-xs text-gray-400">/mês</Text></Text>
                </Pressable>
              );
            })}
          </View>
          <View className="gap-1">
            <View className="flex-row justify-between">
              <Text className="text-sm text-gray-700">Hoje</Text>
              <Text className="text-sm font-bold text-gray-700">{formatBRL(discount ? discountedPrice(price, discount) : price)}</Text>
            </View>
            <View className="flex-row justify-between">
              <Text className="text-sm text-gray-500">Depois, todo mês no cartão</Text>
              <Text className="text-sm text-gray-500">{formatBRL(price)}</Text>
            </View>
          </View>
          <Text className="text-xs text-gray-500">
            {chosen.months > 0
              ? `Você paga mês a mês e só pode sair depois de ${chosen.months} meses. Depois disso continua sem fidelidade, até você encerrar.`
              : 'Sem fidelidade: encerre quando quiser e use até o fim do mês pago.'}{' '}
            {planExcludesText(plan)}
          </Text>
          {!!error && <Text className="text-sm text-red-600">{error}</Text>}
          <Pressable onPress={subscribe} disabled={busy} accessibilityRole="button" className={`w-full py-3 rounded-xl bg-violet-600 items-center active:bg-violet-700 ${busy ? 'opacity-60' : ''}`}>
            {busy ? <ActivityIndicator color="#ffffff" /> : <Text className="text-white font-semibold text-sm">Assinar com cartão</Text>}
          </Pressable>
        </View>
      )}

      {isCurrent ? (
        <Text className="mt-3 text-sm font-semibold text-violet-700">Seu plano atual</Text>
      ) : !blocked && (
        <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} className={`mt-3 w-full py-2.5 rounded-xl items-center ${open ? '' : 'bg-violet-50 active:bg-violet-100'}`}>
          <Text className={`font-semibold text-sm ${open ? 'text-gray-500' : 'text-violet-700'}`}>{open ? 'Fechar' : 'Ver períodos e assinar'}</Text>
        </Pressable>
      )}
    </View>
  );
}
