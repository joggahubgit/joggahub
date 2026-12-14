// Mensalidades do clube. O Stripe é quem manda na situação da assinatura:
// syncMembership lê de lá e grava aqui. Pode ser chamada quantas vezes for
// (webhook, volta do pagamento, cron): o resultado é sempre o mesmo e cada aviso
// sai uma vez só. Mesmas regras de src/app/lib/membershipPlans.ts.

import Stripe from 'https://esm.sh/stripe@14.21.0';
import { round2 } from './checkout.ts';
import { brl, releasePayments, sendServerEmail, siteUrl } from './scheduled.ts';

// deno-lint-ignore no-explicit-any
type Db = any;

/** Taxa JoggaHub sobre a mensalidade, descontada do clube. */
export const MEMBERSHIP_FEE_PERCENT = 8;
export const MEMBERSHIP_GRACE_DAYS = 7;
/** metadata.mode das sessões de mensalidade (o webhook as separa das reservas). */
export const MODE_MEMBERSHIP = 'membership';
export const MODE_MEMBERSHIP_CARD = 'membership_card';

export const LIVE_STATUSES = ['pending', 'active', 'past_due'];
export const periodLabel = (months: number) => (months === 0 ? 'Recorrente, sem fidelidade' : `Fidelidade de ${months} meses`);
export const brDate = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
export const brToday = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

const iso = (unix: number | null | undefined) => (unix ? new Date(unix * 1000).toISOString() : null);

