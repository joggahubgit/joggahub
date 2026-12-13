/**
 * Price and opening rules of a court booking. No imports: the site, the app and
 * the server run the same rules. supabase/functions/_shared/courtPricing.ts is
 * an exact copy of this file (a test compares them).
 *
 * Times are wall-clock text ("2026-12-14T18:00:00"), never converted through a
 * timezone.
 */

/**
 * Court price for a game of `minutes`, from the slot it starts in: the first
 * hour plus the additional-hour price for the rest (half of it for 30 min).
 * Without an additional-hour price, every hour costs the same.
 */
export function bookingPrice(firstHour: number, extraHour: number | null | undefined, minutes: number): number {
  const price = minutes <= 60 ? firstHour * (minutes / 60) : firstHour + (extraHour ?? firstHour) * ((minutes - 60) / 60);
  return Math.round(price * 100) / 100;
}

const toMins = (hhmm: string) => Number(hhmm.substring(0, 2)) * 60 + Number(hhmm.substring(3, 5));

/**
 * Whether the court is open for the whole game: the slots the club created
 * cover it without gaps, so nothing runs past closing time.
 */
export function openForWhole(slots: { start_time: string; end_time: string | null }[], startTime: string, minutes: number): boolean {
  const day = startTime.substring(0, 10);
  let at = toMins(startTime.substring(11, 16));
  const end = at + minutes;
  const spans = slots
    .filter(s => s.start_time.substring(0, 10) === day)
    .map(s => {
      const from = toMins(s.start_time.substring(11, 16));
      if (!s.end_time) return { from, to: from + 30 };
      // A slot ending at 00:00 belongs to the next day.
      return { from, to: s.end_time.substring(0, 10) > day ? 1440 : toMins(s.end_time.substring(11, 16)) };
    })
    .sort((a, b) => a.from - b.from);
  for (const s of spans) {
    if (s.from > at) break;
    at = Math.max(at, s.to);
  }
  return at >= end;
}
