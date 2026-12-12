/**
 * Regras da criação de horários em lote (CreateSchedule), sem acesso ao banco.
 *
 * Criar só mexe no que está sendo criado: um horário livre antigo só é trocado
 * quando ocupa o mesmo lugar de um novo. Os demais ficam; quem tira é o gestor,
 * em "Remover".
 */

interface Span { start_time: string; end_time: string }
export interface ExistingSlot extends Span { id: string; is_available: boolean }

const key = (iso: string) => iso.substring(0, 19).replace(' ', 'T');
const overlaps = (a: Span, b: Span) => key(a.start_time) < key(b.end_time) && key(b.start_time) < key(a.end_time);

/** `busyIds`: horários com reserva, partida ou aula. Eles e os bloqueados nunca são trocados. */
export function planCreation<T extends Span>(wanted: T[], existing: ExistingSlot[], busyIds: Set<string>) {
  // Só compara horários do mesmo dia (ou que viram a noite para ele)
  const byDay = new Map<string, ExistingSlot[]>();
  for (const s of existing) {
    for (const day of new Set([key(s.start_time).substring(0, 10), key(s.end_time).substring(0, 10)])) {
      byDay.set(day, [...(byDay.get(day) ?? []), s]);
    }
  }
  const replace = new Set<string>();
  const insert: T[] = [];
  for (const w of wanted) {
    const hits = (byDay.get(key(w.start_time).substring(0, 10)) ?? []).filter(s => overlaps(w, s));
    if (hits.some(s => !s.is_available || busyIds.has(s.id))) continue; // ocupado: fica como está
    hits.forEach(s => replace.add(s.id));
    insert.push(w);
  }
  return { replace: [...replace], insert };
}
