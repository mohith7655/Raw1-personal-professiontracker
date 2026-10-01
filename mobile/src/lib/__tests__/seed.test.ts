import { seedJournal } from '../seed';
import { buildTimeline } from '../timeline';
import { askTimes, blockLagMinutes } from '../asks';
import { askText } from '../askText';
import { minutesOfDay } from '../date';
import { clockRaised } from '../askClock';
import { checkPoints } from '../prompts';
import { actions, getState, unloadStore } from '../../store';
import { categoriesOf, isCategory } from '../../types';

/**
 * The sample journal, checked for being a journal.
 *
 * It is loaded from a button on a real device and replaces everything, so a
 * malformed record here is not a failing test somebody notices later — it is a
 * screen that will not draw on a phone with no way back. What matters is less
 * that the numbers are pretty than that every reference resolves: a tag id on
 * an entry that names no tag, a block pointing at a deleted routine, a
 * question anchored to nothing.
 */
beforeEach(() => {
  unloadStore();
});

describe('the sample journal', () => {
  it('fills every list the app draws from', () => {
    const j = seedJournal();

    expect(j.nights.length).toBeGreaterThan(80);
    expect(Object.keys(j.metrics).length).toBeGreaterThan(80);
    expect(Object.keys(j.emotions).length).toBeGreaterThan(60);
    expect(Object.keys(j.hydration).length).toBeGreaterThan(80);
    expect(j.meals.length).toBeGreaterThan(150);
    expect(j.ideas.length).toBeGreaterThan(10);
    expect(j.tasks.length).toBeGreaterThan(10);
    expect(j.meetings.length).toBeGreaterThan(10);
    expect(j.people.length).toBeGreaterThan(5);
    expect(j.projects.length).toBe(4);
    // The four the database has no table for, which is the reason this is
    // built on the device at all.
    expect(j.tags.length).toBeGreaterThan(15);
    // Three with hours of their own, plus the one that holds triggers and has
    // none — see `loose`, and what `adoptTriggers` builds on a real journal.
    expect(j.routines.length).toBe(4);
    expect(j.triggers.length).toBe(6);
    expect(j.places.length).toBe(3);
    expect(j.asks.length).toBeGreaterThan(10);
    expect(j.breaks.slots.length).toBeGreaterThan(4);
  });

  it('is the same journal every time, so a bug found in it can be found again', () => {
    const a = seedJournal();
    const b = seedJournal();

    expect(b.meals.map((m) => m.text)).toEqual(a.meals.map((m) => m.text));
    expect(b.nights.map((n) => n.total)).toEqual(a.nights.map((n) => n.total));
  });

  it('files everything under a label that exists', () => {
    const j = seedJournal();
    const known = new Set(j.tags.map((t) => t.id));

    const worn = [
      ...j.meals, ...j.ideas, ...j.tasks, ...j.meetings, ...j.people, ...j.asks,
      ...j.places, ...j.triggers, ...j.routines,
    ].flatMap((row) => ('tagIds' in row ? (row.tagIds ?? []) : []));

    expect(worn.length).toBeGreaterThan(100);
    expect(worn.filter((id) => !known.has(id))).toEqual([]);
    // And a category on a question is a heading, never a label under one.
    for (const ask of j.asks) {
      if (!ask.categoryId) continue;
      const tag = j.tags.find((t) => t.id === ask.categoryId)!;
      expect(isCategory(j.tags, tag)).toBe(true);
    }
  });

  it('points every block, trigger and anchor at something real', () => {
    const j = seedJournal();
    const routines = new Set(j.routines.map((r) => r.id));
    const places = new Set(j.places.map((p) => p.id));
    const asks = new Set(j.asks.map((a) => a.id));
    const slots = new Set(j.breaks.slots.map((s) => s.id));

    for (const slot of j.breaks.slots) {
      expect(routines.has(slot.routineId!)).toBe(true);
      for (const id of slot.askIds ?? []) expect(asks.has(id)).toBe(true);
    }
    for (const trigger of j.triggers) {
      if (trigger.when.kind === 'place') expect(places.has(trigger.when.placeId)).toBe(true);
      if (trigger.routineId) expect(routines.has(trigger.routineId)).toBe(true);
      for (const id of trigger.askIds) expect(asks.has(id)).toBe(true);
    }
    for (const ask of j.asks) {
      if (ask.routineId) expect(routines.has(ask.routineId)).toBe(true);
      if (ask.anchor?.kind === 'break') expect(slots.has(ask.anchor.ref)).toBe(true);
    }
  });

  it('keeps a routine-raised question off the clock', () => {
    // The bug this app spent a round fixing: a question a block raises must not
    // also fire at the hour it falls back to. A sample journal that shipped it
    // broken would look exactly like the bug coming back.
    const j = seedJournal();
    const raised = j.asks.filter((a) => a.routineId && !a.anchor);

    expect(raised.length).toBeGreaterThan(0);
    for (const ask of raised) expect(clockRaised(ask)).toBe(false);
  });

  /**
   * The shapes added since the journal was first written, so that what the
   * app can now do is something the sample journal can actually be pointed at.
   * A seed that holds none of them makes every one of those screens testable
   * only by typing the data in first.
   */
  it('holds a detailed question whose name is not what it asks', () => {
    const j = seedJournal();
    const flow = j.asks.filter((a) => a.flowMode === 'flow');

    expect(flow.length).toBeGreaterThan(1);

    const named = flow.find((a) => a.startQuestion);
    expect(named).toBeDefined();
    // The two told apart, which is the whole point of seeding one: a journal
    // where they are equal never shows which of them a screen is printing.
    expect(named!.startQuestion).not.toBe(named!.question);
    expect(askText(named!)).toBe(named!.startQuestion);

    // And one from before they were told apart, which still has to ask
    // something rather than arriving blank.
    const old = flow.find((a) => !a.startQuestion);
    expect(old).toBeDefined();
    expect(askText(old!)).toBe(old!.question);
  });

  it('branches a flow on both of the formats that can be branched on', () => {
    const j = seedJournal();
    const flow = j.asks.filter((a) => a.flowMode === 'flow');

    const roots = new Set(flow.map((a) => a.responseFormat));
    expect(roots.has('yesno')).toBe(true);
    expect(roots.has('choice')).toBe(true);

    // Lanes with something in them, not a trunk and two empty branches.
    const yes = flow.find((a) => a.responseFormat === 'yesno' && a.startQuestion)!;
    const lanes = new Set((yes.flowSteps ?? []).map((step) => step.condition));
    expect(lanes).toEqual(new Set(['always', 'if_yes', 'if_no']));

    const choice = flow.find((a) => a.responseFormat === 'choice')!;
    for (const option of choice.options ?? []) {
      expect((choice.flowSteps ?? []).some((step) => step.condition === option)).toBe(true);
    }
  });

  it('holds blocks that are stretches, not only moments', () => {
    const j = seedJournal();
    const spans = j.breaks.slots.filter((slot) => slot.hasEndTime && slot.endTime);

    expect(spans.length).toBeGreaterThan(0);

    // The reason it matters: a lag counted after a stretch is counted from its
    // end. With every block a moment, that arithmetic has nothing to happen to.
    const work = j.routines.find((r) => r.label === 'Workday')!;
    const late = j.asks.find((a) => a.routineId === work.id && (a.blockAfter ?? 0) > 0)!;
    const span = spans.find((slot) => slot.routineId === work.id)!;

    expect(blockLagMinutes(span, late.blockAfter!)).toBe(
      minutesOfDay(span.endTime!) + late.blockAfter!,
    );
  });

  it('holds a routine with triggers and no hours of its own', () => {
    const j = seedJournal();
    // What `adoptTriggers` builds on a real journal, and the one routine that
    // can never draw a bar on the timeline however it is ticked.
    const loose = j.routines.find(
      (r) => !j.breaks.slots.some((slot) => slot.routineId === r.id),
    );

    expect(loose).toBeDefined();
    expect(j.triggers.filter((t) => t.routineId === loose!.id).length).toBeGreaterThan(0);
  });

  /**
   * Opened at whatever hour somebody tries it, the sample has to have missed
   * questions to answer late — the list of what the day still owes is empty
   * otherwise, and "When was this?" is never asked. It had three before one
   * in the afternoon.
   */
  it('leaves several questions missed whatever the hour it is opened at', () => {
    const j = seedJournal();
    const everyDay = j.asks.filter((a) => a.enabled && clockRaised(a) && !a.days);

    for (const hour of ['10:00', '13:00', '16:00', '19:00']) {
      const missed = everyDay.filter((a) => minutesOfDay(a.time) < minutesOfDay(hour));
      expect(missed.length).toBeGreaterThanOrEqual(5);
    }
  });

  it('has questions already late the moment it is loaded, at any hour', () => {
    actions.loadTestJournal();
    const late = checkPoints(getState(), new Date()).filter(
      (point) => point.kind === 'ask' && (point.status === 'missed' || point.status === 'overdue'),
    );

    // "Still unanswered" has something in it, and "When was this?" something
    // to be asked of — even for a sample made before breakfast.
    expect(late.map((point) => point.label)).toEqual(
      expect.arrayContaining([
        'How was your day?',
        'What did you have for your last meal?',
        'What did you get done in the last few hours?',
      ]),
    );
  });

  it('holds choices with glyphs, and a set only one may be picked from', () => {
    const j = seedJournal();
    const choice = j.asks.filter((a) => (a.options ?? []).length > 0);

    expect(choice.length).toBeGreaterThan(0);

    // A glyph on a choice is keyed by the choice's own words, so every key has
    // to name one that still exists — a face on a deleted choice is a face
    // nothing draws.
    for (const ask of choice) {
      for (const label of Object.keys(ask.optionEmoji ?? {})) {
        expect(ask.options).toContain(label);
      }
    }

    // Both sides of the answer row: one that takes a single pick, and one that
    // takes as many as you tap.
    expect(choice.some((a) => a.choiceMode === 'one')).toBe(true);
    expect(choice.some((a) => (a.choiceMode ?? 'many') === 'many')).toBe(true);

    // And a set where some choices wear a glyph and some do not, which the
    // check-in has to draw side by side.
    const mixed = choice.find(
      (a) => a.optionEmoji && Object.keys(a.optionEmoji).length < (a.options ?? []).length,
    );
    expect(mixed).toBeDefined();
  });

  it('puts each question on the block it was written for', () => {
    const j = seedJournal();
    const named = (question: string) => j.asks.find((a) => a.question === question)!.id;
    const block = (label: string) => j.breaks.slots.find((b) => b.label === label)!;

    /**
     * The check the other one cannot make.
     *
     * "Points at something real" passes whether or not it points at the *right*
     * thing, and the wiring used to be array positions — `asks[10]` — which
     * stay valid and stop being true the moment a question is inserted before
     * them. One was: a question added in the middle of the list silently moved
     * "How is the focus going?" off Deep work and onto Lunch, and nothing in
     * this file noticed, because the id was a real id for a real question.
     */
    expect(block('Deep work').askIds).toContain(named('How is the focus going?'));
    expect(block('Deep work').askIds).toContain(named('Work reflection'));
    expect(block('Lunch').askIds).toEqual([named('Did you stop for lunch properly?')]);
    expect(block('Wrap up').askIds).toEqual([named('Work reflection')]);

    const trigger = (label: string) => j.triggers.find((t) => t.label === label)!;
    expect(trigger('At the office').askIds).toEqual([named('What has to move today?')]);
    expect(trigger('Leaving the gym').askIds).toEqual([named('Did you train?')]);
    expect(trigger('Midweek review').askIds).toEqual([
      named('Anything worth keeping from this morning?'),
    ]);
    expect(trigger('Sunday reset').askIds).toEqual([
      named('Anything to sort at home this weekend?'),
    ]);
  });

  it('loads into the store and draws a timeline', () => {
    actions.loadTestJournal();
    const state = getState();

    const rows = buildTimeline(state);
    expect(rows.length).toBeGreaterThan(300);
    // Every kind the timeline knows how to draw actually appears in it.
    for (const kind of ['Sleep', 'Emotion', 'Meal', 'Person', 'Meeting', 'Task', 'Idea']) {
      expect(rows.some((r) => r.kind === kind)).toBe(true);
    }
    // And every question resolves to an hour, anchors included.
    const times = askTimes(state);
    for (const ask of state.asks) expect(times[ask.id]).toMatch(/^\d{2}:\d{2}$/);
    expect(categoriesOf(state.tags).length).toBe(5);
  });
});
