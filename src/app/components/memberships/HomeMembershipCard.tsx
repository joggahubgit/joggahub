// Card do plano na Home, só para quem assina: saldo do mês ou o que precisa resolver.
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Crown } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { MEMBERSHIPS_ENABLED } from '../../lib/features';
import { balanceSummary, membershipIsUsable, type Membership, type PlanBalance } from '../../lib/membershipPlans';

type Row = Pick<Membership, 'id' | 'status' | 'terms' | 'past_due_since'> & { venues: { name: string } | null; balance?: PlanBalance | null };

export function HomeMembershipCard({ userId }: { userId: string }) {
  const navigate = useNavigate();
  const [rows, setRows] = useState<Row[]>([]);
  const [due, setDue] = useState(0);

  useEffect(() => {
    if (!MEMBERSHIPS_ENABLED) return;
    let alive = true;
    (async () => {
      const [{ data }, { count }] = await Promise.all([
        supabase.from('memberships').select('id, status, terms, past_due_since, venues(name)')
          .eq('player_id', userId).in('status', ['active', 'past_due']).order('created_at'),
        supabase.from('class_enrollments').select('id', { count: 'exact', head: true })
          .eq('player_id', userId).eq('status', 'active').gt('due_lessons', 0),
      ]);
      const list = (data as unknown as Row[]) ?? [];
      const balances = await Promise.all(list.map(m => supabase.rpc('membership_balance', { p_membership_id: m.id })));
      if (!alive) return;
      setRows(list.map((m, i) => ({ ...m, balance: balances[i].data as PlanBalance | null })));
      setDue(count ?? 0);
    })();
    return () => { alive = false; };
  }, [userId]);

  if (!rows.length && !due) return null;
  return (
    <div className="px-6 pt-5 space-y-2">
      {due > 0 && (
        <button onClick={() => navigate('/memberships')} className="w-full text-left bg-amber-50 border border-amber-200 rounded-2xl px-4 py-3 flex items-center gap-3">
          <span className="flex-1 text-sm text-amber-900"><b>Pague para manter sua vaga.</b> Seu plano não cobre mais aulas que você já marcou.</span>
          <ChevronRight className="w-4 h-4 text-amber-700 flex-shrink-0" />
        </button>
      )}
      {rows.map(m => {
        const late = m.status === 'past_due';
        return (
          <button key={m.id} onClick={() => navigate('/memberships')} className="w-full text-left bg-white border border-gray-200 rounded-2xl px-4 py-3 flex items-center gap-3">
            <span className="w-9 h-9 rounded-full bg-violet-100 flex items-center justify-center flex-shrink-0"><Crown className="w-4 h-4 text-violet-600" /></span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-semibold text-gray-900 truncate">{m.terms?.name ?? 'Plano'} <span className="font-normal text-gray-500">· {m.venues?.name}</span></span>
              <span className={`block text-xs ${late ? 'text-amber-700 font-semibold' : 'text-gray-500'}`}>
                {late ? (membershipIsUsable(m) ? 'Pagamento recusado. Atualize o cartão' : 'Plano suspenso. Atualize o cartão')
                  : m.terms && m.balance ? balanceSummary(m.terms, m.balance) : 'Ver meu plano'}
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-gray-300 flex-shrink-0" />
          </button>
        );
      })}
    </div>
  );
}