/** Igual ao Stripe: 31/01 + 1 mês = 28/02 (o dia não "vaza" para o mês seguinte). */
export function addMonths(date: Date, months: number) {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

/** Desconto do 1º mês para este período, hoje. Quem chama confere se é a 1ª assinatura. */
// deno-lint-ignore no-explicit-any
export function firstMonthDiscount(plan: any, months: number): number {
  if (!plan.first_month_discount_percent) return 0;
  if (plan.first_month_discount_until && brToday() > plan.first_month_discount_until) return 0;
  if (plan.first_month_discount_needs_term && months === 0) return 0;
  return plan.first_month_discount_percent;
}

function statusFrom(s: Stripe.Subscription.Status): 'pending' | 'active' | 'past_due' | 'canceled' {
  if (s === 'active' || s === 'trialing') return 'active';
  if (s === 'past_due' || s === 'unpaid' || s === 'paused') return 'past_due';
  if (s === 'canceled' || s === 'incomplete_expired') return 'canceled';
  return 'pending';
}

/** Escapa nomes digitados por pessoas antes de irem para o HTML do e-mail. */
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const p = (html: string) => `<p style="font-size:15px;line-height:1.5;color:#374151;margin:0 0 12px;">${html}</p>`;
const button = (label: string) =>
  `<p style="margin:16px 0 0;"><a href="${siteUrl()}/memberships" style="background:#7c3aed;color:#ffffff;padding:12px 20px;border-radius:12px;text-decoration:none;font-weight:700;font-size:15px;">${label}</a></p>`;

// deno-lint-ignore no-explicit-any
export async function notifyMember(db: Db, m: any, title: string, message: string, cta = 'Ver minha assinatura') {
  await db.from('notifications').insert({ user_id: m.player_id, type: 'membership', title, message });
  await sendServerEmail(db, m.player_id, `${title} · JoggaHub`, esc(title), p(esc(message)) + button(cta));
}

/** Lê a assinatura no Stripe e atualiza a nossa linha. Devolve a situação ou null se não for nossa. */
export async function syncMembership(stripe: Stripe, db: Db, subscriptionId: string): Promise<string | null> {
  const sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['latest_invoice'] });
  if (sub.metadata?.mode !== MODE_MEMBERSHIP || !sub.metadata.membershipId) return null;

  const { data: m, error } = await db.from('memberships')
    .select('id, status, player_id, venue_id, terms, price_monthly, commitment_months, commitment_ends_at, fee_percent, past_due_since, venues(name)')
    .eq('id', sub.metadata.membershipId).maybeSingle();
  if (error) throw new Error(`memberships: ${error.message}`);
  if (!m) throw new Error(`assinatura sem linha no banco: ${sub.id}`);

  const status = statusFrom(sub.status);
  const invoice = sub.latest_invoice as Stripe.Invoice | null;
  const months = m.commitment_months ?? 0;
  const commitmentEnds = m.commitment_ends_at
    ?? (months > 0 && status !== 'pending' ? addMonths(new Date(sub.start_date * 1000), months).toISOString() : null);
  const pastDueSince = status === 'past_due'
    ? m.past_due_since ?? iso(invoice?.status === 'open' ? invoice.created : null) ?? new Date().toISOString()
    : null;

  // Mensalidades pagas, uma linha por fatura
  const paid = await stripe.invoices.list({ subscription: sub.id, status: 'paid', limit: 30 });
  const rows = paid.data.filter((i: Stripe.Invoice) => i.amount_paid > 0).map((i: Stripe.Invoice) => {
    const amount = i.amount_paid / 100;
    const period = i.lines.data[0]?.period;
    return {
      membership_id: m.id, venue_id: m.venue_id, player_id: m.player_id, stripe_invoice_id: i.id,
      amount, fee: round2(amount * Number(m.fee_percent) / 100),
      period_start: iso(period?.start), period_end: iso(period?.end),
      paid_at: iso(i.status_transitions?.paid_at ?? i.created),
    };
  });
  if (rows.length) {
    const { error: payErr } = await db.from('membership_payments')
      .upsert(rows, { onConflict: 'stripe_invoice_id', ignoreDuplicates: true });
    if (payErr) throw new Error(`membership_payments: ${payErr.message}`);
  }

  // Só quem de fato muda a situação avisa (webhook e tela podem chegar juntos)
  const { data: won, error: upErr } = await db.from('memberships').update({
    status,
    stripe_subscription_id: sub.id,
    stripe_customer_id: typeof sub.customer === 'string' ? sub.customer : sub.customer.id,
    current_period_start: iso(sub.current_period_start),
    current_period_end: iso(sub.current_period_end),
    commitment_ends_at: commitmentEnds,
    // Dia da cobrança em Brasília: é quando o saldo de aulas do mês recomeça
    billing_anchor: new Date(sub.billing_cycle_anchor * 1000).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }),
    past_due_since: pastDueSince,
    cancel_at_period_end: sub.cancel_at_period_end,
    ends_at: status === 'canceled'
      ? iso(sub.ended_at ?? sub.canceled_at)
      : iso(sub.cancel_at ?? (sub.cancel_at_period_end ? sub.current_period_end : null)),
    canceled_at: status === 'canceled' ? iso(sub.ended_at ?? sub.canceled_at) ?? new Date().toISOString() : null,
    synced_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq('id', m.id).eq('status', m.status).select('id');
  if (upErr) throw new Error(`memberships: ${upErr.message}`);
  if (!won?.length) return status;
  if (status !== 'pending') await reconcileMembership(db, m);
  if (status === m.status) return status;

  const plan = m.terms?.name ?? 'Mensalidade';
  const club = m.venues?.name ?? 'clube';
  if (status === 'active' && m.status === 'pending') {
    await notifyMember(db, m, 'Assinatura ativa',
      `Você agora é membro do ${club} no plano ${plan}. Próxima cobrança: ${brDate(iso(sub.current_period_end)!)}, ${brl(Number(m.price_monthly))} no cartão.`
      + (commitmentEnds ? ` Fidelidade até ${brDate(commitmentEnds)}.` : ''));
  } else if (status === 'active') {
    await notifyMember(db, m, 'Mensalidade em dia', `O pagamento do plano ${plan} (${club}) foi confirmado.`);
  } else if (status === 'past_due') {
    const until = brDate(new Date(Date.parse(pastDueSince!) + MEMBERSHIP_GRACE_DAYS * 24 * 3600_000).toISOString());
    await notifyMember(db, m, 'Mensalidade recusada',
      `O cartão do plano ${plan} (${club}) foi recusado. Atualize o cartão até ${until} para não perder os benefícios.`, 'Atualizar cartão');
  } else if (status === 'canceled' && m.status !== 'pending') {
    await notifyMember(db, m, 'Plano encerrado', `Seu plano ${plan} (${club}) terminou. Nada mais será cobrado.`);
  }
  return status;
}

