// Denunciar e bloquear (site). Recebe a conexão de quem chama.
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ReportReason } from '@/app/lib/moderation';

/** Ids das pessoas que o usuário bloqueou. */
export async function fetchBlockedIds(client: SupabaseClient): Promise<Set<string>> {
  const { data } = await client.from('user_blocks').select('blocked_id');
  return new Set((data ?? []).map((r: { blocked_id: string }) => r.blocked_id));
}

export async function setBlocked(client: SupabaseClient, blockerId: string, blockedId: string, blocked: boolean) {
  const { error } = blocked
    ? await client.from('user_blocks').upsert({ blocker_id: blockerId, blocked_id: blockedId }, { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true })
    : await client.from('user_blocks').delete().eq('blocker_id', blockerId).eq('blocked_id', blockedId);
  if (error) throw new Error('Não foi possível salvar. Tente novamente.');
}

/** Envia a denúncia; lança erro com a mensagem do servidor. */
export async function sendReport(client: SupabaseClient, opts: { reason: ReportReason; messageId?: string; reportedUserId?: string; details?: string }) {
  const { data, error } = await client.functions.invoke('report-content', { body: opts });
  if (error) {
    let msg = 'Não foi possível enviar a denúncia. Tente novamente.';
    try { msg = (await (error as { context?: Response }).context?.json())?.error ?? msg; } catch { /* keep default */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
}
