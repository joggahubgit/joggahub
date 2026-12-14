// Cron (a cada hora): confere no Stripe as mensalidades que podem ter mudado —
// renovou, foi recusada, terminou —, limpa pagamentos iniciados e abandonados e
// cancela vagas de aulas que o plano deixou de cobrir e não foram pagas no prazo.
// Sem efeito colateral: pode ser chamada a qualquer momento.
import Stripe from 'https://esm.sh/stripe@14.21.0';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/checkout.ts';
import { dropPending, expireDueClasses, syncMembership } from '../_shared/membership.ts';

const ago = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
  const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', { apiVersion: '2023-10-16' });

  // Virou o mês, virou há pouco (a fatura só fecha ~1h depois), está em aberto,
  // ou faz um dia que ninguém confere
  const { data: live, error } = await db.from('memberships').select('id, stripe_subscription_id')
    .in('status', ['active', 'past_due']).not('stripe_subscription_id', 'is', null)
    .or(`status.eq.past_due,current_period_end.lt.${ago(0)},current_period_start.gt.${ago(48)},synced_at.is.null,synced_at.lt.${ago(24)}`)
    .order('synced_at', { ascending: true, nullsFirst: true }).limit(150);
  if (error) {
    console.error('[sync-memberships]', error);
    return json({ error: 'Erro ao ler assinaturas' }, 500);
  }

  let synced = 0, dropped = 0, failed = 0;
  for (const m of live ?? []) {
    try {
      await syncMembership(stripe, db, m.stripe_subscription_id);
      synced++;
    } catch (e) {
      failed++;
      console.error('[sync-memberships]', m.id, e);
    }
  }

  // O checkout vence em 30 min
  const { data: pending } = await db.from('memberships').select('id, stripe_checkout_session_id')
    .eq('status', 'pending').lt('created_at', ago(1)).limit(50);
  for (const m of pending ?? []) {
    try {
      if (await dropPending(stripe, db, m)) dropped++;
    } catch (e) {
      failed++;
      console.error('[sync-memberships] pendente', m.id, e);
    }
  }

  let expired = 0;
  try {
    expired = await expireDueClasses(stripe, db);
  } catch (e) {
    failed++;
    console.error('[sync-memberships] aulas a pagar', e);
  }
  return json({ synced, dropped, expired, failed });
});
