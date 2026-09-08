import { fromMinutes, minutesOfDay } from './date';
import type { BreakSlot, State } from '../types';

/**
 * When a routine runs, read off the blocks that are its times.
 *
 * A routine has no clock of its own — it is a switch over the blocks beneath
 * it, and those are what carry times. So "when does Workday run" is only
 * answerable by looking at them, which is what this does.
 *
 * Worth stating rather than leaving to be inferred: a question put on a
 * routine is raised by each of its blocks, so the span is what the person
 * choosing that routine is actually choosing. A routine with no blocks raises
 * nothing at all, and that is the one case worth saying out loud.
 */
export type RoutineSpan = {
  /** Minute of the day its earliest block starts. */
  startMin: number;
  /** Minute of the day its latest block ends. */
  endMin: number;
  /** The same two as HH:MM, for showing. */
  start: string;
  end: string;
  /** How many blocks it has. Never zero — see `routineSpan`. */
  blocks: number;
};

/** The blocks belonging to one routine. */
export function blocksOf(state: State, routineId: string): BreakSlot[] {
  return state.breaks.slots.filter((slot) => slot.routineId === routineId);
}

/**
 * The stretch of day one routine covers, or null when it has no blocks.
 *
 * Null rather than a zero-length span at midnight: a routine with nothing
 * under it does not run from 00:00 to 00:00, it does not run, and a caller
 * showing a time for it would be inventing one.
 *
 * A block with no end time counts as a moment rather than being given an
 * invented length. The schedule drawn on the dashboard does guess a duration
 * so a block has a bar worth looking at, but this answers "when would I be
 * asked", and the honest answer for a block that is a point in the day is that
 * one moment.
 */
export function routineSpan(state: State, routineId: string): RoutineSpan | null {
  const blocks = blocksOf(state, routineId);
  if (blocks.length === 0) return null;

  const starts = blocks.map((slot) => minutesOfDay(slot.startTime ?? slot.time));
  const ends = blocks.map((slot, i) =>
    slot.hasEndTime && slot.endTime ? minutesOfDay(slot.endTime) : starts[i],
  );

  const startMin = Math.min(...starts);
  // Held at or after the start: a routine whose only block ends before it
  // begins is one crossing midnight, and reading that back as a span running
  // backwards would say something untrue about a schedule that is fine.
  const endMin = Math.max(startMin, ...ends);

  return {
    startMin,
    endMin,
    start: fromMinutes(startMin),
    end: fromMinutes(endMin),
    blocks: blocks.length,
  };
}

/**
 * The routine's times in a line — "09:00 – 17:30", or one time when it is a
 * single moment, or null when it has no blocks to read.
 */
export function routineSpanLabel(state: State, routineId: string): string | null {
  const span = routineSpan(state, routineId);
  if (!span) return null;
  return span.startMin === span.endMin ? span.start : `${span.start} – ${span.end}`;
}
