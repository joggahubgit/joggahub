// Port of src/app/components/dayuse/DayUsePage.tsx (web): quem já entrou, preço por
// pessoa, entrar pagando (ou pelo plano) e sair com reembolso até 24h antes.
// Deviation: leaving is confirmed in a native alert instead of an inline card.
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle, Clock, Copy, Info, MapPin, MessageCircle, Share2, Sun, Users } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { BottomSheet } from '@/components/ui/BottomSheet';
import { SportStrip, SportTag } from '@/components/SportTag';
import { useAuth } from '@/features/auth/AuthProvider';
import { leaveClass, startClassCheckout, wallMs, wallNowMs } from '@/features/classes/api';
import { DAY_USE_LEAVE_HOURS, fetchDayUsePage } from '@/features/dayuse/api';
import { DueLessonsBanner, PlanLine, priceWithPlan, useClassPlan } from '@/features/memberships/PlanCoverage';
import { ScheduledStatusBanner, useMyScheduledPayment } from '@/features/payments/scheduled';
import { confirmAction } from '@/lib/confirm';
import { getEnv } from '@/lib/env';
import { CLASS_ENROLL_CUTOFF_HOURS, classPaymentPlan, formatBRL, formatSessionDate, sportLabel } from '@/lib/shared';
import palette from '../../../../tailwind.palette';

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function DayUseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session: auth } = useAuth();
  const userId = auth!.user.id;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['dayUsePage', id, userId], queryFn: () => fetchDayUsePage(id!, userId), enabled: !!id });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showShare, setShowShare] = useState(false);
  const [copied, setCopied] = useState(false);
  const enrollment = q.data?.enrollment ?? null;
  const { payment: myScheduled, refresh: refreshScheduled } = useMyScheduledPayment({ classId: id }, enrollment?.status);
  const cover = useClassPlan(id, userId, enrollment, q.isSuccess);

  if (q.isPending) {
    return <View className="flex-1 items-center justify-center bg-gray-50"><ActivityIndicator color={palette.sky['600']} /></View>;
  }
  const { du, session, players } = q.data ?? { du: null, session: null, players: [] };
  if (!du || du.kind !== 'day_use' || !session) {
    return (
      <View className="flex-1 items-center justify-center bg-gray-50 p-6 gap-3">
        <Sun size={48} color={palette.gray['300']} />
        <Text className="text-gray-600 font-semibold">{q.isError ? 'Não foi possível carregar' : 'Day use não encontrado'}</Text>
        <Pressable onPress={() => (q.isError ? q.refetch() : router.replace('/games'))}>
          <Text className="text-violet-600 font-semibold">{q.isError ? 'Tentar de novo' : 'Ver jogos abertos'}</Text>
        </Pressable>
      </View>
    );
  }

  const joined = enrollment?.status === 'active';
  const cancelled = du.status !== 'active';
  const now = wallNowMs();
  const open = wallMs(session.starts_at) - CLASS_ENROLL_CUTOFF_HOURS * 3600_000 > now;
  const canLeave = wallMs(session.starts_at) - DAY_USE_LEAVE_HOURS * 3600_000 > now;
  const left = du.capacity - du.enrolled_count;
  const { free, fee, total } = priceWithPlan(Number(du.price), cover.quote);
  const paid = joined ? Number(enrollment!.amount_paid) + Number(enrollment!.service_fee) : 0;
  const showBar = !joined && !cancelled;
  const plan = classPaymentPlan(session.starts_at, now);
  const day = formatSessionDate(session.starts_at.substring(0, 10));
  const hours = `${session.starts_at.substring(11, 16)}–${session.ends_at.substring(11, 16)}`;

  async function join() {
    if (busy || !cover.ready) return;
    setBusy(true);
    setError('');
    try {
      const outcome = await startClassCheckout(du!.id, { covered: cover.quote?.covered ?? 0, dayUse: true });
      if (outcome === 'enrolled') setNotice('Você entrou pelo seu plano. Nada foi cobrado.');
      qc.invalidateQueries();
    } catch (e) {
      setError((e as Error).message);
      cover.refresh();
    } finally {
      setBusy(false);
    }
  }

  function leave() {
    confirmAction({
      title: 'Sair do day use?',
      message: paid === 0 ? 'Você perde a vaga e o day use volta para o saldo do seu plano.' : 'Você perde a vaga e o valor volta inteiro para o seu cartão.',
      confirmText: 'Sair',
      destructive: true,
      onConfirm: async () => {
        setBusy(true);
        setError('');
        try {
          const r = await leaveClass(enrollment!.id);
          setNotice(`Você saiu do day use.${r.refunded ? ' O valor foi liberado/reembolsado no seu cartão.' : ''}${r.plan ? ' Ele voltou para o saldo do seu plano.' : ''}`);
          qc.invalidateQueries();
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setBusy(false);
        }
      },
    });
  }

  const shareText = [
    '☀️ Partida aberta · Day use no JoggaHub!',
    '',
    `🏟️ ${sportLabel(du.sport_type)}`,
    `📅 ${day}`,
    `🕐 ${session.starts_at.substring(11, 16)} – ${session.ends_at.substring(11, 16)}`,
    `📍 ${du.courts?.name ?? ''} · ${du.venues?.name ?? ''}`,
    `💰 ${formatBRL(Number(du.price))}/pessoa`,
    '',
    `👥 Jogadores (${du.enrolled_count}/${du.capacity}):`,
    ...players.map(p => `✅ ${p.name ?? 'Jogador'}`),
    '',
    left > 0 ? `Ainda há ${left} ${left === 1 ? 'vaga' : 'vagas'}! Entre pelo JoggaHub para participar:` : 'Day use completo! Acompanhe pelo link:',
    `${getEnv().webUrl}/day-use/${du.id}`,
  ].join('\n');
  const strong = 'text-sm font-bold text-gray-700';

  return (
    <View className="flex-1 bg-gray-50">
      <ScrollView
        contentContainerStyle={{ paddingBottom: showBar ? 250 : 40 }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor="#ffffff" />}
      >
        <SafeAreaView edges={['top']} className="bg-sky-600 rounded-b-3xl">
          <View className="px-6 pt-4 pb-8">
            <View className="flex-row items-center justify-between mb-4">
              <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} accessibilityRole="button" accessibilityLabel="Voltar" hitSlop={12}>
                <ArrowLeft size={24} color="#ffffff" />
              </Pressable>
              <Pressable onPress={() => setShowShare(true)} accessibilityRole="button" accessibilityLabel="Compartilhar" hitSlop={12}>
                <Share2 size={24} color="#ffffff" />
              </Pressable>
            </View>
            <View className="flex-row items-center gap-1">
              <Sun size={14} color={palette.sky['100']} />
              <Text className="text-xs font-semibold uppercase tracking-wide text-sky-100">Partida aberta · Day use</Text>
            </View>
            <Text className="text-2xl font-bold text-white mt-1">{du.title}</Text>
            <Text className="text-sky-100 mt-1 text-base">Organizado pelo clube</Text>
          </View>
        </SafeAreaView>

        <View className="px-6 -mt-4 gap-3">
          {cancelled && (
            <View className="bg-red-50 border border-red-200 rounded-2xl p-4"><Text className="text-red-700 text-sm">Este day use foi cancelado pelo clube.</Text></View>
          )}
          {!!notice && (
            <View className="bg-green-50 border border-green-200 rounded-2xl p-4 flex-row gap-2">
              <CheckCircle size={16} color={palette.green['700']} />
              <Text className="text-green-800 text-sm flex-1">{notice}</Text>
            </View>
          )}
          {joined && (
            <View className="bg-sky-50 border border-sky-200 rounded-2xl p-4 flex-row gap-3">
              <CheckCircle size={20} color={palette.sky['600']} />
              <View className="flex-1">
                <Text className="font-semibold text-sky-900 text-base">Você está dentro!</Text>
                <Text className="text-sm text-sky-700">
                  {myScheduled
                    ? 'Vaga garantida com o cartão salvo.'
                    : paid === 0
                      ? enrollment!.due_lessons ? 'Falta pagar para manter a vaga.' : 'Incluído no seu plano. Bom jogo!'
                      : enrollment!.payment_held
                        ? <>{formatBRL(paid)} reservado no seu cartão. Cobrado só em <Text className="text-sm font-bold text-sky-700">{plan.chargeAt}</Text>.</>
                        : `Pago ${formatBRL(paid)}. Bom jogo!`}
                </Text>
              </View>
            </View>
          )}

          <View className="bg-white rounded-2xl border border-gray-200 overflow-hidden">
            <SportStrip sport={du.sport_type} large />
            <View className="p-5 gap-3">
              <View className="flex-row items-start gap-3">
                <MapPin size={20} color={palette.gray['400']} />
                <View className="flex-1">
                  <Text className="text-sm text-gray-700"><Text className="text-sm font-bold text-gray-900">{du.venues?.name}</Text> · {du.courts?.name}</Text>
                  {!!du.venues?.address && <Text className="text-sm text-gray-500">{du.venues.address}{du.venues.city ? `, ${du.venues.city}` : ''}</Text>}
                </View>
              </View>
              <View className="flex-row items-center gap-3">
                <Clock size={20} color={palette.gray['400']} />
                <Text className="text-sm text-gray-700">{capitalize(day)} · {hours}</Text>
              </View>
              {!!du.description && (
                <View className="pt-2 border-t border-gray-100"><Text className="text-sm text-gray-600">{du.description}</Text></View>
              )}
            </View>
          </View>

          {/* Quem já entrou */}
          <View className="bg-white rounded-2xl border border-gray-200 p-5">
            <View className="flex-row items-center justify-between mb-3">
              <View className="flex-row items-center gap-1.5">
                <Users size={16} color={palette.gray['500']} />
                <Text className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Jogadores</Text>
              </View>
              <View className="flex-row items-center gap-2">
                <Text className="text-sm font-semibold text-gray-900">{du.enrolled_count}/{du.capacity}</Text>
                {!cancelled && (
                  <View className={`px-2 py-0.5 rounded-full ${left > 0 ? 'bg-green-100' : 'bg-red-100'}`}>
                    <Text className={`text-xs font-bold ${left > 0 ? 'text-green-700' : 'text-red-600'}`}>{left > 0 ? `${left} ${left === 1 ? 'vaga' : 'vagas'}` : 'Completo'}</Text>
                  </View>
                )}
              </View>
            </View>
            <View className="flex-row flex-wrap gap-y-3">
              {Array.from({ length: du.capacity }).map((_, i) => {
                const p = players[i];
                // Vaga livre: "+" para entrar (igual à página de partida), quando dá para entrar
                const canJoin = !p && showBar && open && left > 0 && !busy;
                return (
                  <View key={p?.player_id ?? i} className="items-center gap-1" style={{ width: `${100 / 6}%` }}>
                    {canJoin ? (
                      <Pressable onPress={join} accessibilityRole="button" accessibilityLabel="Entrar no day use"
                        className="w-11 h-11 rounded-full border-2 border-dashed border-sky-300 items-center justify-center active:bg-sky-100">
                        <Text className="text-xl text-sky-500">+</Text>
                      </Pressable>
                    ) : p ? (
                      <View className="w-11 h-11 rounded-full overflow-hidden items-center justify-center bg-sky-100 border-2 border-sky-300">
                        {p.avatar_url
                          ? <Image source={{ uri: p.avatar_url }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                          : <Text className="text-sky-700 font-bold text-base">{(p.name ?? '?').charAt(0).toUpperCase()}</Text>}
                      </View>
                    ) : (
                      <View className="w-11 h-11 rounded-full border-2 border-dashed border-gray-200" />
                    )}
                    <Text className="text-[10px] text-gray-500 text-center" numberOfLines={1}>{p ? (p.name ?? 'Jogador').split(' ')[0] : ''}</Text>
                  </View>
                );
              })}
            </View>
          </View>

          {joined && !cancelled && left > 0 && (
            <LinearGradient colors={[palette.sky['500'], palette.sky['600']]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ borderRadius: 16, padding: 20 }}>
              <Text className="font-bold text-white text-base mb-1">Divulgue o day use!</Text>
              <Text className="text-sm text-sky-100 mb-4">Faltam {left} {left === 1 ? 'jogador' : 'jogadores'} para completar</Text>
              <Pressable onPress={() => setShowShare(true)} accessibilityRole="button" className="w-full bg-white py-3 rounded-xl flex-row items-center justify-center gap-2 active:bg-sky-50">
                <Share2 size={16} color={palette.sky['700']} />
                <Text className="text-sky-700 font-semibold text-sm">Compartilhar day use</Text>
              </Pressable>
            </LinearGradient>
          )}

          {joined && <ScheduledStatusBanner payment={myScheduled} onPaid={refreshScheduled} />}
          {joined && <DueLessonsBanner enrollment={enrollment!} dayUse />}

          <View className="bg-white rounded-2xl border border-gray-200 p-5 gap-2">
            <View className="flex-row items-center gap-2">
              <Info size={16} color={palette.sky['600']} />
              <Text className="font-semibold text-gray-900 text-sm">Como funciona</Text>
            </View>
            <Text className="text-sm text-gray-600">
              Jogo livre organizado pelo clube. Cada jogador paga {formatBRL(Number(du.price))} + taxa pelo app, como nas partidas de futevôlei: o valor fica reservado no cartão e só é cobrado 2h antes do início (<Text className={strong}>{plan.chargeAt}</Text>). Se faltar mais de 6 dias, nada é cobrado agora: seu cartão fica salvo e o valor é reservado 6 dias antes{!plan.hold ? <> (<Text className={strong}>{plan.holdOn}</Text>)</> : null}.
            </Text>
            <Text className="text-sm text-gray-600">
              Desistiu? Sem custo até {DAY_USE_LEAVE_HOURS}h antes do início (<Text className={strong}>{plan.leaveUntil}</Text>). Se o clube cancelar, você também recebe tudo de volta.
            </Text>
            <Text className="text-sm text-gray-600">As entradas fecham {CLASS_ENROLL_CUTOFF_HOURS}h antes do início. Não conta para o ranking.</Text>
          </View>

          {joined && !cancelled && (
            canLeave ? (
              <Pressable onPress={leave} disabled={busy} accessibilityRole="button" className="py-3 items-center">
                {busy ? <ActivityIndicator color={palette.red['600']} /> : <Text className="text-sm font-semibold text-red-600">Sair do day use</Text>}
              </Pressable>
            ) : (
              <Text className="text-xs text-gray-400 text-center">O prazo para sair com reembolso já passou. Fale com o clube.</Text>
            )
          )}
          {!!error && !showBar && (
            <View className="bg-red-50 border border-red-200 rounded-2xl p-4"><Text className="text-red-700 text-sm">{error}</Text></View>
          )}
        </View>
      </ScrollView>

      {showBar && (
        <SafeAreaView edges={['bottom']} className="absolute bottom-0 left-0 right-0 bg-white border-t border-gray-200">
          <View className="px-6 py-4">
            {/* Junto do botão: no fim da página ficaria escondido atrás desta barra */}
            {!!error && (
              <View className="mb-3 bg-red-50 border border-red-200 rounded-xl px-3 py-2"><Text className="text-red-700 text-sm">{error}</Text></View>
            )}
            {left <= 0 ? (
              <Text className="text-center text-sm font-semibold text-gray-500 py-2">Day use completo</Text>
            ) : !open ? (
              <Text className="text-center text-sm font-semibold text-gray-500 py-2">Entradas encerradas</Text>
            ) : (
              <>
                <SportTag sport={du.sport_type} />
                <View className="flex-row items-baseline justify-between mt-1 mb-2">
                  <Text className="text-sm text-gray-500">{free ? 'Day use no seu plano' : `${formatBRL(Number(du.price))} + taxa ${formatBRL(fee)}`}</Text>
                  <Text className="text-lg font-bold text-gray-900">{formatBRL(total)}</Text>
                </View>
                <PlanLine quote={cover.quote} />
                <Text className="text-xs text-gray-500 mb-2">
                  {free
                    ? <>Saindo até <Text className="text-xs font-bold text-gray-700">{plan.leaveUntil}</Text>, ele volta para o seu saldo.</>
                    : plan.hold
                      ? <>O valor fica reservado no cartão e só é cobrado em <Text className="text-xs font-bold text-gray-700">{plan.chargeAt}</Text>. Desistência sem custo até {plan.leaveUntil}.</>
                      : <>Nada é cobrado agora: seu cartão fica salvo. Em <Text className="text-xs font-bold text-gray-700">{plan.holdOn}</Text> reservamos o valor e ele é cobrado em {plan.chargeAt}. Desistência sem custo até {plan.leaveUntil}.</>}
                </Text>
                <Pressable onPress={join} disabled={busy || !cover.ready} accessibilityRole="button" className={`bg-sky-600 py-3.5 rounded-xl items-center active:bg-sky-700 ${busy || !cover.ready ? 'opacity-60' : ''}`}>
                  {busy ? <ActivityIndicator color="#ffffff" /> : <Text className="text-white font-bold text-base">{free ? 'Entrar com o plano' : `Entrar no day use · ${formatBRL(total)}`}</Text>}
                </Pressable>
                {cover.failed && (
                  <Pressable onPress={cover.refresh} hitSlop={8}><Text className="mt-2 text-xs text-red-600">Não foi possível conferir seu plano. Toque para tentar de novo.</Text></Pressable>
                )}
              </>
            )}
          </View>
        </SafeAreaView>
      )}

      <BottomSheet visible={showShare} onClose={() => setShowShare(false)}>
        <Text className="font-bold text-gray-900 text-lg mb-5">Compartilhar day use</Text>
        <ScrollView className="bg-gray-50 rounded-xl p-4 mb-4 border border-gray-100" style={{ maxHeight: 260 }}>
          <Text className="text-xs text-gray-400 mb-2 font-semibold uppercase tracking-wide">Mensagem gerada</Text>
          <Text className="text-sm text-gray-700 leading-relaxed">{shareText}</Text>
        </ScrollView>
        <View className="gap-3">
          <Pressable
            onPress={() => { Linking.openURL(`https://wa.me/?text=${encodeURIComponent(shareText)}`).catch(() => {}); setShowShare(false); }}
            accessibilityRole="button" className="w-full bg-green-500 rounded-2xl py-4 flex-row items-center justify-center gap-3 active:bg-green-600"
          >
            <MessageCircle size={20} color="#ffffff" />
            <Text className="text-white font-semibold text-base">Compartilhar via WhatsApp</Text>
          </Pressable>
          <Pressable
            onPress={async () => { await Clipboard.setStringAsync(shareText); setCopied(true); setTimeout(() => setCopied(false), 2000); }}
            accessibilityRole="button" className="w-full bg-gray-100 rounded-2xl py-4 flex-row items-center justify-center gap-3 active:bg-gray-200"
          >
            {copied ? <CheckCircle size={20} color={palette.green['600']} /> : <Copy size={20} color={palette.gray['800']} />}
            <Text className="text-gray-800 font-semibold text-base">{copied ? 'Copiado!' : 'Copiar mensagem'}</Text>
          </Pressable>
        </View>
        <Pressable onPress={() => setShowShare(false)} className="w-full mt-3 py-3 items-center"><Text className="text-sm text-gray-500 font-semibold">Fechar</Text></Pressable>
      </BottomSheet>
    </View>
  );
}
