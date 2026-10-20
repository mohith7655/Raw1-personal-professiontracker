import type { Ask, AskAnchor, BreakSlot, State, Trigger } from '../types';
import { clockRaised, FALLBACK_TIME } from './askClock';
import { fromMinutes, minutesOfDay } from './date';
import { dayParts } from './slots';
import { uuid } from './uuid';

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
  // The parts of the day the reader has named and timed themselves. They are
  // the frame everything else on the day is described against — "after lunch",
  // "in the evening" — so a question that belongs to one should be able to say
  // so and move with it when its hour is changed.
  for (const part of dayParts(state)) {
    out.set(keyOf('part', part.id), minutesOfDay(part.time));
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

    if (ask.routineId) {
      const targetSlots = blocksRaising(state, ask);
      if (targetSlots.length > 0) {
        const times = targetSlots
          .map((slot) => blockLagMinutes(slot, ask.blockAfter ?? 0))
          .sort((a, b) => a - b);
        const at = times[0] ?? fallback;
        resolved.set(ask.id, at);
        return at;
      }
    }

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
  if (anchor.kind === 'part') return dayParts(state).some((p) => p.id === anchor.ref);
  return anchor.ref === 'morning' || anchor.ref === 'evening';
}

/**
 * The clock time an anchor points at, or nothing where it points at nothing.
 *
 * One place, because the resolution used to be written out again wherever it
 * was needed — as a chain of ternaries over the kinds, which quietly answers
 * "a block I cannot find" for any kind the chain was written before.
 */
