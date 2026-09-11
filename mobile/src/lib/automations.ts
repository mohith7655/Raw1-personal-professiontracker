import { dayKey, minutesOfDay } from './date';
import type {
  Automation,
  AutomationMeasure,
  AutomationWhen,
  DayMetrics,
  Night,
  State,
} from '../types';
import { runsOn } from '../types';

/**
 * Deciding which rules are true, and what each one should write.
 *
 * Kept free of the store and of the clock it is told about: it takes a
 * journal, a day and a moment, and returns a list of things to do. That is
 * what makes a rule testable — "a night of 5.2 hours fires the under-six rule
 * once and not twice" is a question about this function, not about a phone.
 *
 * Nothing here writes. The caller applies what comes back, which is also what
 * keeps the once-a-day guard honest: the record of having fired is written in
 * the same commit as the entry it fired, so a crash between the two cannot
 * leave a rule marked done with nothing to show for it.
 */

/** What the journal holds for one day, in the terms a rule is written in. */
export type DayReading = Partial<Record<AutomationMeasure, number>>;

/**
 * The day's figures, gathered from the two places they live.
 *
 * `DayMetrics` is what the watch measured and `Night` is the sleep it ended
 * on — two records, one day, and a rule should not have to know which of them
 * its measure came from.
 */
export function readingFor(state: State, date: string): DayReading {
  const body: DayMetrics | undefined = state.metrics?.[date];
  const night: Night | undefined = state.nights.find((n) => n.date === date);

  const reading: DayReading = {};
  const put = (key: AutomationMeasure, value: number | undefined) => {
    if (value !== undefined) reading[key] = value;
  };

  put('steps', body?.steps);
  put('distance', body?.distance);
  put('floors', body?.floors);
  put('activeCalories', body?.activeCalories);
  put('exerciseMinutes', body?.exerciseMinutes);
  put('restingHr', body?.restingHr);
  put('hrv', body?.hrv);
  put('spo2', body?.spo2);
  put('hydration', body?.hydration);
  put('sleepHours', night?.total);
  put('deepHours', night?.deep);

  return reading;
}

/**
 * Whether a rule's condition holds on a day.
 *
 * A measure nobody recorded is never true, including for `under`: "fewer than
 * three thousand steps" is a claim about a day that was measured, and a watch
 * left on the side answers it with silence rather than with zero. Reading an
 * absent measure as nought is how a rule about a quiet day fires on every day
 * the phone was not worn.
 */
export function holds(when: AutomationWhen, reading: DayReading, state: State, date: string): boolean {
  if (when.kind === 'metric') {
    const value = reading[when.measure];
    if (value === undefined) return false;
    if (when.test === 'recorded') return true;
    return when.test === 'over' ? value > when.value : value < when.value;
  }

  if (when.kind === 'place') {
    // The visits the fences already recorded, rather than a live position: a
    // rule is evaluated when the app opens, which may be hours after the
    // crossing it is about.
    return state.visits.some(
      (visit) =>
        visit.date === date &&
        visit.placeId === when.placeId &&
        (when.on === 'arrive' ? !!visit.arrived : !!visit.left),
    );
  }

  // A routine counts as having happened once the day is past its last block.
  const slots = state.breaks.slots.filter((slot) => slot.routineId === when.routineId);
  if (slots.length === 0) return false;
  const routine = state.routines.find((r) => r.id === when.routineId);
  if (routine && !routine.enabled) return false;
  return true;
}

/** The ids of the rules that have already fired on a day. */
export function firedOn(state: State, date: string): string[] {
  return state.automationRuns?.[date] ?? [];
}

/**
 * What a rule writes, with `{value}` filled in.
 *
 * The figure is substituted at the moment it files rather than being resolved
 * on read, so the entry keeps the number it was actually written about — a
 * step count that climbs all afternoon would otherwise quietly rewrite a line
 * already in the journal.
 */
export function saidAs(text: string, when: AutomationWhen, reading: DayReading): string {
  if (when.kind !== 'metric') return text.replace(/\{value\}/g, '').replace(/\s{2,}/g, ' ').trim();
  const value = reading[when.measure];
  if (value === undefined) return text;
  // Whole numbers for counts, one decimal for the measures that are fractions
  // of something — hours and litres read wrong rounded to the nearest whole.
  const said =
    when.measure === 'sleepHours' || when.measure === 'deepHours'
      ? value.toFixed(1)
      : Math.round(value).toLocaleString();
  return text.replace(/\{value\}/g, said);
}

/** One thing a pass decided to do. */
export type AutomationDue = {
  automation: Automation;
  /** The words it will file, or the question it will raise. */
  said: string;
};

/**
 * Which rules should fire on a day, at a moment.
 *
 * `final` is the difference between the two passes the day gets. A rule with
 * an hour of its own is held back until that hour has come, because the figure
 * it is about is not settled before then — "under three thousand steps" is
 * false all morning on every day that ends up walking ten thousand, and a rule
 * that fired on the strength of a morning would be wrong by lunchtime and
 * unable to take it back. A rule with no hour is decided as soon as its
 * condition holds, which is what a crossing wants.
 */
export function dueAutomations(state: State, date: string, now: Date = new Date()): AutomationDue[] {
  const already = new Set(firedOn(state, date));
  const reading = readingFor(state, date);
  const minutes = dayKey(now) === date ? minutesOfDay(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`) : 1440;

  const due: AutomationDue[] = [];
  for (const automation of state.automations ?? []) {
    if (!automation.enabled) continue;
    if (already.has(automation.id)) continue;
    if (!runsOn(automation.days, new Date(`${date}T12:00:00`))) continue;
    // Held until its hour, on a day that has not reached it yet.
    if (automation.at && minutes < minutesOfDay(automation.at)) continue;
    if (!holds(automation.when, reading, state, date)) continue;

    const text =
      automation.then.kind === 'entry' ? automation.then.text : automation.then.question;
    due.push({ automation, said: saidAs(text, automation.when, reading) });
  }
  return due;
}
