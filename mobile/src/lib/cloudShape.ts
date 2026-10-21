import type { State } from '../types';

/**
 * Which part of the journal goes up where — so that nothing stays on the
 * phone by accident.
 *
 * Twelve tables hold the records the dashboard and its SQL view read, each
 * with a column per field it queries. Everything else used to stay on the
 * phone: categories and tags, templates, routines, places, triggers, rules,
 * the dial, and most of what a question is (its formats, filing, days) — so a
 * new phone got its entries back and lost the shape of the journal they sat
 * in. The owner's call, 30 Sep: all of it saves.
 *
 * Two catch-alls do that without a column per field. A row's `extra` holds
 * every field of its record that has no column (`extraOf`), and one
 * `journal_state` row per account holds every part of the journal that has
 * no table (`journalOf`). Both are "everything not listed", so a field or a
 * part added later is saved without anyone remembering to add it here.
 */

/** The parts with tables (or settings columns) of their own — see `pushState`. */
export const TABLED = [
  'nights',
  'metrics',
  'emotions',
  'meals',
  'people',
  'ideas',
  'tasks',
  'meetings',
  'projects',
  'asks',
  'breaks',
  'goals',
  'reminders',
  'hydration',
  'sleepSync',
  'autoCheckIn',
] as const satisfies readonly (keyof State)[];

/**
 * This phone's own memory, never mirrored.
 *
 * `answered` and `skipped` are what this phone has already raised today:
 * synced, one phone's skip would silence the question on another.
 * `discoverPlaces` switches on background location, which costs battery and
 * shows a standing notice. `notificationsEnabled` pauses this phone's alarms.
 * These are choices for this device rather than settings to impose on another.
 * `trackLocation` is also opt-in here; its timestamped `locationHistory` stays
 * on-device. Location goals are part of the journal and do sync.
 */
export const DEVICE_ONLY = ['answered', 'skipped', 'discoverPlaces', 'notificationsEnabled', 'trackLocation', 'locationHistory'] as const satisfies readonly (keyof State)[];

/** Every part of the journal without a table, for the one `journal_state` row. */
export function journalOf(state: State): Record<string, unknown> {
  const skip = new Set<string>([...TABLED, ...DEVICE_ONLY]);
  return Object.fromEntries(
    Object.entries(state).filter(([key, value]) => !skip.has(key) && value !== undefined),
  );
}

/**
 * A record's fields that have no column, carried whole in its row's `extra`.
 *
 * `columns` are the fields its own columns already hold, plus any that mean
 * nothing on another phone (a notification id).
 */
export function extraOf<T extends object>(record: T, columns: readonly (keyof T)[]): Record<string, unknown> {
  const skip = new Set<PropertyKey>(columns);
  return Object.fromEntries(
    Object.entries(record).filter(([key, value]) => !skip.has(key) && value !== undefined),
  );
}

/** A row's `extra`, read back — nothing, from a row written before it existed. */
export function extraFrom(row: { extra?: unknown }): Record<string, unknown> {
  const extra = row.extra;
  return extra && typeof extra === 'object' && !Array.isArray(extra) ? (extra as Record<string, unknown>) : {};
}