/** "19/12 às 14:00" (Brasília), de uma hora real. */
const dueLabel = (isoDate: string) =>
  new Date(isoDate).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', ' às');

/**
 * Plano suspenso ou com término marcado: as aulas já marcadas que ele não cobre
 * mais passam a ser pagas pelo aluno (e deixam de ser, se o plano voltar).
 */
// deno-lint-ignore no-explicit-any
export async function reconcileMembership(db: Db, m: any) {
  const { data, error } = await db.rpc('membership_reconcile', { p_membership_id: m.id });
  if (error) throw new Error(`membership_reconcile: ${error.message}`);
  for (const r of data ?? []) {
    const [title, message, cta] = r.event === 'due'
      ? ['Pague para manter sua vaga',
        `Seu plano não cobre mais ${r.class_kind === 'day_use' ? 'o day use' : r.lessons === 1 ? '1 aula de' : `${r.lessons} aulas de`} "${r.class_title}". Pague ${brl(Number(r.amount))} + taxa até ${dueLabel(r.deadline)}, senão a vaga é cancelada.`,
        'Ver e pagar']
      : ['Seu plano voltou a cobrir', `"${r.class_title}" está de novo incluído no seu plano. Você não precisa pagar nada.`, 'Ver minha assinatura'];
    await notifyMember(db, m, title, message, cta);
  }
}

/** Cron: aulas a pagar com o prazo vencido. Cancela a vaga e devolve o que tiver sido pago. */
export async function expireDueClasses(stripe: Stripe, db: Db): Promise<number> {
  const { data: rows } = await db.from('class_enrollments')
    .select('id, player_id, stripe_payment_intent_id, extra_payment_intents, classes(title, venues(name, admin_id))')
    .eq('status', 'active').gt('due_lessons', 0).lt('due_deadline', new Date().toISOString()).limit(50);
  let n = 0;
  for (const e of rows ?? []) {
    const { data: what, error } = await db.rpc('class_due_expire', { p_enrollment_id: e.id });
    if (error) { console.error('[membership] class_due_expire', e.id, error); continue; }
    if (!what) continue;
    n++;
    const title = e.classes?.title ?? 'curso';
    const admin = e.classes?.venues?.admin_id;
    if (what === 'cancelled') {
      await db.from('scheduled_payments').update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('class_enrollment_id', e.id).in('status', ['scheduled', 'failed']);
      const pis = [e.stripe_payment_intent_id, ...(e.extra_payment_intents ?? [])].filter(Boolean);
      const ok = pis.length ? await releasePayments(stripe, pis, `class-due-expire-${e.id}`) : false;
      if (pis.length) await db.from('class_enrollments').update({ refunded: ok }).eq('id', e.id);
      await notifyMember(db, { player_id: e.player_id }, 'Vaga cancelada',
        `As aulas de "${title}" fora do seu plano não foram pagas no prazo e sua vaga foi cancelada.${ok ? ' O valor que você tinha pago foi devolvido.' : ''}`);
    }
    if (admin) {
      await db.from('notifications').insert({
        user_id: admin, type: 'payment_expired',
        title: what === 'cancelled' ? 'Vaga liberada por falta de pagamento' : 'Aluno com aulas em aberto',
        message: what === 'cancelled'
          ? `Um aluno perdeu a vaga em "${title}": o plano parou de cobrir e as aulas não foram pagas.`
          : `Um aluno de "${title}" não pagou as aulas que o plano deixou de cobrir. Ele continua inscrito: combine com ele.`,
      });
    }
  }
  return n;
}

