import { actions, getState, unloadStore } from '../../store';
import { blocksRaising } from '../asks';
import {
  adoptShared,
  filedUnder,
  matchFiling,
  missingWords,
  railsOf,
  readFiling,
  readShared,
  shareable,
  takeTheirFiling,
  type SharedFiling,
} from '../library';

beforeEach(() => {
  unloadStore();
});

/**
 * What leaves a journal when one of its things is shared.
 *
 * The wording, the shape, and the words it is filed under — nothing else. An
 * hour, a place, a routine id or a tag id is a fact about the author's life
 * or a pointer into the author's journal, and on the public shelf it would be
 * the first a stranger learned of either. If this stopped holding, sharing a
 * question would publish when and where its author asks it.
 */
describe('sharing one of your things', () => {
  it('shares a question’s wording and answer shape, and none of its schedule or ids', () => {
    const home = actions.addRoutine('Home')!;
    const ask = actions.addAsk('How was your day?', '21:30', 'emotion', undefined, {
      responseFormat: 'rating',
      withEnergy: true,
    })!;
    actions.updateAsk(ask.id, { days: [1, 3], routineId: home.id, categoryId: 'c1', tagIds: ['t1'] });

    const out = shareable(getState(), 'question', ask.id)!;

    expect(out.payload).toEqual({
      question: 'How was your day?',
      type: 'emotion',
      responseFormat: 'rating',
      withEnergy: true,
    });
    expect(JSON.stringify(out.payload)).not.toMatch(/21:30|c1|t1|days|routineId/);
    expect(JSON.stringify(out.filing)).not.toMatch(/c1|t1/);
    expect(out.title).toBe('How was your day?');
  });

  it('files it by the words of its category and tags, never their ids', () => {
    const health = actions.addTag('Health', 'heart', '#be123c', undefined, 'category')!;
    const meal = actions.addTag('meal', 'meal', '#b45309', health.id, 'tag')!;
    const ask = actions.addAsk('What did you have for breakfast?', '08:00', 'meal')!;
    actions.updateAsk(ask.id, { categoryId: health.id, tagIds: [meal.id] });

    const out = shareable(getState(), 'question', ask.id)!;

    expect(out.filing).toEqual({
      category: { label: 'Health', icon: 'heart', color: '#be123c' },
      tags: [{ label: 'meal', icon: 'meal', color: '#b45309' }],
    });
    expect(JSON.stringify(out.filing)).not.toContain(health.id);
  });

  it('files a routine by its own labels, which are not a question’s', () => {
    const shift = actions.addTag('Shift', 'flag', '#0e7490', undefined, 'category', 'routine')!;
    const work = actions.addRoutine('Work')!;
    actions.updateRoutine(work.id, { tagIds: [shift.id] });

    expect(shareable(getState(), 'routine', work.id)!.filing).toEqual({
      category: { label: 'Shift', icon: 'flag', color: '#0e7490' },
      tags: [],
    });
  });

  it('shares a routine as its blocks and the questions it raises', () => {
    const work = actions.addRoutine('Work', [1, 2, 3, 4, 5])!;
    const block = actions.addBreakSlot('09:00', 0, 'Deep work', work.id, 'focus');
    actions.updateBreakSlot(block.id, { startTime: '09:00', endTime: '16:30', hasEndTime: true });
    const ask = actions.addAsk('How did the work go?', '20:00', 'idea', undefined, { blockAfter: 5, noClock: true })!;
    actions.setAskRaising(ask.id, { routineId: work.id });

    const out = shareable(getState(), 'routine', work.id)!;

    expect(out.payload).toEqual({
      label: 'Work',
      days: [1, 2, 3, 4, 5],
      blocks: [{ label: 'Deep work', time: '09:00', kind: 'focus', endTime: '16:30' }],
      questions: [{ question: 'How did the work go?', type: 'idea', blockAfter: 5 }],
    });
    expect(out.summary).toBe('1 block · 1 question');
  });

  it('has nothing to share for a thing that is gone', () => {
    expect(shareable(getState(), 'template', 'nope')).toBeNull();
  });
});

/**
 * What arrives off the shelf, from somebody else.
 *
 * Checked field by field against what the app would itself have written, so
 * a payload somebody hand-crafted cannot put an unknown entry type, a clock of
 * "25:99" or a novel into a journal. If this stopped holding, one bad row on
 * the shelf would be one broken journal per person who added it.
 */
