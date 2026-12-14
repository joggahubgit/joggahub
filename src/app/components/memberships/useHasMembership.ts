import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

/** Tem ou já teve um plano: só então "Minhas assinaturas" aparece nos menus. */
export function useHasMembership(userId: string | undefined) {
  const [has, setHas] = useState(false);
  useEffect(() => {
    if (!userId) { setHas(false); return; }
    let alive = true;
    supabase.from('memberships').select('id', { count: 'exact', head: true }).eq('player_id', userId).neq('status', 'pending')
      .then(({ count }) => { if (alive) setHas((count ?? 0) > 0); });
    return () => { alive = false; };
  }, [userId]);
  return has;
}
