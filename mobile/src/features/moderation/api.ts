// Denunciar e bloquear (app). Mesmo comportamento do site (src/lib/moderation.ts).
import { Alert } from 'react-native';
import { supabase } from '@/lib/supabase';
import { readFnError } from '@/lib/fnError';
import { BLOCK_EXPLANATION, REPORT_REASONS, REPORT_SENT_MESSAGE, type ReportReason } from '@/lib/shared';

/** Ids das pessoas que o usuário bloqueou. */
export async function fetchBlockedIds(): Promise<string[]> {
  const { data, error } = await supabase.from('user_blocks').select('blocked_id');
  if (error) throw error;
  return (data ?? []).map(r => r.blocked_id as string);
}

export async function setBlocked(blockerId: string, blockedId: string, blocked: boolean) {
  const { error } = blocked
    ? await supabase.from('user_blocks').upsert({ blocker_id: blockerId, blocked_id: blockedId }, { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true })
    : await supabase.from('user_blocks').delete().eq('blocker_id', blockerId).eq('blocked_id', blockedId);
  if (error) throw new Error('Não foi possível salvar. Tente novamente.');
}

export async function sendReport(opts: { reason: ReportReason; messageId?: string; reportedUserId?: string }) {
  const { data, error } = await supabase.functions.invoke('report-content', { body: opts });
  if (error) throw new Error(await readFnError(error, 'Não foi possível enviar a denúncia. Tente novamente.'));
  if (data?.error) throw new Error(data.error);
}

/** Pergunta o motivo (lista nativa) e envia a denúncia. */
export function askAndReport(target: { messageId?: string; reportedUserId?: string; title: string }) {
  Alert.alert(target.title, 'Qual o problema?', [
    ...REPORT_REASONS.map(r => ({
      text: r.label,
      onPress: async () => {
        try {
          await sendReport({ reason: r.id, messageId: target.messageId, reportedUserId: target.messageId ? undefined : target.reportedUserId });
          Alert.alert('Obrigado', REPORT_SENT_MESSAGE);
        } catch (e) {
          Alert.alert('Não foi possível enviar', (e as Error).message);
        }
      },
    })),
    { text: 'Cancelar', style: 'cancel' as const },
  ]);
}

/** Confirma e bloqueia; chama onDone(true) quando der certo. */
export function confirmBlock(blockerId: string, blockedId: string, name: string, onDone: () => void) {
  Alert.alert(`Bloquear ${name}?`, BLOCK_EXPLANATION, [
    { text: 'Cancelar', style: 'cancel' },
    {
      text: 'Bloquear',
      style: 'destructive',
      onPress: async () => {
        try {
          await setBlocked(blockerId, blockedId, true);
          onDone();
        } catch (e) {
          Alert.alert('Erro', (e as Error).message);
        }
      },
    },
  ]);
}
