// Chamadas ao servidor das mensalidades (site do jogador e painel do gestor).
import type { SupabaseClient } from '@supabase/supabase-js';

async function call<T>(db: SupabaseClient, fn: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke(fn, { body });
  if (error) {
    // O supabase-js esconde o corpo da resposta de erro em error.context
    const payload = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(payload?.error ?? 'Não foi possível concluir. Verifique a conexão e tente de novo.');
  }
  return data as T;
}

export async function startMembership(db: SupabaseClient, planId: string, months: number, expectedPrice: number) {
  const { url } = await call<{ url: string }>(db, 'create-membership-checkout', {
    planId, months, expectedPrice,
    successUrl: `${window.location.origin}/memberships`,
    cancelUrl: `${window.location.origin}${window.location.pathname}?tab=planos`,
  });
  window.location.href = url;
}

export async function changeMembershipCard(db: SupabaseClient, membershipId: string) {
  const back = `${window.location.origin}/memberships`;
  const { url } = await call<{ url: string }>(db, 'manage-membership', { action: 'card', membershipId, successUrl: back, cancelUrl: back });
  window.location.href = url;
}

/** Paga as aulas já marcadas que o plano deixou de cobrir. */
export async function payDueLessons(db: SupabaseClient, enrollmentId: string, backPath: string) {
  const { url } = await call<{ url: string }>(db, 'create-class-checkout-session', {
    enrollmentId,
    successUrl: `${window.location.origin}/aulas/pagamento?fora_do_plano=1`,
    cancelUrl: `${window.location.origin}${backPath}`,
  });
  window.location.href = url;
}

/** status 'open' = o Stripe ainda não confirmou; 'card' = troca de cartão. */
export const syncMembershipSession = (db: SupabaseClient, sessionId: string) =>
  call<{ status: string; error?: string | null }>(db, 'manage-membership', { action: 'sync', sessionId });

export const endMembership = (db: SupabaseClient, membershipId: string, as: 'member' | 'club') =>
  call<{ status: string }>(db, 'manage-membership', { action: 'cancel', membershipId, as });

export const resumeMembership = (db: SupabaseClient, membershipId: string, as: 'member' | 'club') =>
  call<{ status: string }>(db, 'manage-membership', { action: 'resume', membershipId, as });
