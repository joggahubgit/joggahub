// Port of src/app/components/memberships/MyMembershipsPage.tsx (web): planos do
// jogador, troca de cartão e término. Também é a volta do Stripe depois de assinar.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, CheckCircle, ChevronDown, ChevronUp, Crown } from 'lucide-react-native';
import { Text } from '@/components/ui/Text';
import { PageHeader } from '@/components/ui/PageHeader';
import { useAuth } from '@/features/auth/AuthProvider';
import {
  changeMembershipCard, endMembership, fetchMyMemberships, resumeMembership, syncMembershipSession, type MembershipRow,
} from '@/features/memberships/api';
import { DueLessonsBanner } from '@/features/memberships/PlanCoverage';
import {
  balanceLines, discountedPrice, formatBRL, graceEndsAt, inCommitment, membershipDate, membershipIsUsable, membershipStatusLabel,
  periodLabel, planIncludes, shortDay, sportLabel, type MembershipTone, type PlanBalance, type PlanTerms,
} from '@/lib/shared';
import palette from '../../../tailwind.palette';

const TONE: Record<MembershipTone, [string, string]> = {
  ok: ['bg-green-50', 'text-green-700'], warn: ['bg-amber-50', 'text-amber-700'], bad: ['bg-red-50', 'text-red-600'], off: ['bg-gray-100', 'text-gray-500'],
};

