/** Local-timezone date helpers. Everything is keyed on `yyyy-mm-dd`. */

const pad = (n: number) => String(n).padStart(2, '0');

export function dayKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return dayKey(d);
}

/**
 * The seven days of the calendar week a day falls in, Monday first.
 *
 * Monday, because "this week" is what "have I done it this week" means — see
 * `categoryLog`'s `since` — and `getDay` counts from Sunday, so Sunday is six
 * days into the week rather than the start of the next one.
 */
export function weekOf(day: Date = new Date()): string[] {
  const monday = new Date(day);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return dayKey(d);
  });
}

export function clockNow(d: Date = new Date()): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * The day an offset refers to: 0 is today, -1 yesterday.
 *
 * Clamped at today because a spoken note is always a report, never a plan —
 * "tomorrow I'll sleep better" is not a night the journal can hold.
 */
export function dayAt(offset: number): string {
  return daysAgo(Math.max(0, -Math.trunc(offset || 0)));
}

/** Epoch for a clock time on a given day — what ideas and tasks are stamped with. */
export function epochAt(date: string, hhmm: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, h, min, 0, 0).getTime();
}

/** Whether a string is one real local calendar day in the journal's format. */
export function isDayKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const at = new Date(year, month - 1, day);
  return at.getFullYear() === year && at.getMonth() === month - 1 && at.getDate() === day;
}

/** Whether a string is a 24-hour clock time that the journal can store. */
export const isClockTime = (value: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** "2026-07-27" -> "27 JUL" */
export function shortDate(key: string): string {
  const [, m, d] = key.split('-').map(Number);
  const months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  return `${d} ${months[m - 1]}`;
}

/** "2026-08-12" -> "Wed 12" — a row stamp for the by-date table. */
export function rowDate(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return `${days[new Date(y, m - 1, d).getDay()]} ${d}`;
}

/** "SUN 27 JUL" — the dashboard's date stamp. */
export function todayLabel(d: Date = new Date()): string {
  const days = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  return `${days[d.getDay()]} ${shortDate(dayKey(d))}`;
}

/**
 * Epoch for `hhmm`, `days` from now — the clock time a nudge should land at.
 * Never returns a moment in the past: a same-day time already gone rolls over.
 */
export function inDaysAt(days: number, hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  const at = new Date();
  at.setDate(at.getDate() + days);
  at.setHours(h, m, 0, 0);
  if (at.getTime() <= Date.now()) at.setDate(at.getDate() + 1);
  return at.getTime();
}

/** 4 -> "4 days ago"; 0 -> "today". */
export function agoLabel(date: string): string {
  const days = Math.round((Date.parse(dayKey()) - Date.parse(date)) / 86400e3);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  return shortDate(date);
}

export function minutesOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/**
 * A stored HH:MM, said the way a clock face says it: "9:00 PM".
 *
 * Display only. Everything is stored and compared as 24-hour `HH:MM` — that is
 * what sorts, what the notification scheduler takes and what a day key is
 * built from — and this is the last step before a time reaches a screen.
 *
 * Used on the deadline surfaces, where the picker behind them is the platform
 * clock dial with an AM/PM switch on it: a 12-hour dial over 24-hour text is
 * the same moment written two ways in one glance. The rest of the app still
 * prints 24-hour, and its pickers are still 24-hour dials, so each surface is
 * at least consistent with itself — see `TimePicker`.
 */
export function clockLabel(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const half = h < 12 ? 'AM' : 'PM';
  // Midnight and noon are both 12 on a dial, not 0.
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${pad(m)} ${half}`;
}

export function fromMinutes(total: number): string {
  const wrapped = ((total % 1440) + 1440) % 1440;
  return `${pad(Math.floor(wrapped / 60))}:${pad(Math.round(wrapped % 60))}`;
}

/** 7.5 -> "7h 30m" */
export function hoursLabel(h: number): string {
  const mins = Math.round(h * 60);
  return `${Math.floor(mins / 60)}h ${pad(mins % 60)}m`;
}
