import { actions, getState, unloadStore } from '../../store';
import type { State } from '../../types';
import { DEVICE_ONLY, TABLED, extraFrom, extraOf, journalOf } from '../cloudShape';

beforeEach(() => {
  unloadStore();
});

/**
 * What of the journal reaches the cloud, and where.
 *
 * Everything but this phone's own memory — the owner's call, 30 Sep, after a
 * new phone came back with its entries and without the categories, routines
 * and places they were filed under. If this stopped holding, a part of the
 * journal would quietly stay on one phone again.
 */
describe('what goes up', () => {
  it('sends every part without a table in the journal row', () => {
    const health = actions.addTag('Health', 'heart', '#be123c', undefined, 'category')!;
    actions.addTemplate('Standup');
    actions.addRoutine('Workday');

    const journal = journalOf(getState());

    expect(journal.tags).toEqual(expect.arrayContaining([expect.objectContaining({ id: health.id })]));
    expect(journal.templates).toEqual(expect.arrayContaining([expect.objectContaining({ label: 'Standup' })]));
    expect(journal.routines).toEqual(expect.arrayContaining([expect.objectContaining({ label: 'Workday' })]));
    for (const part of ['places', 'triggers', 'dial', 'visits', 'trips']) {
      expect(journal).toHaveProperty(part);
    }
  });

  it('sends the parts that exist only once something is set, once they are', () => {
    const set = { ...getState(), automations: [], dayParts: [], daySummaries: {} } as State;

    for (const part of ['automations', 'dayParts', 'daySummaries']) {
      expect(journalOf(set)).toHaveProperty(part);
    }
  });

  it('keeps out what has a table, and this phone’s own memory', () => {
    const journal = journalOf(getState());

    for (const part of [...TABLED, ...DEVICE_ONLY]) {
      expect(journal).not.toHaveProperty(part);
    }
  });

  it('saves a part added to the journal later without being told to', () => {
    const later = { ...getState(), somethingNew: [1, 2] } as State & { somethingNew: number[] };

    expect(journalOf(later).somethingNew).toEqual([1, 2]);
  });
});

/**
 * A record's fields without a column, carried in its row's `extra`.
 *
 * A question is its words and its time in the columns, and everything else it
 * is — formats, filing, days — in `extra`. If this stopped holding, a question
 * would come back to a new phone as a line of text asked at an hour, filed
 * nowhere, answered in words only.
 */
describe('a record’s other fields', () => {
  it('carries everything its columns do not, and nothing they do', () => {
    const ask = actions.addAsk('Breakfast?', '08:00', 'meal', undefined, { responseFormat: 'yesno' })!;
    actions.updateAsk(ask.id, { categoryId: 'health', tagIds: ['meal'], days: [1, 3] });
    const saved = getState().asks.find((a) => a.id === ask.id)!;

    const extra = extraOf(saved, ['id', 'time', 'question', 'type', 'enabled', 'anchor']);

    expect(extra).toMatchObject({ responseFormat: 'yesno', categoryId: 'health', tagIds: ['meal'], days: [1, 3] });
    expect(extra).not.toHaveProperty('question');
    expect(extra).not.toHaveProperty('time');
  });

  it('comes back as it went, and as nothing from a row older than it', () => {
    const extra = extraOf({ id: 'a', text: 'x', due: '2026-10-01', aside: 'note', gone: undefined }, ['id', 'text']);

    expect(extraFrom({ extra: JSON.parse(JSON.stringify(extra)) })).toEqual({ due: '2026-10-01', aside: 'note' });
    expect(extraFrom({})).toEqual({});
    expect(extraFrom({ extra: null })).toEqual({});
    expect(extraFrom({ extra: [1] })).toEqual({});
  });
});