/**
 * Cartão novo salvo: passa a valer para a assinatura e paga a mensalidade que
 * estiver em aberto. Devolve o erro em português se o banco recusar de novo.
 */
export async function applyMembershipCard(stripe: Stripe, db: Db, session: Stripe.Checkout.Session): Promise<string | null> {
  const { data: m } = await db.from('memberships').select('id, stripe_subscription_id')
    .eq('id', session.metadata?.membershipId).maybeSingle();
  if (!m?.stripe_subscription_id || !session.setup_intent) return null;
  const si = await stripe.setupIntents.retrieve(typeof session.setup_intent === 'string' ? session.setup_intent : session.setup_intent.id);
  const pm = typeof si.payment_method === 'string' ? si.payment_method : si.payment_method?.id;
  if (si.status !== 'succeeded' || !pm) return null;

  const sub = await stripe.subscriptions.retrieve(m.stripe_subscription_id);
  if (sub.status === 'canceled') return null;
  if (sub.default_payment_method !== pm) await stripe.subscriptions.update(sub.id, { default_payment_method: pm });

  let failed: string | null = null;
  const open = await stripe.invoices.list({ subscription: sub.id, status: 'open', limit: 5 });
  for (const inv of open.data) {
    try {
      await stripe.invoices.pay(inv.id, { payment_method: pm });
    } catch (e) {
      // Webhook e tela podem tentar ao mesmo tempo: se já foi paga, está tudo certo
      const now = await stripe.invoices.retrieve(inv.id);
      if (now.status === 'paid') continue;
      console.error('[membership] pagamento recusado', inv.id, e);
      failed = 'O cartão foi salvo, mas o banco recusou a mensalidade em aberto. Tente outro cartão.';
    }
  }
  await syncMembership(stripe, db, sub.id);
  return failed;
}

/** Sessão de mensalidade terminada (assinatura nova ou troca de cartão). */
export async function completeMembershipSession(
  stripe: Stripe, db: Db, session: Stripe.Checkout.Session,
): Promise<{ status: string; error?: string | null }> {
  if (session.status !== 'complete') return { status: 'open' };
  if (session.metadata?.mode === MODE_MEMBERSHIP_CARD) {
    return { status: 'card', error: await applyMembershipCard(stripe, db, session) };
  }
  const subId = typeof session.subscription === 'string' ? session.subscription : session.subscription?.id;
  if (!subId) return { status: 'open' };
  return { status: (await syncMembership(stripe, db, subId)) ?? 'open' };
}

/**
 * Checkout aberto e não pago. Fecha a sessão no Stripe antes de apagar a linha:
 * assim ninguém paga um link antigo de uma assinatura que não existe mais.
 * Devolve false se o pagamento já tinha sido feito (e então ativa a assinatura).
 */
export async function dropPending(
  stripe: Stripe, db: Db, m: { id: string; stripe_checkout_session_id: string | null },
): Promise<boolean> {
  if (m.stripe_checkout_session_id) {
    let session = await stripe.checkout.sessions.retrieve(m.stripe_checkout_session_id);
    if (session.status === 'open') {
      try {
        session = await stripe.checkout.sessions.expire(session.id);
      } catch {
        session = await stripe.checkout.sessions.retrieve(session.id);
        if (session.status === 'open') throw new Error('não foi possível fechar o pagamento anterior');
      }
    }
    if (session.status === 'complete') {
      await completeMembershipSession(stripe, db, session);
      return false;
    }
  }
  await db.from('memberships').delete().eq('id', m.id).eq('status', 'pending').is('stripe_subscription_id', null);
  return true;
}
