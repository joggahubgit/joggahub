// Telefone dos jogadores (LGPD): a coluna profiles.phone não pode ser lida
// direto. O próprio jogador, gestores de clube e admins do JoggaHub leem pelo
// servidor (player_phones / search_players); os outros recebem vazio.
import type { SupabaseClient } from '@supabase/supabase-js';
// Recebe a conexão de quem chama: site, painel do gestor e admin têm sessões separadas.

/** Telefones dos jogadores pedidos, por id. Só vêm os que o usuário pode ver. */
export async function fetchPlayerPhones(supabase: SupabaseClient, ids: (string | null | undefined)[]): Promise<Record<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  if (!unique.length) return {};
  const out: Record<string, string> = {};
  for (let i = 0; i < unique.length; i += 500) {
    const { data, error } = await supabase.rpc('player_phones', { p_ids: unique.slice(i, i + 500) });
    if (error) {
      console.error('[player_phones]', error);
      continue;
    }
    for (const r of (data ?? []) as { id: string; phone: string | null }[]) if (r.phone) out[r.id] = r.phone;
  }
  return out;
}

export interface PlayerSearchResult { id: string; name: string; phone: string | null }

/** Busca jogadores por nome (ou telefone, para gestor/admin). */
export async function searchPlayers(supabase: SupabaseClient, q: string, limit = 8): Promise<PlayerSearchResult[]> {
  const { data, error } = await supabase.rpc('search_players', { p_q: q, p_limit: limit });
  if (error) {
    console.error('[search_players]', error);
    return [];
  }
  return (data ?? []) as PlayerSearchResult[];
}
