import { filingDone, kindOfFiling, labelsUnder } from '../filing';
import type { Tag } from '../../types';

const heading = (id: string): Tag => ({ id, label: id, icon: 'box', color: '#111', kind: 'category' });
const label = (id: string, parentId?: string): Tag => ({
  id,
  label: id,
  icon: 'tag',
  color: '#222',
  kind: 'tag',
  parentId,
});

const HEALTH = heading('health');
const IDEA = heading('idea');
const SLEEP = label('sleep', HEALTH.id);
const MEAL = label('meal', HEALTH.id);
const LOOSE = label('loose');
const TAGS = [SLEEP, MEAL, LOOSE];

/**
 * The labels wait for their heading.
 *
 * A label means something different under each heading — two people can both
 * have "Sleep", one under Health and one under Work — so none is offered until
 * there is a heading to read it against. If this stopped holding, the tag row
 * would go back to offering every label in the journal before anything was
 * chosen.
 */
describe('which labels a heading offers', () => {
  it('offers none before a heading is chosen', () => {
    expect(labelsUnder(TAGS, undefined)).toEqual([]);
  });

  it('offers the heading’s own, and only those', () => {
    expect(labelsUnder(TAGS, HEALTH.id)).toEqual([SLEEP, MEAL]);
  });

  it('borrows the whole list for a heading with none of its own', () => {
    // "No tags under Idea yet" would be a row with no next step in it.
    expect(labelsUnder(TAGS, IDEA.id)).toEqual(TAGS);
  });
});

/**
 * When the rest of a form comes up to full.
 *
 * A heading and a label beside it. If this said "done" too early, the fade
 * that tells somebody what comes first would lift before they had done it; too
 * late, and a form in a journal with nothing to choose would never lift at all.
 */
describe('whether filing is finished', () => {
  it('is not, with nothing chosen', () => {
    expect(filingDone(undefined, [], TAGS)).toBe(false);
  });

  it('is not, with a heading and no label while it has labels to give', () => {
    expect(filingDone(HEALTH.id, [], TAGS)).toBe(false);
  });

  it('does not count the heading as its own label in a flat list', () => {
    expect(filingDone(HEALTH.id, [HEALTH.id], TAGS)).toBe(false);
  });

  it('is, with a heading and a label beside it', () => {
    expect(filingDone(HEALTH.id, [HEALTH.id, SLEEP.id], TAGS)).toBe(true);
  });

  it('is, with a heading alone when the journal has no label to give', () => {
    expect(filingDone(HEALTH.id, [], [])).toBe(true);
  });

  it('is not, with a label and no heading', () => {
    expect(filingDone(undefined, [SLEEP.id], TAGS)).toBe(false);
  });
});

/**
 * Which of the journal's lists a template's run files into, read off its filing.
 *
 * A template has no record type of its own any more — the category and tags
 * say what it is. If this stopped reading them, every run would land in Ideas
 * and the Meetings and Meals lists would stay empty however many were held.
 */
describe('the kind a filing names', () => {
  const work = heading('Work');
  const health = heading('Health');
  const meetings = label('Meetings', 'Work');
  const food = label('food', 'Health');
  const planning = label('Planning', 'Work');
  const tags = [work, health, meetings, food, planning];

  it('reads a meeting off #meetings, and a meal off #food', () => {
    expect(kindOfFiling(tags, ['Work', 'Meetings'])).toBe('meeting');
    expect(kindOfFiling(tags, ['Health', 'food'])).toBe('meal');
  });

  it('lets the label say it before the heading does', () => {
    const errands = label('Errands', 'Meals');
    const mealsHeading = heading('Meals');
    // "Meals" as a heading with an "Errands" label is shopping, not a meal.
    expect(kindOfFiling([mealsHeading, errands], ['Meals', 'Errands'])).toBe('task');
  });

  it('falls back to an idea when nothing names a list', () => {
    expect(kindOfFiling(tags, ['Work', 'Planning'])).toBe('idea');
    expect(kindOfFiling(tags, [])).toBe('idea');
    expect(kindOfFiling(tags, undefined)).toBe('idea');
  });
});