describe('reading something off the shelf', () => {
  it('turns down what is not an object, or has no words', () => {
    expect(readShared('question', 'hello')).toBeNull();
    expect(readShared('question', { question: '   ' })).toBeNull();
    expect(readShared('template', { questions: ['a'] })).toBeNull();
    expect(readShared('poem', { question: 'x' })).toBeNull();
  });

  it('keeps only what it recognises, at a sane length', () => {
    const got = readShared('question', {
      question: 'x'.repeat(1000),
      type: 'nonsense',
      responseFormat: 'essay',
      options: ['Yes', 42, '', 'No'],
      withEnergy: 'yes',
      userId: 'someone-else',
    });

    expect(got).toEqual({
      kind: 'question',
      payload: { question: 'x'.repeat(300), type: 'idea', options: ['Yes', 'No'] },
    });
  });

  it('reads filing as words of a sane length, in a colour white can be read on', () => {
    expect(
      readFiling({
        category: { label: 'Health', icon: 'rocket', color: '#ffff00' },
        tags: [{ label: 'meal', icon: 'meal', color: '#b45309' }, { label: 'MEAL' }, { label: '' }, 42],
      }),
    ).toEqual({
      category: { label: 'Health', icon: 'box', color: '#1d4ed8' },
      tags: [{ label: 'meal', icon: 'meal', color: '#b45309' }],
    });
    expect(readFiling('Health')).toEqual({ tags: [] });
    expect(readFiling(null)).toEqual({ tags: [] });
  });

  it('drops a block with a clock that is not a time', () => {
    const got = readShared('routine', {
      label: 'Work',
      days: [1, 9, 1],
      blocks: [
        { label: 'Morning', time: '09:00', kind: 'focus' },
        { label: 'Never', time: '25:99' },
      ],
      questions: [],
    });

    expect(got?.kind).toBe('routine');
    expect(got?.payload).toEqual({
      label: 'Work',
      days: [1],
      blocks: [{ label: 'Morning', time: '09:00', kind: 'focus' }],
      questions: [],
    });
  });
});

/**
 * A shared thing, added to your journal.
 *
 * It arrives yours and switched off: a copy that started asking at once would
 * be asking at the hours its author keeps. If this stopped holding, adding a
 * routine from the library would start nudging on somebody else's timetable.
 */
describe('adding one to your journal', () => {
  it('adds a question switched off, unfiled, with its shape', () => {
    const shared = readShared('question', { question: 'Did you stretch?', type: 'meal', responseFormat: 'yesno' })!;

    expect(adoptShared(shared)).toEqual({ where: 'your questions' });

    const ask = getState().asks.find((a) => a.question === 'Did you stretch?')!;
    expect(ask.enabled).toBe(false);
    expect(ask.responseFormat).toBe('yesno');
    expect(ask.categoryId).toBeUndefined();
  });

  it('adds a template with its questions, and nothing it no longer has', () => {
    // A kind and a voice on a template written before they went are simply
    // left behind: the copy files by its own filing, in the default voice.
    adoptShared(readShared('template', { label: 'Debrief', type: 'meeting', questions: ['What happened?'], voice: 'nova' })!);

    const template = getState().templates.find((t) => t.label === 'Debrief')!;
    expect(template).toEqual({ id: expect.any(String), label: 'Debrief', questions: ['What happened?'] });
  });

  it('adds a routine switched off, its questions raised by its blocks', () => {
    adoptShared(
      readShared('routine', {
        label: 'Work',
        blocks: [{ label: 'Deep work', time: '09:00', endTime: '16:30' }],
        questions: [{ question: 'How did the work go?', type: 'idea', blockAfter: 5 }],
      })!,
    );

    const state = getState();
    const routine = state.routines.find((r) => r.label === 'Work')!;
    const ask = state.asks.find((a) => a.question === 'How did the work go?')!;
    expect(routine.enabled).toBe(false);
    expect(ask.routineId).toBe(routine.id);
    expect(ask.noClock).toBe(true);
    expect(ask.blockAfter).toBe(5);
    expect(blocksRaising(state, ask).map((b) => b.label)).toEqual(['Deep work']);
  });

  it('comes back the same shape it was shared in', () => {
    const t = actions.addTemplate('Standup')!;
    actions.updateTemplate(t.id, { questions: ['Yesterday?', 'Today?'] });
    const out = shareable(getState(), 'template', t.id)!;

    const back = readShared(out.kind, JSON.parse(JSON.stringify(out.payload)));
    expect(back?.payload).toEqual(out.payload);
  });
});

const HEALTH = { label: 'Health', icon: 'heart', color: '#be123c' };
const MEAL = { label: 'meal', icon: 'meal', color: '#b45309' };
const WORK = { label: 'Work', icon: 'box', color: '#1d4ed8' };

