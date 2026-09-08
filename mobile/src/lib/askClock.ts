import type { Ask, State } from '../types';

/**
 * Whether a question is raised by the clock.
 *
 * `Ask.noClock` is the reader's answer to "did you pick an hour for this?",
 * and it is the difference between a question arriving once and a question
 * arriving twice. A question a routine's blocks raise, or a fence, or a
 * trigger, still stores an hour — `FALLBACK_TIME`, kept only so it has
 * something to drop back to if the thing that raises it is deleted — and
 * firing at that hour as well is a daily notification at a time nobody set.
 *
 * The flag was correct and only written in one place: the new-question form.
 * Every other route into the same state left it behind, and the two halves of
 * that failed in opposite directions —
 *
 * - a question written on the clock and *later* moved onto a routine kept its
 *   old daily reminder, so it went on arriving at eight in the evening long
 *   after the reader had told the app a block would raise it;
 * - a routine-raised question later given a real time kept `noClock`, so the
 *   scheduler and the check-in queue both went on skipping it and the hour
 *   just chosen did nothing at all, silently.
 *
 * So the answer is derived through here and maintained through `raisingPatch`,
 * rather than being remembered from the moment a question was first written.
 */
export function clockRaised(ask: Ask): boolean {
  // An anchor resolves to a time — "thirty minutes after lunch" is a clock
  // time, just not one typed into a field — so an anchored question always has
  // an hour of its own however it is otherwise raised. Reading `noClock` here
  // instead would leave it with no time at all.
  if (ask.anchor) return true;
  return !ask.noClock;
}

/** How a question came to be raised, as far as the clock is concerned. */
export type Raising = {
  /** The routine it now belongs to, or undefined for none. */
  routineId?: string;
  /** Whether a place fence now raises it. */
  placeRaised?: boolean;
  /**
   * Keep the stored hour as a real answer rather than a fallback.
   *
   * For the reader who wants both: a question inside a routine that is still
   * asked at an hour of its own. Nothing sets this on the reader's behalf —
   * it is only true where they have actually picked a time.
   */
  keepClock?: boolean;
};

/**
 * The patch that keeps `noClock` true to how a question is raised.
 *
 * Anything that raises a question other than the clock silences the clock,
 * unless the reader has picked an hour — an anchor, or `keepClock`. Nothing
 * raising it puts it back on its own hour, because a question that fires at a
 * fallback is worth more than one that never fires at all.
 */
export function raisingPatch(ask: Ask, raising: Raising): Partial<Ask> {
  const raised = !!raising.routineId || !!raising.placeRaised;
  const silenced = raised && !ask.anchor && !raising.keepClock;
  return {
    ...(raising.placeRaised ? {} : { routineId: raising.routineId }),
    noClock: silenced ? true : undefined,
  };
}

/**
 * The hour a question falls back to when nothing else has given it one.
 *
 * Here rather than in the form that writes it, because this is the module that
 * has to recognise it later: it is the one value in `Ask.time` that means "no
 * answer" rather than an answer.
 */
export const FALLBACK_TIME = '20:00';

/**
 * Quiets the clock on questions that were raised by something else all along.
 *
 * A migration, run once per load. `noClock` was added after these journals
 * were written, and every question created before it — plus every one moved
 * onto a routine or a fence by the edit paths that did not maintain it — is
 * still marked as clock-raised. Those are the questions arriving at eight in
 * the evening, daily, at an hour nobody set, which is the whole complaint.
 *
 * Deliberately narrow. It touches a question only where all four are true: it
 * has no anchor, something else demonstrably raises it, it is not already
 * marked, and its hour is exactly the fallback. A reader who genuinely picked
 * eight in the evening for a question their routine also raises loses that
 * hour — the cost of the one guess this makes — and everything else keeps the
 * time it was given. The alternative is leaving a daily misfire in place on
 * every journal that predates the flag.
 */
export function silenceStrayClocks(state: State): Ask[] {
  const onTrigger = new Set(state.triggers.flatMap((trigger) => trigger.askIds));
  const onBlock = new Set(state.breaks.slots.flatMap((slot) => slot.askIds ?? []));

  return state.asks.map((ask) => {
    if (ask.anchor || ask.noClock || ask.time !== FALLBACK_TIME) return ask;
    const raised = !!ask.routineId || !!ask.placeId || onTrigger.has(ask.id) || onBlock.has(ask.id);
    return raised ? { ...ask, noClock: true } : ask;
  });
}
