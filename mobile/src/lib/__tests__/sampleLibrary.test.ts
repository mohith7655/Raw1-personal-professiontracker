import { actions, getState, unloadStore } from '../../store';
import { askTimes, blocksRaising } from '../asks';
import { adoptShared, readShared, shareable } from '../library';
import { sampleDefinitions } from '../sampleDefinitions';
import { sampleLibrary } from '../sampleLibrary';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const { librarySeed } = require('../../../../scripts/library-seed.cjs');

beforeEach(unloadStore);

it('keeps the database starter publication identical to the app definitions', () => {
  const schema = readFileSync(resolve(__dirname, '../../../../supabase/schema.sql'), 'utf8');
  const sql = librarySeed(sampleLibrary(), schema);
  const destination = resolve(__dirname, '../../../../supabase/seed-library.sql');
  if (process.env.UPDATE_PUBLIC_LIBRARY_SQL === '1') {
    writeFileSync(destination, sql, 'utf8');
    writeFileSync(resolve(__dirname, '../../../../artifacts/sample-library.json'), JSON.stringify(sampleLibrary(), null, 2), 'utf8');
  }
  expect(readFileSync(destination, 'utf8')).toBe(sql);
});

it('offers the imported sample definitions without publishing entries, answers, places or private ids', () => {
  const items = sampleLibrary();
  expect(items.filter((i) => i.kind === 'template').map((i) => i.title)).toEqual(['Meeting', 'Idea']);
  expect(items.filter((i) => i.kind === 'routine').map((i) => i.title)).toEqual(['Workday', 'Evening', 'Weekend']);
  expect(items.filter((i) => i.kind === 'question')).toHaveLength(sampleDefinitions().asks.length);
  expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  expect(JSON.stringify(items)).not.toMatch(/latitude|longitude|Curzon|Bannerghatta|"answered":|routineId|parentId|"ts":/);
  expect(getState().templates).toEqual([]);
  for (const item of items) expect(readShared(item.kind, item.payload)).not.toBeNull();
});

it('copies Workday with its original block assignments, branched reflection and lunch anchor', () => {
  const item = sampleLibrary().find((i) => i.kind === 'routine' && i.title === 'Workday')!;
  adoptShared(item);
  const state = getState();
  const routine = state.routines.find((r) => r.label === 'Workday')!;
  expect(routine.enabled).toBe(false);
  const focus = state.asks.find((q) => q.question === 'How is the focus going?')!;
  const lunch = state.asks.find((q) => q.question === 'Did you stop for lunch properly?')!;
  const reflection = state.asks.find((q) => q.question === 'Work reflection')!;
  const reading = state.asks.find((q) => q.question === 'What did you read today?')!;
  expect(blocksRaising(state, focus).map((b) => b.label)).toEqual(['Deep work']);
  expect(blocksRaising(state, lunch).map((b) => b.label)).toEqual(['Lunch']);
  expect(blocksRaising(state, reflection).map((b) => b.label)).toEqual(['Deep work', 'Wrap up']);
  expect(reflection.flowSteps).toHaveLength(5);
  expect(reflection.flowSteps?.every((step) => !!step.id)).toBe(true);
  expect(askTimes(state)[reading.id]).toBe('13:30');
  expect(reading.enabled).toBe(false);
  const copiedLunch = state.breaks.slots.find((b) => b.label === 'Lunch' && b.routineId === routine.id)!;
  actions.updateBreakSlot(copiedLunch.id, { time: '14:00', startTime: '14:00' });
  expect(askTimes(getState())[reading.id]).toBe('14:30');
  const sharedAgain = shareable(getState(), 'routine', routine.id)!;
  if (sharedAgain.kind !== 'routine' || item.kind !== 'routine') throw new Error('Expected a routine');
  expect(sharedAgain.payload.blocks).toEqual(item.payload.blocks.map((b) => b.label === 'Lunch' ? { ...b, time: '14:00' } : b));
  expect(sharedAgain.payload.questions).toEqual(expect.arrayContaining(item.payload.questions));
  expect(sharedAgain.payload.questions).toHaveLength(item.payload.questions.length);
});

it('creates independent copies that can be edited without changing the public original or the other profile', () => {
  const item = sampleLibrary().find((i) => i.kind === 'template' && i.title === 'Meeting')!;
  adoptShared(item);
  const first = getState().templates[0];
  actions.updateTemplate(first.id, { questions: ['My own question'] });
  unloadStore();
  adoptShared(item);
  const second = getState().templates[0];
  expect(second.id).not.toBe(first.id);
  expect(second.questions).toEqual(['What was the meeting about?', 'Who was it with?', 'What did you decide?', 'What are you doing next?']);
  expect(item.kind === 'template' && item.payload.questions).toEqual(second.questions);
});

it('does not reassign a question when an invalid shared block is removed', () => {
  const shared = readShared('routine', { label: 'Work', blocks: [
    { label: 'Invalid', time: '99:99' }, { label: 'Lunch', time: '13:00' },
  ], questions: [
    { question: 'Lunch only', blockIndexes: [1], type: 'idea' },
    { question: 'Missing block', blockIndexes: [0], type: 'idea' },
    { question: 'Invalid offset', anchorBlock: { index: 1, offset: 9000 }, type: 'idea' },
  ] })!;
  adoptShared(shared);
  expect(getState().asks.map((q) => q.question)).toEqual(['Lunch only']);
  expect(blocksRaising(getState(), getState().asks[0]).map((b) => b.label)).toEqual(['Lunch']);
});
