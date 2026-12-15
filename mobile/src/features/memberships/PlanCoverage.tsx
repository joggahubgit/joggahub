// Port of src/app/components/memberships/PlanCoverage.tsx (web): o que o plano do
// clube cobre num curso / day use, e o pagamento das aulas que ele deixou de
// cobrir. A conta é do servidor (my_class_quote).
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Crown } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { supabase } from '@/lib/supabase';
import { classServiceFee, dueDeadlineLabel, formatBRL, quoteMissText, type ClassQuote, type PlanUsage } from '@/lib/shared';
import { payDueLessons, type DueFields } from './api';
import palette from '../../../tailwind.palette';

/**
 * Fora do curso: quanto o plano cobriria. Dentro: quais aulas ele cobre.
 * ready = já dá para cobrar sem risco de ignorar o plano do aluno.
 */
export function useClassPlan(classId: string | undefined, userId: string, enrollment: { id: string; status: string } | null | undefined, loaded: boolean) {
  const activeId = enrollment?.status === 'active' ? enrollment.id : null;
  const q = useQuery({
    queryKey: ['classPlan', classId, userId, activeId],
    enabled: !!classId && loaded,
    staleTime: 0,
    queryFn: async (): Promise<{ quote: ClassQuote | null; usage: PlanUsage[] }> => {
      if (activeId) {
        const { data, error } = await supabase.from('membership_usage').select('session_id, lapsed_at, reverted_at').eq('enrollment_id', activeId).is('reverted_at', null);
        if (error) throw error;
        return { quote: null, usage: (data as PlanUsage[]) ?? [] };
      }
      const { data, error } = await supabase.rpc('my_class_quote', { p_class_id: classId });
      if (error) throw error;
      return { quote: (data as ClassQuote) ?? null, usage: [] };
    },
  });
  return {
    quote: q.data?.quote ?? null,
    usage: q.data?.usage ?? [],
    ready: q.isSuccess && !q.isFetching,
    failed: q.isError && !q.isFetching,
    refresh: () => { q.refetch(); },
  };
}

/** Quanto pagar agora, com o plano (se houver). */
export function priceWithPlan(fullPrice: number, quote: ClassQuote | null) {
  const covered = quote?.covered ?? 0;
  const free = !!quote && covered === quote.total;
  const price = covered > 0 ? Number(quote!.due) : fullPrice;
  const fee = free ? 0 : classServiceFee(price);
  return { covered, free, price, fee, total: Math.round((price + fee) * 100) / 100 };
}

/** Linha do plano na barra de pagamento. */
export function PlanLine({ quote }: { quote: ClassQuote | null }) {
  if (!quote) return null;
  const { covered, total, plan, kind } = quote;
  const miss = quoteMissText(quote);
  const tone = covered ? 'text-violet-700' : 'text-gray-500';
  const bold = `text-xs font-bold ${tone}`;
  return (
    <View className="flex-row gap-1.5 mb-2">
      <Crown size={14} color={covered ? palette.violet['700'] : palette.gray['500']} />
      <Text className={`flex-1 text-xs ${tone}`}>
        {covered === total
          ? <><Text className={bold}>Incluído no seu plano {plan}.</Text> Usa {kind === 'day_use' ? '1 day use' : total === 1 ? '1 aula' : `${total} aulas`} do seu saldo.</>
          : covered > 0
            ? <><Text className={bold}>{covered} de {total} aulas no seu plano {plan}.</Text> Você paga {total - covered === 1 ? 'só a outra' : `só as outras ${total - covered}`}: {miss}</>
            : <>Seu plano {plan} não cobre: {miss}</>}
      </Text>
    </View>
  );
}

/** Aulas que o plano deixou de cobrir: pagar para continuar. */
export function DueLessonsBanner({ enrollment, dayUse, title }: { enrollment: DueFields; dayUse: boolean; title?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const n = enrollment.due_lessons ?? 0;
  if (!n) return null;
  const amount = Number(enrollment.due_amount);
  const fee = classServiceFee(amount);

  async function pay() {
    setBusy(true);
    setError('');
    try {
      await payDueLessons(enrollment.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
      {!!title && <Text className="font-semibold text-amber-900 text-base mb-1">{title}</Text>}
      <View className="flex-row gap-2">
        <AlertTriangle size={16} color={palette.amber['900']} />
        <Text className="flex-1 text-sm text-amber-900">
          Seu plano não cobre mais {dayUse ? 'este day use' : n === 1 ? '1 aula deste curso' : `${n} aulas deste curso`}.{' '}
          {enrollment.due_deadline
            ? <>Pague até <Text className="text-sm font-bold text-amber-900">{dueDeadlineLabel(enrollment.due_deadline)}</Text> para manter a vaga. Se você não pagar, ela é cancelada.</>
            : <>O prazo para pagar pelo app passou. Combine com o clube.</>}
        </Text>
      </View>
      {!!enrollment.due_deadline && (
        <>
          <Pressable onPress={pay} disabled={busy} accessibilityRole="button" className={`mt-3 w-full bg-violet-600 py-2.5 rounded-xl items-center ${busy ? 'opacity-60' : ''}`}>
            {busy ? <ActivityIndicator color="#ffffff" /> : <Text className="text-white font-semibold text-sm">Pagar {formatBRL(amount + fee)}</Text>}
          </Pressable>
          <Text className="mt-1.5 text-xs text-amber-800">{formatBRL(amount)} + taxa {formatBRL(fee)}</Text>
        </>
      )}
      {!!error && <Text className="mt-2 text-sm text-red-600">{error}</Text>}
    </View>
  );
}
