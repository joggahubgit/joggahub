// "Aceita os planos do clube?" num curso / day use. Só aparece em clube que vende planos ou tem membros.
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase-gestor';

export function useVenueHasPlans(venueId: string | undefined) {
  const [has, setHas] = useState(false);
  useEffect(() => {
    if (!venueId) return;
    Promise.all([
      supabase.from('membership_plans').select('id, venues!inner(id)', { count: 'exact', head: true })
        .eq('venue_id', venueId).eq('venues.memberships_enabled', true),
      supabase.from('memberships').select('id', { count: 'exact', head: true }).eq('venue_id', venueId).in('status', ['active', 'past_due']),
    ]).then(([plans, members]) => setHas((plans.count ?? 0) + (members.count ?? 0) > 0));
  }, [venueId]);
  return has;
}

/** Devolve a mensagem de erro, ou null se gravou. */
export async function saveAcceptsPlans(classId: string, accepts: boolean) {
  const { error } = await supabase.rpc('set_class_membership', { p_class_id: classId, p_accepts: accepts });
  return error?.message ?? null;
}

export function AcceptsPlansField({ value, onChange, disabled }: { value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-start gap-3 border border-gray-200 rounded-xl px-3 py-2.5 cursor-pointer">
      <input type="checkbox" checked={value} disabled={disabled} onChange={e => onChange(e.target.checked)} className="mt-0.5 w-4 h-4 accent-purple-600" />
      <span className="text-sm text-gray-900">
        Aceita os planos do clube
        <span className="block text-xs text-gray-500">Quem tem plano entra com o saldo dele. Desmarcado, todos pagam o preço normal.</span>
      </span>
    </label>
  );
}
