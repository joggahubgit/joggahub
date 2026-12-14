// Assinatura de um plano do clube: cartão, cobrança automática todo mês.
// Preço, desconto e regras vêm do banco, nunca do navegador. A linha nasce
// 'pending' e vira 'active' quando o Stripe confirma o 1º pagamento
// (stripe-webhook, volta da tela ou cron, o que chegar primeiro).
import Stripe from 'https://esm.sh/stripe@14.21.0';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { UserError, assertReturnUrl, checkoutExpiresAt, corsHeaders, json, round2, withSessionId } from '../_shared/checkout.ts';
import { brl, customerFor } from '../_shared/scheduled.ts';
import {
  LIVE_STATUSES, MEMBERSHIP_FEE_PERCENT, MODE_MEMBERSHIP, addMonths, brDate, dropPending, firstMonthDiscount, periodLabel,
} from '../_shared/membership.ts';

const TERM_KEYS = [
  'name', 'includes_classes', 'classes_per_day', 'classes_per_week', 'classes_per_month', 'sports',
  'includes_day_use', 'day_use_per_month',
];

/** Cupom "X% no 1º mês" (um por percentual, reaproveitado). */
async function firstMonthCoupon(stripe: Stripe, percent: number) {
  const id = `jh-primeiro-mes-${percent}`;
  try {
    return (await stripe.coupons.retrieve(id)).id;
  } catch {
    try {
      return (await stripe.coupons.create({ id, percent_off: percent, duration: 'once', name: `${percent}% no 1º mês` })).id;
    } catch {
      return (await stripe.coupons.retrieve(id)).id; // criado por outra assinatura neste instante
    }
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Unauthorized' }, 401);
    const supabaseUser = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error: authError } = await supabaseUser.auth.getUser();
    if (authError || !user) return json({ error: 'Unauthorized' }, 401);

    const body = await req.json();
    const successUrl = withSessionId(assertReturnUrl(body.successUrl, 'URL de retorno'));
    const cancelUrl = assertReturnUrl(body.cancelUrl, 'URL de cancelamento');
    const months = Number(body.months);
    if (typeof body.planId !== 'string' || !Number.isInteger(months)) throw new UserError('Escolha um plano e um período.');

    const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const { data: plan } = await db.from('membership_plans').select('*, venues(name, is_public)').eq('id', body.planId).maybeSingle();
    if (!plan || !plan.is_active) throw new UserError('Este plano não está disponível.');
    if (plan.venues?.is_public === false) throw new UserError('Esta arena ainda não está recebendo assinaturas pelo app.');
    const option = (plan.prices as { months: number; price: number }[]).find(p => p.months === months);
    if (!option) throw new UserError('Este período não é oferecido neste plano.');
    const price = round2(Number(option.price));
    // A tela mostra o preço; se o clube mudou nesse meio tempo, o aluno vê de novo antes de pagar
    if (body.expectedPrice != null && round2(Number(body.expectedPrice)) !== price) {
      throw new UserError('O clube atualizou o preço deste plano. Recarregue a página para ver o valor novo.');
    }

    const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', { apiVersion: '2023-10-16' });

    // ── Uma assinatura por clube ──
    const { data: previous, error: prevErr } = await db.from('memberships')
      .select('id, status, stripe_subscription_id, stripe_checkout_session_id')
      .eq('player_id', user.id).eq('venue_id', plan.venue_id);
    if (prevErr) throw new Error(`memberships: ${prevErr.message}`);
    for (const m of previous.filter(x => LIVE_STATUSES.includes(x.status))) {
      if (m.status === 'past_due') throw new UserError('Sua mensalidade neste clube está em aberto. Atualize o cartão em "Minhas assinaturas".');
      if (m.status === 'active' || m.stripe_subscription_id || !(await dropPending(stripe, db, m))) {
        throw new UserError('Você já é membro deste clube.');
      }
    }
    const isFirst = !previous.some(x => x.status !== 'pending');
    const discount = isFirst ? firstMonthDiscount(plan, months) : 0;

    // Taxa negociada com este clube; a assinatura guarda a de hoje e não muda depois
    const { data: payout, error: feeErr } = await db.from('venue_payout_settings')
      .select('membership_fee_percent').eq('venue_id', plan.venue_id).maybeSingle();
    if (feeErr) throw new Error(`venue_payout_settings: ${feeErr.message}`);
    const feePercent = Number(payout?.membership_fee_percent ?? MEMBERSHIP_FEE_PERCENT);

    const customer = await customerFor(stripe, db, user.id);
    const { data: membership, error: insertErr } = await db.from('memberships').insert({
      plan_id: plan.id,
      venue_id: plan.venue_id,
      player_id: user.id,
      commitment_months: months,
      terms: Object.fromEntries(TERM_KEYS.map(k => [k, plan[k]])),
      price_monthly: price,
      fee_percent: feePercent,
      fee_monthly: round2(price * feePercent / 100),
      first_month_discount: discount || null,
      status: 'pending',
      stripe_customer_id: customer,
    }).select('id').single();
    if (insertErr?.code === '23505') throw new UserError('Já existe um pagamento em andamento para este clube. Tente de novo em instantes.');
    if (insertErr || !membership) throw new Error(`memberships: ${insertErr?.message}`);

    const metadata = { mode: MODE_MEMBERSHIP, membershipId: membership.id, userId: user.id, planId: plan.id };
    const club = plan.venues?.name ?? 'Clube';
    const message = months > 0
      ? `Cobrança automática de ${brl(price)} por mês no cartão. Fidelidade de ${months} meses, até ${brDate(addMonths(new Date(), months).toISOString())}. Depois disso o plano continua mês a mês, sem fidelidade, até você encerrar.`
      : `Cobrança automática de ${brl(price)} por mês no cartão. Sem fidelidade: encerre quando quiser pelo app.`;

    try {
      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        locale: 'pt-BR',
        payment_method_types: ['card'],
        customer,
        client_reference_id: user.id,
        expires_at: checkoutExpiresAt(),
        // Sempre em reais: sem isto o Stripe converte para a moeda de quem está fora do Brasil
        // @ts-ignore: campo mais novo que os tipos desta versão da biblioteca
        adaptive_pricing: { enabled: false },
        line_items: [{
          price_data: {
            currency: 'brl',
            unit_amount: Math.round(price * 100),
            recurring: { interval: 'month' },
            product_data: { name: `${plan.name} — ${club}`, description: periodLabel(months) },
          },
          quantity: 1,
        }],
        ...(discount ? { discounts: [{ coupon: await firstMonthCoupon(stripe, discount) }] } : {}),
        custom_text: { submit: { message } },
        metadata,
        subscription_data: { metadata, description: `Mensalidade — ${plan.name} · ${club}` },
        success_url: successUrl,
        cancel_url: cancelUrl,
      });
      const { error: upErr } = await db.from('memberships').update({ stripe_checkout_session_id: session.id }).eq('id', membership.id);
      if (upErr) {
        await stripe.checkout.sessions.expire(session.id);
        throw new Error(`memberships: ${upErr.message}`);
      }
      return json({ url: session.url, sessionId: session.id });
    } catch (e) {
      await db.from('memberships').delete().eq('id', membership.id).eq('status', 'pending');
      throw e;
    }
  } catch (error) {
    if (error instanceof UserError) return json({ error: error.message }, 400);
    console.error('[create-membership-checkout]', error);
    return json({ error: 'Não foi possível iniciar a assinatura. Tente de novo.' }, 400);
  }
});
