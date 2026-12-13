/**
 * Regras da remoção de horários em lote (RemoveSlots), sem acesso ao banco.
 *
 * Uma reserva de 1h30 ocupa três horários de 30 min, mas só o primeiro tem a
 * reserva ligada a ele. Aqui os três andam juntos: ou saem todos (reserva
 * cancelada) ou ficam todos.
 */

export interface PlanSlot { id: string; court_id: string; start_time: string }
export interface PlanBooking { id: string; slot_id: string; payment_status: string | null; status: string }
export interface PlanGame {
  id: string; slot_id: string | null; booking_id: string | null; court_id: string;
  status: string; scheduled_at: string | null; scheduled_end_at: string | null;
}

export type SessionKind = 'pending' | 'paid' | 'game';

/** Reserva ou partida que pode ser cancelada para liberar os horários dela. */
export interface PlanSession {
  kind: SessionKind;
  bookingId: string | null;
  gameId: string | null;
  slotIds: string[];
}

export interface RemovalPlan {
  free: string[];
  sessions: PlanSession[];
  /** Nunca saem: histórico, partida em andamento ou que começa fora do filtro. */
  kept: string[];
}

const ACTIVE = ['scheduled', 'confirmed_booking', 'pending_results'];
const DEAD = ['cancelled', 'expired'];
const key = (iso: string) => iso.substring(0, 16);

/** Período máximo de uma remoção, contando o primeiro e o último dia. */
export const MAX_REMOVAL_DAYS = 21;

/** Soma dias a uma data "YYYY-MM-DD", sem depender do fuso do aparelho ('' se a data não existe). */
export function addDaysIso(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().substring(0, 10);
}

/** Motivo de o período não ser aceito, ou null. O campo de data deixa digitar fora do limite. */
export function periodError(start: string, end: string, today: string): string | null {
  if (!start || !end) return 'Escolha a data inicial e a data final.';
  if (start < today) return 'A data inicial não pode ser antes de hoje.';
  if (end < start) return 'A data final precisa ser igual ou depois da inicial.';
  if (end > addDaysIso(start, MAX_REMOVAL_DAYS - 1)) return `O período pode ter no máximo ${MAX_REMOVAL_DAYS} dias.`;
  return null;
}

/** O horário do dia (não só o do primeiro/último dia) tem que estar na faixa. */
export function inTimeWindow(startTime: string, from: string, to: string): boolean {
  const t = startTime.substring(11, 16);
  return t >= from && t < to;
}

/** Ainda não começou? Só esses podem ser removidos. `now`: "YYYY-MM-DDTHH:MM" de Brasília. */
export const isFutureSlot = (startTime: string, now: string) => key(startTime) > now;

/** `now` no mesmo formato dos horários gravados: "YYYY-MM-DDTHH:MM" de Brasília. */
export function planRemoval(slots: PlanSlot[], bookings: PlanBooking[], games: PlanGame[], now: string): RemovalPlan {
  const plan: RemovalPlan = { free: [], sessions: [], kept: [] };
  const inFilter = new Set(slots.map(s => s.id));
  const liveGames = games.filter(g => !DEAD.includes(g.status));
  const liveBookingBySlot = new Map(bookings.filter(b => b.status !== 'cancelled').map(b => [b.slot_id, b]));
  const bookingById = new Map(bookings.map(b => [b.id, b]));
  const anyBooking = new Set(bookings.map(b => b.slot_id));
  const sessions = new Map<string, PlanSession>();

  for (const slot of slots) {
    const start = key(slot.start_time);
    const game = liveGames.find(g => g.slot_id === slot.id)
      ?? liveGames.find(g => g.court_id === slot.court_id && g.scheduled_at && g.scheduled_end_at
        && start >= key(g.scheduled_at) && start < key(g.scheduled_end_at));
    const booking = liveBookingBySlot.get(slot.id)
      ?? (game?.booking_id ? bookingById.get(game.booking_id) : undefined);

    if (!game && !booking) {
      // Passado com reserva (mesmo cancelada) é histórico do clube e do jogador
      (start < now && anyBooking.has(slot.id) ? plan.kept : plan.free).push(slot.id);
      continue;
    }

    const headId = game?.slot_id ?? booking?.slot_id;
    const started = start < now || (!!game?.scheduled_at && key(game.scheduled_at) < now);
    const cancellable = !started && (!game || ACTIVE.includes(game.status)) && !!headId && inFilter.has(headId);
    // Reserva que não veio na consulta: não dá para saber se está paga, então fica
    const unknownBooking = !!game?.booking_id && !booking;
    if (!cancellable || unknownBooking) { plan.kept.push(slot.id); continue; }

    const id = booking ? `b:${booking.id}` : `g:${game!.id}`;
    const session = sessions.get(id) ?? {
      kind: booking ? (booking.payment_status === 'paid' ? 'paid' : 'pending') : 'game',
      bookingId: booking?.id ?? null, gameId: game?.id ?? null, slotIds: [],
    } as PlanSession;
    session.slotIds.push(slot.id);
    sessions.set(id, session);
  }
  plan.sessions = [...sessions.values()];
  return plan;
}