export function anchorTime(state: State, anchor: AskAnchor): string | undefined {
  if (anchor.kind === 'ask') return askTimes(state)[anchor.ref];
  const at = fixedTimes(state).get(keyOf(anchor.kind, anchor.ref));
  return at === undefined ? undefined : fromMinutes(at);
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
    ...dayParts(state).map((part) => ({
      kind: 'part' as const,
      ref: part.id,
      label: part.label,
      time: part.time,
    })),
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

/**
 * The minute a question on a block lands on, counted from the right edge of it.
 *
 * A block is often a stretch rather than an instant — a working day of
 * 07:30–16:30 — and the two sides of it are two different moments. "Ten
 * minutes after work" is ten past four; "ten minutes before work" is twenty
 * past seven. Counting both off the start put every "after" question *inside*
 * the block it was written to follow, and on a nine-hour block that landed it
 * eight and a half hours early, at an hour the reader had not chosen and could
 * not see how the form had arrived at.
 *
 * So an "after" counts from the end, and a "before" from the start, which is
 * what each of those words means about a period. A block with no end is a
 * moment and has one edge, so both count from it and nothing moves for the
 * blocks that are points in the day.
 *
 * Zero stays on the start whichever side is showing, because zero has no sign
 * and so cannot say which edge it means — it is stored as "no lag at all", and
 * what that has always meant is "when the block comes round", which is the
 * moment the block's own nudge already arrives at. See `Ask.blockAfter`.
 *
 * Held inside the day rather than wrapped around it, for the reason
 * `withinDay` gives: half an hour after a block that ends at ten to midnight
 * is tomorrow, and a schedule for today cannot say tomorrow.
 */
export function blockLagMinutes(slot: BreakSlot, lag: number): number {
  const start = minutesOfDay(slot.startTime ?? slot.time);
  const end = slot.hasEndTime && slot.endTime ? minutesOfDay(slot.endTime) : undefined;
  return withinDay((lag > 0 && end !== undefined ? end : start) + lag);
}

/**
 * The blocks that raise a question.
 *
 * Membership is written on the blocks (`slot.askIds`), and a question hung on
 * a routine that none of its blocks lists is on every one of them: that is how
 * the Questions row reads it ("5 min after each #work", the picker on All) and
 * how `askTimes` projects its hour. Every reader goes through here — or through
 * `asksOnBlock`, the same rule from the block's side — so what is asked agrees
 * with what was promised.
 *
 * It used to be only the promise. The check-in, the rail and the notifications
 * read `slot.askIds` alone, so a question put on a routine before its blocks
 * were made, or whose blocks were made again, said "5 min after each #work" on
 * its row and was never asked at all.
 */
export function blocksRaising(state: Pick<State, 'breaks'>, ask: Ask): BreakSlot[] {
  const listing = state.breaks.slots.filter((slot) => (slot.askIds ?? []).includes(ask.id));
  if (listing.length > 0 || !ask.routineId) return listing;
  return state.breaks.slots.filter((slot) => slot.routineId === ask.routineId);
}

/**
 * The questions one block raises: the ones it lists, and the ones hung on its
 * routine that no block lists — `blocksRaising`, read from the block's side.
 *
 * A question with a clock of its own is left out of the second group. Its
 * routine still sets that clock (see `askTimes`), and it is asked there; the
 * block raising it too would ask it twice.
 */
export function asksOnBlock(state: State, slot: BreakSlot): string[] {
  const listed = slot.askIds ?? [];
  if (!slot.routineId) return listed;
  const listedAnywhere = new Set(state.breaks.slots.flatMap((s) => s.askIds ?? []));
  const implied = state.asks
    .filter(
      (ask) =>
        ask.routineId === slot.routineId &&
        !clockRaised(ask) &&
        !listedAnywhere.has(ask.id),
    )
    .map((ask) => ask.id);
  return [...listed, ...implied];
}

/**
 * The clock times a question would be asked at, as it is currently being written.
 *
 * The form asks its question in pieces — an anchor and a lag, or a routine and
 * which of its blocks and how long after each — and every piece is legible on
 * its own while the answer they add up to is not. "15 min, after, every block"
 * is three correct settings and no idea when the phone will actually buzz, and
 * the arithmetic is exactly the kind nobody does in their head at the moment
 * of writing.
 *
 * Empty means there is no clock time to give, which is a real answer and not a
 * failure: a question raised at a place fires when you cross the fence, and a
 * routine with no blocks fires never. The caller says which of those it is —
 * this only knows the hours.
 *
 * Kept beside `askTimes` and built out of the same parts, so what the form
 * promises and what the scheduler does are the same arithmetic.
 */
export function draftTimes(
  state: State,
  draft: {
    raisedBy: 'time' | 'routine' | 'place';
    /** The thing a timed question hangs off, or null when it carries its own hour. */
    anchor?: AskAnchor | null;
    /** That hour, used when there is no anchor. */
    time?: string;
    routineId?: string;
    /** Which blocks of it, empty meaning all of them — see `BlockPicker`. */
    blockIds?: string[];
    /**
     * Minutes past each block. Negative is before it, and the two count from
     * the two edges of a block that is a stretch — see `blockLagMinutes`.
     */
    blockAfter?: number;
  },
): string[] {
  const shift = (at: string, by: number) => fromMinutes(withinDay(minutesOfDay(at) + by));

  if (draft.raisedBy === 'place') return [];

  if (draft.raisedBy === 'routine') {
    if (!draft.routineId) return [];
    const chosen = new Set(draft.blockIds ?? []);
    return state.breaks.slots
      .filter((slot) => slot.routineId === draft.routineId)
      .filter((slot) => chosen.size === 0 || chosen.has(slot.id))
      .map((slot) => blockLagMinutes(slot, draft.blockAfter ?? 0))
      // Sorted on the hour it lands on rather than on the block it came from:
      // once an "after" counts from the end, a long block and a short one
      // later in the day can swap places, and the line reads left to right.
      .sort((a, b) => a - b)
      .map((at) => fromMinutes(at));
  }

  const at = draft.anchor ? anchorTime(state, draft.anchor) : draft.time;
  if (!at) return [];
  return [shift(at, draft.anchor?.offset ?? 0)];
}

/**
 * The questions a place raises, however they came to be attached to it.
 *
 * Two ways, and a question can arrive by both: it may be assigned to the place
 * outright — `Ask.placeId` — or hung on a fence that watches it, which is a
 * trigger whose `when` names the place and whose `askIds` names the question.
 * The two are different decisions made in different places, and neither is a
 * subset of the other, so a count that read only one of them would be wrong
 * about most of the places anybody actually sets up.
 *
 * Returned as ids and deduplicated, because a question assigned to the gym and
 * also carried by an arriving-at-the-gym trigger is one question, and counting
 * it twice would say the place asks more than it does.
 */
export function asksAtPlace(state: State, placeId: string): string[] {
  const found = new Set<string>();

  for (const ask of state.asks) {
    if (ask.placeId === placeId) found.add(ask.id);
  }

  for (const trigger of state.triggers) {
    if (trigger.when.kind !== 'place' || trigger.when.placeId !== placeId) continue;
    // Only questions that still exist: a trigger keeps the id of a question
    // deleted out from under it, and a count is a promise that there is
    // something there to open.
    for (const askId of trigger.askIds) {
      if (state.asks.some((ask) => ask.id === askId)) found.add(askId);
    }
  }

  return [...found];
}

/**
 * Gives a question filed at a place the fence its filing always implied.
 *
 * `Ask.placeId` files a question against a place; a trigger whose `when` names
 * that place is what actually watches the geofence — see `asksAtPlace` above,
 * and `fenceOf` on the Questions screen. An earlier build wrote only the first
 * of the two: answering "At a place" stamped the question with the place and
 * built nothing, so the question was filed at the gym, drawn at the gym, and
 * never once raised there. The new-question form builds both now. This is the
 * journals written before it did — and there is no other way back, because the
 * row cannot offer to repair what it has no way of knowing was ever meant.
 *
 * Deliberately narrow, for the same reason `silenceStrayClocks` is. A question
 * is only repaired where nothing whatsoever raises it: no fence, no trigger of
 * any kind, no routine, no block, and no hour anybody picked. That is a
 * question the app is currently asking *never*, so a fence can only be an
 * improvement on it. A question filed at a place and also given a real hour is
 * the second shape `asksAtPlace` describes — filed there, asked by the clock —
 * and is left exactly as it is.
 *
 * On arriving, with no wait, because that is what the form defaults to and
 * what the old screen implied by offering no other crossing. The label matches
 * `defaultLabel` for the same shape; it is written out rather than imported so
 * this module stays free of the components.
 */
export function fenceStrayPlaces(state: State): Trigger[] {
  const onTrigger = new Set(state.triggers.flatMap((trigger) => trigger.askIds));
  const onBlock = new Set(state.breaks.slots.flatMap((slot) => slot.askIds ?? []));

  const stray = state.asks.filter((ask) => {
    if (!ask.placeId || !state.places.some((place) => place.id === ask.placeId)) return false;
    if (ask.routineId || onTrigger.has(ask.id) || onBlock.has(ask.id)) return false;
    // An hour somebody chose is an answer to "when", and this must not overrule
    // it. `noClock` is the flag for "the stored hour is only a fallback"; the
    // fallback itself is the shape journals written before that flag carry.
    if (ask.anchor) return false;
    return ask.noClock === true || ask.time === FALLBACK_TIME;
  });

  if (stray.length === 0) return state.triggers;

  /**
   * One fence per place, carrying every stray question there.
   *
   * Three questions filed at the gym are three questions raised by one
   * arrival, not three identical fences the phone would have to watch — which
   * is the same thing `setFence` reaches for when it finds a trigger already
   * watching the crossing being asked for.
   */
  const built = new Map<string, Trigger>();
  for (const ask of stray) {
    const placeId = ask.placeId!;
    const existing = built.get(placeId);
    if (existing) {
      existing.askIds.push(ask.id);
      continue;
    }
    built.set(placeId, {
      id: uuid(),
      label: `Arriving at ${state.places.find((place) => place.id === placeId)?.name}`,
      when: { kind: 'place', placeId, on: 'arrive', after: 0 },
      askIds: [ask.id],
      enabled: true,
    });
  }

  return [...state.triggers, ...built.values()];
}
