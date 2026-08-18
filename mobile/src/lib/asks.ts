import type { Ask, AskAnchor, State } from '../types';
import { fromMinutes, minutesOfDay } from './date';

/**
 * Working out when the user's own questions actually fire.
 *
 * A question either carries a clock time or hangs off something else that has
 * one — a named reminder, a break, or another question. This is the one place
 * that turns the second kind into the first, so the notification scheduler, the
 * check-in queue and the dashboard's timeline cannot disagree about when a
 * question is due.
 *
 * Kept free of the store on purpose: it takes a `State` and returns times, and
 * so can be reasoned about — and tested — without a device attached.
 */

const DAY = 1440;

/**
 * Held inside the day rather than wrapped around it.
 *
 * An hour before an 00:30 reminder is 23:30 the night before, and wrapping
 * would file it at the far end of the same day — a question sitting after the
 * thing it is supposed to come before. Pinning it to midnight keeps the order
 * the user described, which is the part they will notice.
 */
const withinDay = (minutes: number) => Math.max(0, Math.min(DAY - 1, minutes));

/** The key an anchor points at, in the flat map below. */
const keyOf = (kind: AskAnchor['kind'], ref: string) => `${kind}:${ref}`;

/** Everything with a clock time of its own — the ends of every chain. */
function fixedTimes(state: State): Map<string, number> {
  const out = new Map<string, number>();
  out.set(keyOf('reminder', 'morning'), minutesOfDay(state.reminders.morning));
  out.set(keyOf('reminder', 'evening'), minutesOfDay(state.reminders.evening));
  for (const slot of state.breaks.slots) {
    out.set(keyOf('break', slot.id), minutesOfDay(slot.time));
  }
  return out;
}

/**
 * Every question's firing time, by id.
 *
 * Chains resolve as deep as they go: a question twenty minutes after one that
 * is itself an hour after lunch lands eighty minutes after lunch. A chain that
 * closes on itself does not hang — each question in the loop falls back to its
 * own stored time, which is the same thing that happens when an anchor has been
 * deleted. Nothing here throws, because a malformed schedule must still produce
 * a schedule.
 */
export function askTimes(state: State): Record<string, string> {
  const fixed = fixedTimes(state);
  const byId = new Map(state.asks.map((ask) => [ask.id, ask]));
  const resolved = new Map<string, number>();
  const inFlight = new Set<string>();

  /** The question's minute, or null when the chain came back round to it. */
  const resolve = (ask: Ask): number | null => {
    const already = resolved.get(ask.id);
    if (already !== undefined) return already;
    // Back at a question already part-way through resolving: this is the loop,
    // and reporting it rather than a number is what stops the offset below
    // being applied to a time that was never really established.
    if (inFlight.has(ask.id)) return null;

    const fallback = withinDay(minutesOfDay(ask.time));
    const anchor = ask.anchor;
    if (!anchor) {
      resolved.set(ask.id, fallback);
      return fallback;
    }

    inFlight.add(ask.id);
    let base: number | null | undefined;
    if (anchor.kind === 'ask') {
      const target = byId.get(anchor.ref);
      base = target ? resolve(target) : undefined;
    } else {
      base = fixed.get(keyOf(anchor.kind, anchor.ref));
    }
    inFlight.delete(ask.id);

    // A loop (null) and a deleted anchor (undefined) come to the same thing:
    // nothing to hang off, so the question's own clock time stands. Exactly one
    // link in a loop breaks this way; everything else in it still resolves
    // against that one normally.
    const at = base == null ? fallback : withinDay(base + anchor.offset);
    resolved.set(ask.id, at);
    return at;
  };

  const out: Record<string, string> = {};
  for (const ask of state.asks) {
    out[ask.id] = fromMinutes(resolve(ask) ?? withinDay(minutesOfDay(ask.time)));
  }
  return out;
}

/** One question's firing time. */
export function askTime(state: State, ask: Ask): string {
  return askTimes(state)[ask.id] ?? ask.time;
}

/** Whether an anchor still points at something that exists. */
export function anchorExists(state: State, anchor: AskAnchor): boolean {
  if (anchor.kind === 'ask') return state.asks.some((a) => a.id === anchor.ref);
  if (anchor.kind === 'break') return state.breaks.slots.some((s) => s.id === anchor.ref);
  return anchor.ref === 'morning' || anchor.ref === 'evening';
}

export type AnchorOption = {
  kind: AskAnchor['kind'];
  ref: string;
  label: string;
  /** The anchor's own firing time, so the picker can show what it means. */
  time: string;
};

/**
 * Everything a question may be hung off, in the order the day runs them.
 *
 * `exclude` drops the question being edited, so nothing can be set to happen
 * relative to itself. Longer loops are still possible to build, and are dealt
 * with where they matter — see `askTimes`.
 */
export function anchorOptions(state: State, exclude?: string): AnchorOption[] {
  const times = askTimes(state);

  const options: AnchorOption[] = [
    {
      kind: 'reminder',
      ref: 'morning',
      label: state.reminders.morningLabel,
      time: state.reminders.morning,
    },
    {
      kind: 'reminder',
      ref: 'evening',
      label: state.reminders.eveningLabel,
      time: state.reminders.evening,
    },
    ...state.breaks.slots.map((slot) => ({
      kind: 'break' as const,
      ref: slot.id,
      label: slot.label,
      time: slot.time,
    })),
    ...state.asks
      .filter((ask) => ask.id !== exclude)
      .map((ask) => ({
        kind: 'ask' as const,
        ref: ask.id,
        label: ask.question,
        time: times[ask.id] ?? ask.time,
      })),
  ];

  return options.sort((a, b) => minutesOfDay(a.time) - minutesOfDay(b.time));
}

/**
 * How far from the anchor, said in full: "30 min after", "1 hr 15 min before".
 *
 * Spelled out rather than abbreviated because this is the answer to "how long
 * after?", and that is the one thing the row has to make obvious. It used to
 * render "30m after it", which shrank the units to a letter and — at an offset
 * of zero — came out as the meaningless "at it".
 */
export function offsetLabel(offset: number): string {
  if (offset === 0) return 'At the same time';
  const mins = Math.abs(offset);
  const hours = Math.floor(mins / 60);
  const rest = mins % 60;
  const span =
    hours === 0
      ? `${rest} min`
      : rest === 0
        ? `${hours} hr`
        : `${hours} hr ${rest} min`;
  return `${span} ${offset < 0 ? 'before' : 'after'}`;
}

/**
 * The whole relation as a phrase — "30 min after Lunch".
 *
 * Zero needs its own wording rather than the label plus a name: "At the same
 * time Lunch" is not a sentence, and this is read aloud by the list rows and
 * the toast alike.
 */
export function relationLabel(offset: number, name: string): string {
  return offset === 0
    ? `At the same time as ${name}`
    : `${offsetLabel(offset)} ${name}`;
}

/** The offsets on the stepper. Negative is before the anchor. */
export const OFFSETS = [
  -120, -90, -60, -45, -30, -20, -15, -10, -5, 0, 5, 10, 15, 20, 30, 45, 60, 90, 120,
];