export default function MembershipsScreen() {
  const { session_id } = useLocalSearchParams<{ session_id?: string }>();
  const { session } = useAuth();
  const userId = session!.user.id;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['myMemberships', userId], queryFn: () => fetchMyMemberships(userId) });
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirming, setConfirming] = useState(!!session_id?.startsWith('cs_'));
  const handled = useRef<string | null>(null);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  // Volta do Stripe: o servidor confirma na hora; se demorar, tenta por ~20s
  const confirm = useCallback(async (sessionId: string) => {
    if (handled.current === sessionId) return;
    handled.current = sessionId;
    setNotice(null);
    setConfirming(true);
    let result: { ok: boolean; text: string } = { ok: false, text: 'O pagamento ainda está sendo confirmado. Você recebe um aviso assim que o plano for ativado.' };
    for (let i = 0; i < 10 && alive.current; i++) {
      try {
        const r = await syncMembershipSession(sessionId);
        if (r.status !== 'open') {
          result = r.status === 'card'
            ? r.error ? { ok: false, text: r.error } : { ok: true, text: 'Cartão atualizado.' }
            : { ok: true, text: 'Assinatura confirmada. Boas-vindas ao clube!' };
          break;
        }
      } catch (e) {
        result = { ok: false, text: (e as Error).message };
      }
      await new Promise(r => setTimeout(r, 2000));
    }
    qc.invalidateQueries();
    if (!alive.current) return;
    setNotice(result);
    setConfirming(false);
  }, [qc]);

  useEffect(() => { if (session_id?.startsWith('cs_')) confirm(session_id); }, [session_id, confirm]);

  const rows = q.data?.rows ?? [];
  const live = rows.filter(r => r.status !== 'canceled');
  const ended = rows.filter(r => r.status === 'canceled');

  return (
    <View className="flex-1 bg-gray-50">
      <PageHeader title="Minhas assinaturas" />
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={palette.violet['600']} />}
      >
        {confirming && (
          <View className="bg-white border border-gray-200 rounded-2xl px-4 py-3 flex-row items-center gap-3">
            <ActivityIndicator color={palette.violet['600']} />
            <Text className="text-sm text-gray-700">Confirmando com o banco...</Text>
          </View>
        )}
        {notice && (
          <View accessibilityLiveRegion="polite" className={`rounded-2xl px-4 py-3 flex-row gap-3 border ${notice.ok ? 'bg-green-50 border-green-200' : 'bg-amber-50 border-amber-200'}`}>
            {notice.ok ? <CheckCircle size={20} color={palette.green['800']} /> : <AlertTriangle size={20} color={palette.amber['900']} />}
            <Text className={`flex-1 text-sm ${notice.ok ? 'text-green-800' : 'text-amber-900'}`}>{notice.text}</Text>
          </View>
        )}

        {(q.data?.due ?? []).map(d => d.classes && (
          <DueLessonsBanner key={d.id} enrollment={d} dayUse={d.classes.kind === 'day_use'} title={d.classes.title} />
        ))}

        {q.isPending ? (
          <View className="items-center py-10"><ActivityIndicator color={palette.violet['600']} /></View>
        ) : q.isError ? (
          <Text className="text-center text-sm text-red-600 py-10">Não foi possível carregar. Puxe para tentar de novo.</Text>
        ) : !rows.length && !confirming ? (
          <View className="items-center py-12">
            <Crown size={40} color={palette.gray['300']} />
            <Text className="text-sm text-gray-500 mt-3 text-center">Você ainda não assina nenhum plano.</Text>
            <Text className="text-sm text-gray-500 text-center">Os planos ficam na aba &quot;Planos&quot; da página de cada quadra.</Text>
          </View>
        ) : (
          <>
            {live.map(m => (
              <MembershipCard key={m.id} m={m} onCardChanged={confirm} onChanged={text => { setNotice({ ok: true, text }); qc.invalidateQueries(); }} />
            ))}
            {ended.length > 0 && (
              <View className="pt-2">
                <Text className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Encerradas</Text>
                <View className="bg-white rounded-2xl border border-gray-200">
                  {ended.map((m, i) => (
                    <View key={m.id} className={`px-4 py-3 flex-row justify-between gap-3 ${i ? 'border-t border-gray-100' : ''}`}>
                      <Text className="flex-1 text-sm text-gray-700" numberOfLines={1}>{m.terms?.name} · {m.venues?.name}</Text>
                      <Text className="text-sm text-gray-400">{m.canceled_at ? membershipDate(m.canceled_at) : ''}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Balance({ terms, balance }: { terms: PlanTerms; balance: PlanBalance }) {
  const lines = balanceLines(terms, balance);
  if (!lines.length) return null;
  return (
    <View className="mt-3 bg-violet-50 rounded-xl p-3 gap-2">
      {lines.map(l => (
        <View key={l.label}>
          <View className="flex-row justify-between">
            <Text className="text-sm text-gray-700">{l.label}</Text>
            <Text className="text-sm text-gray-900"><Text className="text-sm font-bold text-gray-900">{l.left}</Text> de {l.limit} {l.left === 1 ? 'restante' : 'restantes'}</Text>
          </View>
          <View className="mt-1 h-1.5 rounded-full bg-violet-200 overflow-hidden">
            <View className="h-full bg-violet-600" style={{ width: `${(l.left / l.limit) * 100}%` }} />
          </View>
        </View>
      ))}
      <Text className="text-xs text-gray-500">O saldo do mês recomeça em {shortDay(balance.month_end)}. Cada aula conta no mês e na semana da data dela.</Text>
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row justify-between">
      <Text className="text-sm text-gray-500">{label}</Text>
      <Text className="text-sm text-gray-900">{value}</Text>
    </View>
  );
}

function MembershipCard({ m, onChanged, onCardChanged }: { m: MembershipRow; onChanged: (text: string) => void; onCardChanged: (sessionId: string) => void }) {
  const [asking, setAsking] = useState(false);
  const [showPayments, setShowPayments] = useState(false);
  const [busy, setBusy] = useState<'card' | 'end' | 'resume' | null>(null);
  const [error, setError] = useState('');
  const st = membershipStatusLabel(m);
  const committed = inCommitment(m);
  const price = Number(m.price_monthly);
  const endDate = committed ? m.commitment_ends_at : m.current_period_end;

  async function run(kind: 'card' | 'end' | 'resume', fn: () => Promise<void>) {
    setBusy(kind);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  const changeCard = () => run('card', async () => {
    const done = await changeMembershipCard(m.id);
    if (done) onCardChanged(done.sessionId);
  });
  const end = () => run('end', async () => { await endMembership(m.id); setAsking(false); onChanged('Término confirmado.'); });
  const resume = () => run('resume', async () => { await resumeMembership(m.id); onChanged('Seu plano continua normalmente.'); });

  return (
    <View className="bg-white rounded-2xl border border-gray-200 p-4">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <Text className="font-bold text-gray-900 text-base">{m.terms?.name ?? 'Plano'}</Text>
          <Text className="text-sm text-gray-500">{m.venues?.name}</Text>
        </View>
        <View className={`px-2 py-0.5 rounded-full ${TONE[st.tone][0]}`}>
          <Text className={`text-[11px] font-semibold ${TONE[st.tone][1]}`}>{st.label}</Text>
        </View>
      </View>

      {m.status === 'past_due' && !!m.past_due_since && (
        <View className="mt-3 bg-amber-50 border border-amber-200 rounded-xl p-3">
          <Text className="text-sm text-amber-900">
            O banco recusou a mensalidade de {formatBRL(price)}.{' '}
            {membershipIsUsable(m)
              ? `Atualize o cartão até ${membershipDate(graceEndsAt(m.past_due_since).toISOString())} para não perder os benefícios.`
              : 'Os benefícios estão suspensos até o pagamento.'}
          </Text>
          <Pressable onPress={changeCard} disabled={!!busy} accessibilityRole="button" className={`mt-2 w-full py-2.5 rounded-xl bg-violet-600 items-center ${busy ? 'opacity-60' : ''}`}>
            <Text className="text-white font-semibold text-sm">{busy === 'card' ? 'Abrindo...' : 'Atualizar cartão e pagar'}</Text>
          </Pressable>
        </View>
      )}

      {m.terms && m.balance && membershipIsUsable(m) && <Balance terms={m.terms} balance={m.balance} />}

      {m.terms && (
        <View className="mt-3 gap-1">
          {planIncludes(m.terms, sportLabel).map(l => (
            <View key={l} className="flex-row gap-2">
              <Check size={16} color={palette.violet['600']} />
              <Text className="flex-1 text-sm text-gray-700">{l}</Text>
            </View>
          ))}
        </View>
      )}

      <View className="mt-3 pt-3 border-t border-gray-100 gap-1">
        <Line label="Mensalidade" value={formatBRL(price)} />
        <Line label="Período" value={periodLabel(m.commitment_months)} />
        {!!m.commitment_ends_at && <Line label={committed ? 'Fidelidade até' : 'Fidelidade cumprida em'} value={membershipDate(m.commitment_ends_at)} />}
        {m.status === 'active' && !!m.current_period_end && (!m.ends_at || new Date(m.ends_at) > new Date(m.current_period_end)) && (
          <Line label="Próxima cobrança" value={membershipDate(m.current_period_end)} />
        )}
      </View>

      {m.membership_payments.length > 0 && (
        <View className="mt-3">
          <Pressable onPress={() => setShowPayments(v => !v)} accessibilityRole="button" accessibilityState={{ expanded: showPayments }} hitSlop={8} className="flex-row items-center gap-1 self-start">
            <Text className="text-sm text-gray-500">Pagamentos ({m.membership_payments.length})</Text>
            {showPayments ? <ChevronUp size={14} color={palette.gray['500']} /> : <ChevronDown size={14} color={palette.gray['500']} />}
          </Pressable>
          {showPayments && m.membership_payments.map(p => (
            <View key={p.id} className="flex-row justify-between py-1">
              <Text className="text-sm text-gray-600">{membershipDate(p.paid_at)}</Text>
              <Text className="text-sm text-gray-900">{formatBRL(Number(p.amount))}</Text>
            </View>
          ))}
        </View>
      )}
      {m.membership_payments.length <= 1 && !!m.first_month_discount && (
        <Text className="mt-2 text-xs text-gray-500">Primeiro mês com {m.first_month_discount}% de desconto: {formatBRL(discountedPrice(price, m.first_month_discount))}.</Text>
      )}

      {!!error && <Text className="mt-3 text-sm text-red-600">{error}</Text>}

      {asking ? (
        <View className="mt-3 bg-gray-50 rounded-xl p-3 gap-3">
          <Text className="text-sm text-gray-700">
            {m.status === 'past_due' ? 'Seu plano termina agora e a mensalidade em aberto deixa de ser cobrada.'
              : committed ? `Seu plano tem fidelidade até ${membershipDate(m.commitment_ends_at!)}. As mensalidades continuam até lá e o plano termina nessa data, sem renovar.`
                : `Você usa o plano até ${endDate ? membershipDate(endDate) : 'o fim do mês pago'} e não é mais cobrado.`}
            {' '}Aulas já marcadas para depois disso passam a ser pagas à parte.
          </Text>
          <View className="flex-row gap-2">
            <Pressable onPress={() => setAsking(false)} disabled={!!busy} accessibilityRole="button" className="flex-1 py-2.5 rounded-xl border border-gray-200 bg-white items-center">
              <Text className="text-sm font-semibold text-gray-700">Voltar</Text>
            </Pressable>
            <Pressable onPress={end} disabled={!!busy} accessibilityRole="button" className={`flex-1 py-2.5 rounded-xl bg-red-600 items-center ${busy ? 'opacity-60' : ''}`}>
              <Text className="text-sm font-semibold text-white">{busy === 'end' ? 'Aguarde...' : committed ? 'Não renovar' : 'Encerrar'}</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View className="mt-3 flex-row flex-wrap gap-x-5 gap-y-2">
          {m.status === 'active' && (
            <Pressable onPress={changeCard} disabled={!!busy} accessibilityRole="button" hitSlop={8}>
              <Text className="text-sm font-semibold text-violet-700">{busy === 'card' ? 'Abrindo...' : 'Trocar cartão'}</Text>
            </Pressable>
          )}
          {!m.ends_at && !(m.status === 'past_due' && committed) && (
            <Pressable onPress={() => setAsking(true)} accessibilityRole="button" hitSlop={8}>
              <Text className="text-sm font-semibold text-gray-500">{committed ? 'Não renovar' : 'Encerrar plano'}</Text>
            </Pressable>
          )}
          {!!m.ends_at && m.canceled_by === 'member' && (
            <Pressable onPress={resume} disabled={!!busy} accessibilityRole="button" hitSlop={8}>
              <Text className="text-sm font-semibold text-violet-700">{busy === 'resume' ? 'Aguarde...' : 'Continuar com o plano'}</Text>
            </Pressable>
          )}
          {!!m.ends_at && m.canceled_by === 'club' && <Text className="text-sm text-gray-500">Término marcado pelo clube.</Text>}
        </View>
      )}
    </View>
  );
}
