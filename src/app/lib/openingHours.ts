/**
 * Opening hours of the club, one entry per weekday (index 0 = Sunday, like
 * Date.getDay()); null = closed. Saved in venues.weekly_hours. The readable text
 * goes to venues.opening_hours, which is what players see on the site and app.
 */
export interface DayHours { open: string; close: string }
export type WeeklyHours = (DayHours | null)[];

export const DEFAULT_DAY_HOURS: DayHours = { open: '08:00', close: '22:00' };

const SHORT_NAMES = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
/** Weeks are shown starting on Monday. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const mins = (hhmm: string) => Number(hhmm.substring(0, 2)) * 60 + Number(hhmm.substring(3, 5));

/** "00:00" as closing time means midnight at the end of that day. */
export const isValidDay = (d: DayHours) => (d.close === '00:00' ? 1440 : mins(d.close)) > mins(d.open);

/** What is saved in the database, or null when the club never filled it in. */
export function parseWeeklyHours(value: unknown): WeeklyHours | null {
  if (!Array.isArray(value) || value.length !== 7) return null;
  return value.map(d => {
    const day = d as Partial<DayHours> | null;
    return typeof day?.open === 'string' && typeof day?.close === 'string' ? { open: day.open, close: day.close } : null;
  });
}

/** One line per group of neighbouring days with the same hours: "Seg a Sex: 08:00 às 22:00". */
export function weeklyHoursText(week: WeeklyHours): string {
  const label = (d: DayHours | null) => (d ? `${d.open} às ${d.close}` : 'Fechado');
  const groups: { days: number[]; text: string }[] = [];
  for (const day of WEEK_ORDER) {
    const text = label(week[day]);
    const last = groups[groups.length - 1];
    if (last?.text === text) last.days.push(day);
    else groups.push({ days: [day], text });
  }
  return groups.map(({ days, text }) => {
    const first = SHORT_NAMES[days[0]];
    const end = SHORT_NAMES[days[days.length - 1]];
    return `${days.length === 1 ? first : `${first} ${days.length === 2 ? 'e' : 'a'} ${end}`}: ${text}`;
  }).join('\n');
}
