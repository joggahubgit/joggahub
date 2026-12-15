// Port of src/app/components/classes/ClassPaymentSuccess.tsx (web): volta do
// Stripe após pagar um curso. O servidor (finalize-checkout / webhook) cria a
// inscrição; aqui só esperamos, mostramos e mandamos o email de confirmação
// (o mesmo do site).
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle, XCircle } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { SportStrip } from '@/components/SportTag';
import { supabase } from '@/lib/supabase';
import { sendClassEmail } from '@/features/classes/email';
import { CLASS_CAPTURE_HOURS, CLASS_LEAVE_HOURS, wallDateTimeLabel } from '@/lib/shared';
import palette from '../../../../tailwind.palette';

type State = { kind: 'waiting' }
  | { kind: 'done'; classId: string; dayUse: boolean; sport: string; title: string; held: boolean; chargeAt?: string; leaveUntil?: string; holdOn?: string }
  | { kind: 'failed'; error: string };

export default function ClassPaymentScreen() {
  const { session_id, fora_do_plano } = useLocalSearchParams<{ session_id?: string; fora_do_plano?: string }>();
  // Aulas que o plano deixou de cobrir: a inscrição já existia
  const due = fora_do_plano === '1';
  const qc = useQueryClient();
  const [state, setState] = useState<State>({ kind: 'waiting' });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const sessionId = session_id ?? '';
    if (!sessionId.startsWith('cs_')) { setState({ kind: 'failed', error: 'Pagamento não encontrado.' }); return; }
    let cancelled = false;
    const deadline = Date.now() + 30_000;
    (async () => {
      while (!cancelled) {
        const { data } = await supabase.functions.invoke('finalize-checkout', { body: { sessionId } });
        if (cancelled) return;
        if (data?.status === 'done' && data.classId) {
          const [{ data: k }, { data: f }, { data: en }] = await Promise.all([
            supabase.from('classes').select('kind, sport_type, title').eq('id', data.classId).maybeSingle(),
            supabase.from('class_sessions').select('starts_at').eq('class_id', data.classId).order('starts_at').limit(1).maybeSingle(),
            supabase.from('class_enrollments').select('payment_held').eq('stripe_session_id', sessionId).maybeSingle(),
          ]);
          if (cancelled) return;
          const first = f?.starts_at as string | undefined;
          setState({
            kind: 'done', classId: data.classId, dayUse: k?.kind === 'day_use', sport: k?.sport_type ?? '', title: k?.title ?? '', held: !!en?.payment_held,
            holdOn: data.scheduled?.holdAt ? wallDateTimeLabel(data.scheduled.holdAt) : undefined,
            chargeAt: first ? wallDateTimeLabel(first, CLASS_CAPTURE_HOURS) : undefined,
            leaveUntil: first ? wallDateTimeLabel(first, CLASS_LEAVE_HOURS) : undefined,
          });
          qc.invalidateQueries();
          if (!due) sendClassEmail(data.classId, sessionId, data.scheduled?.holdAt);
          return;
        }
        if (data?.status === 'failed') {
          setState({ kind: 'failed', error: data.error ?? 'Não foi possível concluir a inscrição.' });
          return;
        }
        if (Date.now() > deadline) {
          setState({ kind: 'failed', error: 'Seu pagamento está sendo processado. Confira o curso em alguns minutos.' });
          return;
        }
        await new Promise(r => setTimeout(r, 1500));
      }
    })();
    return () => { cancelled = true; };
  }, [session_id, qc, due]);

  return (
    <View className="flex-1 bg-gray-50 items-center justify-center p-6">
      <View className="bg-white rounded-3xl border border-gray-200 p-8 w-full items-center">
        {state.kind === 'waiting' && (
          <>
            <ActivityIndicator size="large" color={palette.violet['600']} />
            <Text className="font-bold text-gray-900 text-lg mt-4">Confirmando sua inscrição…</Text>
            <Text className="text-sm text-gray-500 mt-1">Só um instante.</Text>
          </>
        )}
        {state.kind === 'done' && (
          <>
            <View className="w-16 h-16 rounded-full bg-green-100 items-center justify-center mb-4">
              <CheckCircle size={36} color={palette.green['600']} />
            </View>
            <Text className="font-bold text-gray-900 text-xl">{due ? 'Pagamento confirmado!' : 'Inscrição confirmada!'}</Text>
            <Text className="text-sm text-gray-500 mt-1 text-center">{due ? 'Sua vaga continua garantida.' : state.dayUse ? 'Você está dentro do day use. Bom jogo!' : 'Sua vaga está garantida em todas as aulas.'}</Text>
            {!!state.sport && (
              <View className="mt-4 bg-gray-50 rounded-2xl border border-gray-100 overflow-hidden w-full">
                <SportStrip sport={state.sport} large />
                <Text className="px-5 py-3 font-semibold text-gray-900 text-base">{state.title}</Text>
              </View>
            )}
            <View className="mt-4 bg-gray-50 rounded-2xl p-4 w-full gap-1">
              <Text className="text-sm text-gray-600">
                {state.holdOn
                  ? <><Text className="text-sm font-bold text-gray-900">Nada foi cobrado agora.</Text> Seu cartão ficou salvo: em <Text className="text-sm font-bold text-gray-900">{state.holdOn}</Text> reservamos o valor, que é cobrado em <Text className="text-sm font-bold text-gray-900">{state.chargeAt}</Text>. Se o banco recusar, avisamos e você tem 24h para pagar.</>
                  : state.held
                  ? <>O valor está <Text className="text-sm font-bold text-gray-900">reservado no seu cartão</Text> e só será cobrado em <Text className="text-sm font-bold text-gray-900">{state.chargeAt}</Text>.</>
                  : <>O pagamento foi <Text className="text-sm font-bold text-gray-900">cobrado no seu cartão</Text>.</>}
              </Text>
              {!due && !!state.leaveUntil && (
                <Text className="text-sm text-gray-600">Desistência sem custo até <Text className="text-sm font-bold text-gray-900">{state.leaveUntil}</Text>, pelo app.</Text>
              )}
              {!due && <Text className="text-xs text-gray-400 pt-1">Enviamos os detalhes para o seu email.</Text>}
            </View>
            <Pressable
              onPress={() => router.replace({ pathname: state.dayUse ? '/day-use/[id]' : '/aulas/[id]', params: { id: state.classId } })}
              className="mt-6 w-full bg-violet-600 py-3 rounded-xl items-center"
            >
              <Text className="text-white font-bold text-base">{state.dayUse ? 'Ver o day use' : 'Ver o curso'}</Text>
            </Pressable>
          </>
        )}
        {state.kind === 'failed' && (
          <>
            <XCircle size={48} color={palette.red['500']} />
            <Text className="font-bold text-gray-900 text-lg mt-4">{due ? 'Pagamento não concluído' : 'Inscrição não concluída'}</Text>
            <Text className="text-sm text-gray-500 mt-1 text-center">{state.error}</Text>
            <Pressable onPress={() => router.replace('/aulas')} className="mt-6 w-full bg-gray-900 py-3 rounded-xl items-center">
              <Text className="text-white font-bold text-base">Ver cursos</Text>
            </Pressable>
          </>
        )}
      </View>
    </View>
  );
}
