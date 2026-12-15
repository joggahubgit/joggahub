/**
 * Mensalidades no app: mesmas consultas e regras do site
 * (src/app/components/memberships/*, src/app/lib/memberships.ts). O servidor
 * cria e altera a assinatura; o app só lê e chama as funções.
 */
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { readFnError } from '@/lib/fnError';
import { MEMBERSHIP_COLUMNS, PLAN_COLUMNS, type Membership, type MembershipPlan, type PlanBalance } from '@/lib/shared';

/** Colunas de class_enrollments com as aulas que o plano deixou de cobrir. */
export interface DueFields { id: string; due_lessons?: number; due_amount?: number; due_deadline?: string | null }

async function call<T>(fn: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(fn, { body });
  if (error) throw new Error(await readFnError(error, 'Não foi possível concluir. Verifique a conexão e tente de novo.'));
  return data as T;
}

/**
 * Abre o Stripe no navegador do sistema e devolve o session_id da volta, ou
 * null se a pessoa fechou ou desistiu (a URL de desistência não tem session_id).
 */
async function openStripe(url: string): Promise<{ sessionId: string } | null> {
  const result = await WebBrowser.openAuthSessionAsync(url, Linking.createURL(''));
  if (result.type !== 'success') return null;
  const { queryParams } = Linking.parse(result.url);
  const id = queryParams?.session_id;
  return typeof id === 'string' && id.startsWith('cs_') ? { sessionId: id } : null;
}

// ── Planos do clube ─────────────────────────────────────────────────────────

/** Planos à venda no clube (vazio = a aba nem aparece). */
export async function fetchClubPlans(venueId: string): Promise<MembershipPlan[]> {
  const { data, error } = await supabase.from('membership_plans').select(PLAN_COLUMNS)
    .eq('venue_id', venueId).eq('is_active', true).order('sort_order').order('created_at');
  if (error) throw error;
  return (data as unknown as MembershipPlan[]) ?? [];
}

/** Assinaturas (atuais e antigas) do jogador neste clube. */
export async function fetchMineAtClub(venueId: string, userId: string): Promise<{ plan_id: string; status: string }[]> {
  const { data, error } = await supabase.from('memberships').select('plan_id, status')
    .eq('venue_id', venueId).eq('player_id', userId).neq('status', 'pending');
  if (error) throw error;
  return data ?? [];
}

/** Assina um plano. Na volta do pagamento abre "Minhas assinaturas", que confirma com o servidor. */
export async function startMembership(planId: string, months: number, expectedPrice: number) {
  const back = Linking.createURL('memberships');
  const { url } = await call<{ url: string }>('create-membership-checkout', { planId, months, expectedPrice, successUrl: back, cancelUrl: back });
  const done = await openStripe(url);
  if (done) router.push({ pathname: '/memberships', params: { session_id: done.sessionId } });
}

// ── Minhas assinaturas ──────────────────────────────────────────────────────

export type MembershipRow = Membership & {
  venues: { name: string } | null;
  membership_payments: { id: string; amount: number; paid_at: string }[];
  balance?: PlanBalance | null;
};
export type DueRow = DueFields & { classes: { id: string; kind: string; title: string } | null };

async function withBalances<T extends { id: string; status: string; balance?: PlanBalance | null }>(list: T[]): Promise<T[]> {
  return Promise.all(list.map(async m => {
    if (m.status === 'canceled') return m;
    const { data } = await supabase.rpc('membership_balance', { p_membership_id: m.id });
    return { ...m, balance: data as PlanBalance | null };
  }));
}

export async function fetchMyMemberships(userId: string): Promise<{ rows: MembershipRow[]; due: DueRow[] }> {
  const [{ data, error }, { data: due }] = await Promise.all([
    supabase.from('memberships')
      .select(`${MEMBERSHIP_COLUMNS}, venues(name), membership_payments(id, amount, paid_at)`)
      .eq('player_id', userId).neq('status', 'pending')
      .order('created_at', { ascending: false }).order('paid_at', { referencedTable: 'membership_payments', ascending: false }),
    supabase.from('class_enrollments').select('id, due_lessons, due_amount, due_deadline, classes(id, kind, title)')
      .eq('player_id', userId).eq('status', 'active').gt('due_lessons', 0),
  ]);
  if (error) throw error;
  return { rows: await withBalances((data as unknown as MembershipRow[]) ?? []), due: (due as unknown as DueRow[]) ?? [] };
}

export type HomeMembership = Pick<Membership, 'id' | 'status' | 'terms' | 'past_due_since'> & { venues: { name: string } | null; balance?: PlanBalance | null };

/** Card da Home: planos ativos e quantas inscrições têm aulas a pagar. */
export async function fetchHomeMemberships(userId: string): Promise<{ rows: HomeMembership[]; due: number }> {
  const [{ data, error }, { count }] = await Promise.all([
    supabase.from('memberships').select('id, status, terms, past_due_since, venues(name)')
      .eq('player_id', userId).in('status', ['active', 'past_due']).order('created_at'),
    supabase.from('class_enrollments').select('id', { count: 'exact', head: true })
      .eq('player_id', userId).eq('status', 'active').gt('due_lessons', 0),
  ]);
  if (error) throw error;
  return { rows: await withBalances((data as unknown as HomeMembership[]) ?? []), due: count ?? 0 };
}

/** Tem ou já teve um plano: só então "Minhas assinaturas" aparece nos menus. */
export function useHasMembership(userId: string | undefined) {
  const q = useQuery({
    queryKey: ['hasMembership', userId],
    enabled: !!userId,
    queryFn: async () => {
      const { count, error } = await supabase.from('memberships').select('id', { count: 'exact', head: true }).eq('player_id', userId!).neq('status', 'pending');
      if (error) throw error;
      return (count ?? 0) > 0;
    },
  });
  return q.data ?? false;
}

// ── Cartão, término e aulas fora do plano ───────────────────────────────────

/** Troca o cartão (e paga a mensalidade recusada, se houver). Devolve null se a pessoa desistiu. */
export async function changeMembershipCard(membershipId: string) {
  const back = Linking.createURL('memberships');
  const { url } = await call<{ url: string }>('manage-membership', { action: 'card', membershipId, successUrl: back, cancelUrl: back });
  return openStripe(url);
}

/** status 'open' = o Stripe ainda não confirmou; 'card' = troca de cartão. */
export const syncMembershipSession = (sessionId: string) =>
  call<{ status: string; error?: string | null }>('manage-membership', { action: 'sync', sessionId });

export const endMembership = (membershipId: string) =>
  call<{ status: string }>('manage-membership', { action: 'cancel', membershipId, as: 'member' });

export const resumeMembership = (membershipId: string) =>
  call<{ status: string }>('manage-membership', { action: 'resume', membershipId, as: 'member' });

/** Paga as aulas já marcadas que o plano deixou de cobrir. */
export async function payDueLessons(enrollmentId: string) {
  const { url } = await call<{ url: string }>('create-class-checkout-session', {
    enrollmentId,
    successUrl: Linking.createURL('aulas/pagamento', { queryParams: { fora_do_plano: '1' } }),
    cancelUrl: Linking.createURL('memberships'),
  });
  const done = await openStripe(url);
  if (done) router.push({ pathname: '/aulas/pagamento', params: { fora_do_plano: '1', session_id: done.sessionId } });
}
