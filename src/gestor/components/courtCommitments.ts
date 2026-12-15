import type { SupabaseClient } from '@supabase/supabase-js';
import { wallNowIso } from '@/app/lib/wallClock';

/**
 * O que ainda vai acontecer numa quadra: partidas (abertas, privadas,
 * competitivas), reservas, cursos e day use. Usado para não deixar o gestor
 * remover ou desativar uma quadra com jogadores marcados nela — eles ficariam
 * com uma partida/aula numa quadra que sumiu, sem aviso nem reembolso.
 *
 * Só lê. "Ainda vai acontecer" = não terminou (inclui o que está em andamento),
 * no relógio de Brasília, igual ao resto do painel.
 */
export interface CourtCommitments { games: number; bookings: number; classes: number }

const LIVE_GAMES = ['scheduled', 'confirmed_booking'];

export const commitmentTotal = (c: CourtCommitments) => c.games + c.bookings + c.classes;

/** Texto curto: "2 partidas, 1 reserva e 1 aula/day use". */
export function describeCommitments(c: CourtCommitments): string {
  const parts: string[] = [];
  if (c.games) parts.push(`${c.games} partida${c.games > 1 ? 's' : ''}`);
  if (c.bookings) parts.push(`${c.bookings} reserva${c.bookings > 1 ? 's' : ''}`);
  if (c.classes) parts.push(`${c.classes} aula${c.classes > 1 ? 's' : ''}/day use`);
  if (parts.length <= 1) return parts.join('');
  return `${parts.slice(0, -1).join(', ')} e ${parts[parts.length - 1]}`;
}

/** Compromissos futuros por quadra. Falha de leitura vira erro (quem chama não deve salvar). */
export async function fetchCourtCommitments(
  client: SupabaseClient, courtIds: string[],
): Promise<Record<string, CourtCommitments>> {
  const out: Record<string, CourtCommitments> = {};
  courtIds.forEach(id => { out[id] = { games: 0, bookings: 0, classes: 0 }; });
  if (!courtIds.length) return out;
  const now = wallNowIso();

  // Partidas que ainda não terminaram
  const { data: games, error: gErr } = await client
    .from('games').select('id, court_id, booking_id')
    .in('court_id', courtIds).in('status', LIVE_GAMES).gt('scheduled_end_at', now);
  if (gErr) throw gErr;
  const bookingsWithGame = new Set<string>();
  (games ?? []).forEach((g: any) => {
    out[g.court_id].games++;
    if (g.booking_id) bookingsWithGame.add(g.booking_id);
  });

  // Reservas ativas cujo horário ainda não terminou (sem contar de novo as que já têm partida)
  // (mesma ligação reserva→horário que a lista de Reservas do painel usa)
  const { data: bookings, error: bErr } = await client
    .from('bookings').select('id, slots!inner(court_id, end_time)')
    .in('slots.court_id', courtIds).gt('slots.end_time', now).neq('status', 'cancelled');
  if (bErr) throw bErr;
  (bookings ?? []).forEach((b: any) => {
    const courtId = b.slots?.court_id;
    if (courtId && out[courtId] && !bookingsWithGame.has(b.id)) out[courtId].bookings++;
  });

  // Cursos e day use ativos com alguma aula que ainda não terminou
  const { data: classes, error: cErr } = await client
    .from('classes').select('id, court_id')
    .in('court_id', courtIds).eq('status', 'active');
  if (cErr) throw cErr;
  if (classes?.length) {
    const { data: sessions, error } = await client
      .from('class_sessions').select('class_id')
      .in('class_id', classes.map((c: any) => c.id)).gt('ends_at', now);
    if (error) throw error;
    const withFuture = new Set((sessions ?? []).map((s: any) => s.class_id));
    classes.forEach((c: any) => { if (withFuture.has(c.id)) out[c.court_id].classes++; });
  }

  return out;
}