/**
 * Where a copy files, in your journal.
 *
 * Its author's filing is a suggestion in their words: yours are found by
 * name, and theirs are made only when asked. If the first stopped holding, a
 * copy would arrive filed under nothing even when you have the very words it
 * was filed under; if the second did, adding a copy would quietly grow your
 * categories.
 */
describe('filing a copy of your own', () => {
  it('finds your own category and tags by name, whatever the case', () => {
    const health = actions.addTag('health', 'box', '#065f46', undefined, 'category')!;
    const meal = actions.addTag('Meal', 'meal', '#065f46', health.id, 'tag')!;

    expect(matchFiling(getState(), { category: HEALTH, tags: [MEAL] }, 'question')).toEqual([health.id, meal.id]);
    expect(missingWords(getState(), { category: HEALTH, tags: [MEAL] }, 'question')).toBe(false);
  });

  it('leaves off the words you have not got, rather than making them', () => {
    const before = getState().tags.length;

    expect(matchFiling(getState(), { category: HEALTH, tags: [MEAL] }, 'question')).toEqual([]);
    expect(missingWords(getState(), { category: HEALTH, tags: [MEAL] }, 'question')).toBe(true);
    expect(getState().tags).toHaveLength(before);
  });

  it('makes theirs when asked, the tags under the category, in their colours', () => {
    const ids = takeTheirFiling({ category: HEALTH, tags: [MEAL] }, 'question');

    const [category, tag] = ids.map((id) => getState().tags.find((t) => t.id === id)!);
    expect(category).toMatchObject({ label: 'Health', icon: 'heart', color: '#be123c', kind: 'category' });
    expect(tag).toMatchObject({ label: 'meal', parentId: category.id, kind: 'tag' });

    // Asked twice, it makes nothing twice.
    expect(takeTheirFiling({ category: HEALTH, tags: [MEAL] }, 'question')).toEqual(ids);
  });

  it('files the question it adds where it was told to', () => {
    const health = actions.addTag('Health', 'box', '#065f46', undefined, 'category')!;
    const meal = actions.addTag('meal', 'meal', '#065f46', health.id, 'tag')!;

    adoptShared(readShared('question', { question: 'Breakfast?', type: 'meal' })!, [health.id, meal.id]);

    const ask = getState().asks.find((a) => a.question === 'Breakfast?')!;
    expect(ask.categoryId).toBe(health.id);
    expect(ask.tagIds).toEqual([meal.id]);
  });

  it('files a template as one flat list, the heading among its labels', () => {
    const work = actions.addTag('Work', 'box', '#1d4ed8', undefined, 'category')!;

    adoptShared(readShared('template', { label: 'Standup', questions: [] })!, [work.id]);

    expect(getState().templates.find((t) => t.label === 'Standup')?.tagIds).toEqual([work.id]);
  });
});

/**
 * Narrowing a half of the library by what is on it.
 *
 * Two authors' "Health" is one chip, and a tag chip counts only what is left
 * under the lit category. If this stopped holding, the public filter would
 * show one chip per author for the same word, and a count that did not match
 * what tapping it shows.
 */
describe('the library’s filter', () => {
  const filings: SharedFiling[] = [
    { category: HEALTH, tags: [MEAL] },
    { category: { ...HEALTH, label: 'health' }, tags: [] },
    { category: WORK, tags: [MEAL] },
    { tags: [] },
  ];

  it('offers each word once, counting what is filed under it', () => {
    const rails = railsOf(filings, 'all');

    expect(rails.categories.map((c) => c.label)).toEqual(['Health', 'Work']);
    expect(rails.counts.get('c:health')).toBe(2);
    expect(rails.counts.get('t:meal')).toBe(2);
  });

  it('offers only the lit category’s tags, and counts only under it', () => {
    const calls = { label: 'calls', icon: 'tag', color: '#374151' };
    const rails = railsOf([...filings, { category: WORK, tags: [calls] }], 'c:health');

    expect(rails.tags.map((t) => t.label)).toEqual(['meal']);
    expect(rails.counts.get('t:meal')).toBe(1);
  });

  it('keeps what is filed under both lit chips', () => {
    expect(filings.filter((f) => filedUnder(f, 'c:health', 'all'))).toHaveLength(2);
    expect(filings.filter((f) => filedUnder(f, 'c:health', 't:meal'))).toHaveLength(1);
    expect(filings.filter((f) => filedUnder(f, 'all', 't:meal'))).toHaveLength(2);
    expect(filings.filter((f) => filedUnder(f, 'all', 'all'))).toHaveLength(4);
  });
});
