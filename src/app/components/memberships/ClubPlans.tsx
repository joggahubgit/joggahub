// Aba "Planos" da página da quadra: o jogador compara os planos do clube e assina.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/app/contexts/AuthContext';
import { formatBRL } from '@/app/lib/classSchedule';
import { sportLabel } from '@/app/lib/gameConfig';
import {
  PLAN_COLUMNS, brToday, discountedPrice, firstMonthDiscount, lowestPrice, membershipDate, periodHint, periodLabel,
  planExcludesText, planIncludes, sortPrices, type MembershipPlan,
} from '@/app/lib/membershipPlans';
import { startMembership } from '@/app/lib/memberships';

/** Planos à venda no clube (vazio = a aba nem aparece). */
export async function loadClubPlans(venueId: string): Promise<MembershipPlan[]> {
  const { data, error } = await supabase.from('membership_plans').select(PLAN_COLUMNS)
    .eq('venue_id', venueId).eq('is_active', true).order('sort_order').order('created_at');
  if (error) console.error('[plans]', error);
  return (data as unknown as MembershipPlan[]) ?? [];
}

export default function ClubPlans({ plans }: { plans: MembershipPlan[] }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const venueId = plans[0]?.venue_id;
  // undefined = carregando; desconto do 1º mês só para quem nunca assinou aqui
  const [mine, setMine] = useState<{ plan_id: string; status: string }[] | undefined>();
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    if (!venueId) return;
    if (!user) { setMine([]); return; }
    supabase.from('memberships').select('plan_id, status').eq('venue_id', venueId).eq('player_id', user.id).neq('status', 'pending')
      .then(({ data }) => setMine(data ?? []));
  }, [venueId, user?.id]);

  if (!mine) return <p className="text-center text-sm text-gray-400 py-10">Carregando...</p>;
  const current = mine.find(m => m.status !== 'canceled');

  return (
    <div className="space-y-3">
      {current && (
        <button onClick={() => navigate('/memberships')} className="w-full text-left bg-violet-50 border border-violet-200 rounded-2xl px-4 py-3 text-sm text-violet-900">
          Você já é membro deste clube. <span className="font-semibold underline">Ver minha assinatura</span>
        </button>
      )}
      {plans.map(p => (
        <PlanCard key={p.id} plan={p} isFirst={mine.length === 0} isCurrent={current?.plan_id === p.id} blocked={!!current}
          open={openId === p.id} onToggle={() => setOpenId(openId === p.id ? null : p.id)} />
      ))}
    </div>
  );
}

function PlanCard({ plan, isFirst, isCurrent, blocked, open, onToggle }: {
  plan: MembershipPlan; isFirst: boolean; isCurrent: boolean; blocked: boolean; open: boolean; onToggle: () => void;
}) {
  const prices = sortPrices(plan.prices);
  const [months, setMonths] = useState(prices[0].months);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const today = brToday();
  const discountOf = (m: number) => (isFirst ? firstMonthDiscount(plan, m, today) : 0);
  const best = Math.max(...prices.map(x => discountOf(x.months)));
  const chosen = prices.find(x => x.months === months) ?? prices[0];
  const price = Number(chosen.price);
  const discount = discountOf(chosen.months);

  async function subscribe() {
    setBusy(true);
    setError('');
    try {
      await startMembership(supabase, plan.id, chosen.months, price);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className={`bg-white rounded-2xl border p-4 ${open ? 'border-violet-300 shadow-sm' : 'border-gray-200'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-bold text-gray-900">{plan.name}</h3>
          {plan.description && <p className="text-sm text-gray-500">{plan.description}</p>}
        </div>
        <div className="text-right flex-shrink-0">
          {prices.length > 1 && <p className="text-[11px] text-gray-400">a partir de</p>}
          <p className="font-bold text-violet-700">{formatBRL(lowestPrice(plan.prices) ?? 0)}<span className="text-xs font-normal text-gray-400">/mês</span></p>
        </div>
      </div>

      <ul className="mt-3 space-y-1">
        {planIncludes(plan, sportLabel).map(l => (
          <li key={l} className="flex gap-2 text-sm text-gray-700"><Check className="w-4 h-4 text-violet-600 flex-shrink-0 mt-0.5" />{l}</li>
        ))}
      </ul>
      {best > 0 && (
        <p className="mt-2 text-xs font-semibold text-violet-700">
          {best}% de desconto no primeiro mês{plan.first_month_discount_needs_term && prices.some(x => x.months === 0) ? ', nos períodos com fidelidade' : ''}
          {plan.first_month_discount_until ? `, até ${membershipDate(`${plan.first_month_discount_until}T12:00:00Z`)}` : ''}
        </p>
      )}

      {open && !blocked && (
        <div className="mt-4 pt-4 border-t border-gray-100 space-y-3">
          <div className="space-y-2" role="radiogroup" aria-label="Período">
            {prices.map(x => {
              const on = x.months === chosen.months;
              return (
                <button key={x.months} role="radio" aria-checked={on} onClick={() => setMonths(x.months)}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border text-left ${on ? 'border-violet-600 bg-violet-50' : 'border-gray-200'}`}>
                  <span>
                    <span className="block text-sm font-semibold text-gray-900">{periodLabel(x.months)}</span>
                    <span className="block text-xs text-gray-500">{periodHint(x.months)}</span>
                  </span>
                  <span className="text-sm font-bold text-gray-900 whitespace-nowrap">{formatBRL(Number(x.price))}<span className="text-xs font-normal text-gray-400">/mês</span></span>
                </button>
              );
            })}
          </div>
          <div className="text-sm text-gray-700 space-y-1">
            <div className="flex justify-between"><span>Hoje</span><b>{formatBRL(discount ? discountedPrice(price, discount) : price)}</b></div>
            <div className="flex justify-between text-gray-500"><span>Depois, todo mês no cartão</span><span>{formatBRL(price)}</span></div>
          </div>
          <p className="text-xs text-gray-500">
            {chosen.months > 0
              ? `Você paga mês a mês e só pode sair depois de ${chosen.months} meses. Depois disso continua sem fidelidade, até você encerrar.`
              : 'Sem fidelidade: encerre quando quiser e use até o fim do mês pago.'}{' '}
            {planExcludesText(plan)}
          </p>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button onClick={subscribe} disabled={busy}
            className="w-full py-3 rounded-xl bg-violet-600 text-white font-semibold text-sm hover:bg-violet-700 disabled:opacity-60 flex items-center justify-center gap-2">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}{busy ? 'Abrindo pagamento...' : 'Assinar com cartão'}
          </button>
        </div>
      )}

      {isCurrent ? (
        <p className="mt-3 text-sm font-semibold text-violet-700">Seu plano atual</p>
      ) : !blocked && (
        <button onClick={onToggle} aria-expanded={open}
          className={`mt-3 w-full py-2.5 rounded-xl font-semibold text-sm ${open ? 'text-gray-500' : 'bg-violet-50 text-violet-700 hover:bg-violet-100'}`}>
          {open ? 'Fechar' : 'Ver períodos e assinar'}
        </button>
      )}
    </div>
  );
}
