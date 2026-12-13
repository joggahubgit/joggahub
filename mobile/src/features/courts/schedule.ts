/**
 * Slot grid rules, ported from CourtDetails.generateFromPreCreatedSlots (web).
 * Pre-created slots are the single source of truth: a start time is offered
 * only if the club created a slot for it, and is unavailable for a duration
 * when any booked (is_available=false) slot overlaps that window.
 *
 * Times are wall-clock "HH:MM" read straight from the stored text — never
 * converted through the device timezone (see wallClock.ts).
 */
import { bookingPrice, openForWhole, wallMs, wallNowMs, type BookingDuration } from '@/lib/shared';

export interface RawSlot {
  id: string;
  start_time: string;
  end_time: string | null;
  is_available: boolean;
  price_override: number | null;
  extra_hour_price: number | null;
}

export interface SlotItem {
  id: string;
  time: string;
  /** Per duration. */
  endTime: Record<BookingDuration, string>;
  /** Court price per duration; null = the club closes before the end. */
  price: Record<BookingDuration, number | null>;
  available: Record<BookingDuration, boolean>;
  gameId: string | null;
}

export const toMins = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
export const toHHMM = (mins: number) =>
  `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

export function buildSlotGrid(opts: {
  slots: RawSlot[];
  schedulePrice: number | null;
  fallbackPrice: number;
  gameBySlotId: Record<string, string>;
  now?: Date;
}): SlotItem[] {
  const now = opts.now ? opts.now.getTime() : wallNowMs();
  // Same "future" test as the web, so both apps list identical slots.
  const future = opts.slots.filter(s => wallMs(s.start_time) > now);

  const booked = opts.slots
    .filter(s => !s.is_available)
    .map(s => {
      const start = toMins(s.start_time.substring(11, 16));
      return { start, end: s.end_time ? toMins(s.end_time.substring(11, 16)) : start + 30 };
    });

  return future
    .map(slot => {
      const time = slot.start_time.substring(11, 16);
      const start = toMins(time);
      const overlaps = (end: number) => booked.some(b => b.start < end && b.end > start);
      const sameTime = opts.slots.find(s => s.start_time.substring(11, 16) === time);
      const pricePerHour = slot.price_override ?? opts.schedulePrice ?? opts.fallbackPrice;
      const offer = (d: BookingDuration) =>
        openForWhole(opts.slots, slot.start_time, d) ? bookingPrice(pricePerHour, slot.extra_hour_price, d) : null;
      const price = { 60: offer(60), 90: offer(90), 120: offer(120) };
      return {
        id: slot.id,
        time,
        endTime: { 60: toHHMM(start + 60), 90: toHHMM(start + 90), 120: toHHMM(start + 120) },
        price,
        available: {
          60: price[60] != null && !overlaps(start + 60),
          90: price[90] != null && !overlaps(start + 90),
          120: price[120] != null && !overlaps(start + 120),
        },
        gameId: sameTime ? (opts.gameBySlotId[sameTime.id] ?? null) : null,
      };
    })
    .sort((a, b) => a.time.localeCompare(b.time));
}

/** Next 14 calendar days in the device's local calendar, as YYYY-MM-DD (like the web). */
export function nextDays(count = 14, from = new Date()) {
  // Same labels as the web's buildWeekDays.
  const DAYS = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];
  const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(from);
    d.setDate(d.getDate() + i);
    const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return { date, dayLabel: DAYS[d.getDay()], dayNum: String(d.getDate()).padStart(2, '0'), monthLabel: MONTHS[d.getMonth()] };
  });
}
