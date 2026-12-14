// Ações numa assinatura já feita:
//   sync    {sessionId}         volta do pagamento: confirma na hora, sem esperar o webhook
//   cancel  {membershipId, as}  aluno: fim do mês pago, ou fim da fidelidade se ainda houver; clube: fim do mês pago
//   resume  {membershipId, as}  desfaz o término marcado (só quem marcou)
//   card    {membershipId}      troca o cartão; paga a mensalidade em aberto se houver
import Stripe from 'https://esm.sh/stripe@14.21.0';
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { UserError, assertReturnUrl, checkoutExpiresAt, corsHeaders, json, withSessionId } from '../_shared/checkout.ts';
import { MODE_MEMBERSHIP, MODE_MEMBERSHIP_CARD, brDate, completeMembershipSession, notifyMember, syncMembership } from '../_shared/membership.ts';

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
    const db = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '');
    const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY') ?? '', { apiVersion: '2023-10-16' });

    if (body.action === 'sync') {
      if (typeof body.sessionId !== 'string' || !body.sessionId.startsWith('cs_')) throw new UserError('Sessão de pagamento inválida.');
      const session = await stripe.checkout.sessions.retrieve(body.sessionId);
      if (session.metadata?.userId !== user.id) return json({ error: 'Esta sessão de pagamento não é sua.' }, 403);
      if (![MODE_MEMBERSHIP, MODE_MEMBERSHIP_CARD].includes(session.metadata?.mode ?? '')) throw new UserError('Sessão de pagamento inválida.');
      return json(await completeMembershipSession(stripe, db, session));
    }

    if (typeof body.membershipId !== 'string') throw new UserError('Assinatura não informada.');
    const { data } = await db.from('memberships')
      .select('id, player_id, status, terms, stripe_subscription_id, stripe_customer_id, commitment_ends_at, canceled_by, venues(name, admin_id)')
      .eq('id', body.membershipId).maybeSingle();
    // deno-lint-ignore no-explicit-any
    const m = data as any;
    const isMember = m?.player_id === user.id;
    const isClub = !!m && m.venues?.admin_id === user.id;
    if (!m || (!isMember && !isClub)) throw new UserError('Assinatura não encontrada.');
    if (!m.stripe_subscription_id || !['active', 'past_due'].includes(m.status)) throw new UserError('Esta assinatura não está ativa.');
    const subId: string = m.stripe_subscription_id;

    if (body.action === 'card') {
      if (!isMember) throw new UserError('Só o aluno pode trocar o próprio cartão.');
      const session = await stripe.checkout.sessions.create({
        mode: 'setup',
        locale: 'pt-BR',
        currency: 'brl',
        payment_method_types: ['card'],
        customer: m.stripe_customer_id,
        client_reference_id: user.id,
        expires_at: checkoutExpiresAt(),
        custom_text: {
          submit: {
            message: m.status === 'past_due'
              ? 'A mensalidade em aberto é cobrada neste cartão assim que você salvar. As próximas também serão cobradas nele.'
              : 'Nada é cobrado agora. As próximas mensalidades serão cobradas neste cartão.',
          },
        },
        metadata: { mode: MODE_MEMBERSHIP_CARD, membershipId: m.id, userId: user.id },
        success_url: withSessionId(assertReturnUrl(body.successUrl, 'URL de retorno')),
        cancel_url: assertReturnUrl(body.cancelUrl, 'URL de cancelamento'),
      });
      return json({ url: session.url });
    }

    // Quem administra o clube e também é aluno: vale a tela de onde veio o pedido
    const by = isClub && (body.as === 'club' || !isMember) ? 'club' : 'member';
    const setCanceledBy = (v: string | null) => db.from('memberships').update({ canceled_by: v }).eq('id', m.id);

    if (body.action === 'cancel') {
      const committed = !!m.commitment_ends_at && new Date(m.commitment_ends_at) > new Date();
      if (m.status === 'past_due') {
        if (by === 'member' && committed) {
          throw new UserError(`Seu plano tem fidelidade até ${brDate(m.commitment_ends_at)} e a mensalidade está em aberto. Atualize o cartão ou fale com o clube.`);
        }
        // Mês não pago: encerra já e para de tentar cobrar
        const open = await stripe.invoices.list({ subscription: subId, status: 'open', limit: 10 });
        await stripe.subscriptions.cancel(subId);
        await setCanceledBy(by);
        for (const inv of open.data) {
          await stripe.invoices.voidInvoice(inv.id).catch(e => console.error('[manage-membership] void', inv.id, e));
        }
        return json({ status: await syncMembership(stripe, db, subId) });
      }
      await stripe.subscriptions.update(subId, by === 'member' && committed
        ? { cancel_at: Math.floor(Date.parse(m.commitment_ends_at) / 1000), proration_behavior: 'none' }
        : { cancel_at_period_end: true });
      await setCanceledBy(by);
      const status = await syncMembership(stripe, db, subId);
      if (by === 'club') {
        const { data: now } = await db.from('memberships').select('ends_at').eq('id', m.id).single();
        await notifyMember(db, m, 'O clube encerrou seu plano',
          `Seu plano ${m.terms?.name ?? ''} (${m.venues?.name ?? 'clube'}) vale até ${brDate(now!.ends_at)}. Nada mais será cobrado.`);
      }
      return json({ status });
    }

    if (body.action === 'resume') {
      const sub = await stripe.subscriptions.retrieve(subId);
      if (!sub.cancel_at && !sub.cancel_at_period_end) throw new UserError('Esta assinatura não tem término marcado.');
      if (m.canceled_by !== by) {
        throw new UserError(m.canceled_by === 'club'
          ? 'O término foi marcado pelo clube. Fale com o clube para continuar.'
          : 'O término foi marcado pelo aluno: só o aluno pode desfazer.');
      }
      await stripe.subscriptions.update(subId, sub.cancel_at_period_end
        ? { cancel_at_period_end: false }
        : { cancel_at: '', proration_behavior: 'none' });
      await setCanceledBy(null);
      const status = await syncMembership(stripe, db, subId);
      if (by === 'club') {
        await notifyMember(db, m, 'Seu plano continua', `O clube ${m.venues?.name ?? ''} desfez o término do plano ${m.terms?.name ?? ''}. As cobranças mensais seguem normalmente.`);
      }
      return json({ status });
    }

    throw new UserError('Ação inválida.');
  } catch (error) {
    if (error instanceof UserError) return json({ error: error.message }, 400);
    console.error('[manage-membership]', error);
    return json({ error: 'Não foi possível concluir. Tente de novo.' }, 400);
  }
});
