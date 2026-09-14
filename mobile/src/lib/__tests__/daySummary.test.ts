import {
  dayIsDone,
  isStale,
  linesFor,
  normaliseDaySummary,
  signatureOf,
} from '../daySummary';
import type { TimelineEvent } from '../timeline';
import { DEFAULT_REMINDERS, type State } from '../../types';

/**
 * Summarising a day once it is over.
 *
 * Two halves worth pinning down. When a day counts as finished — which is a
 * clock question and deliberately not a "nothing left to answer" one, since
 * the always-asked pair means that queue is never empty. And what is believed
 * of the reply, which is the same rule the meeting summary follows: a day the
 * model was unsure about is shown as no summary rather than as a confident
 * paragraph nobody can check.
 */

const state = (patch: Partial<State> = {}): State =>
  ({ reminders: { ...DEFAULT_REMINDERS, evening: '21:00' }, ...patch }) as State;

const event = (patch: Partial<TimelineEvent> = {}): TimelineEvent => ({
  id: 'a',
  rowId: 'a',
  date: '2026-09-13',
  time: '09:00',
  domain: 'personal',
  kind: 'Meal',
  title: 'porridge',
  ...patch,
});

const two = [event(), event({ id: 'b', rowId: 'b', time: '16:11', kind: 'Idea', title: 'idea' })];

/** 2026-09-13, at a given clock time. */
const at = (hhmm: string) => new Date(`2026-09-13T${hhmm}:00`);

describe('dayIsDone', () => {
  it('waits for the end of the day before summarising today', () => {
    expect(dayIsDone(state(), '2026-09-13', two, at('16:30'))).toBe(false);
  });

  it('is done once the evening hour has come round', () => {
    expect(dayIsDone(state(), '2026-09-13', two, at('21:00'))).toBe(true);
  });

  it('reads the reader’s own evening, not a fixed one', () => {
    // Somebody finishing a night shift sets their day to end at 07:00, and the
    // app has no business telling them their day ended at nine the night before.
    const late = state({ reminders: { ...DEFAULT_REMINDERS, evening: '23:30' } });
    expect(dayIsDone(late, '2026-09-13', two, at('22:00'))).toBe(false);
  });

  it('treats a day already over as done, whatever the hour is now', () => {
    expect(dayIsDone(state(), '2026-09-12', two, at('09:00'))).toBe(true);
  });

  it('has nothing to say about a day that has not happened', () => {
    expect(dayIsDone(state(), '2026-09-14', two, at('21:30'))).toBe(false);
  });

  it('leaves a day of one entry alone, since it is already its own summary', () => {
    expect(dayIsDone(state(), '2026-09-12', [event()], at('21:30'))).toBe(false);
  });
});

describe('linesFor', () => {
  it('tells the day forwards, whichever way the list was handed over', () => {
    // The screen reads newest-first; a day narrated that way puts every
    // consequence before its cause.
    const lines = linesFor([two[1], two[0]]).split('\n');
    expect(lines[0]).toContain('09:00');
    expect(lines[1]).toContain('16:11');
  });

  it('says an entry has no clock rather than inventing one', () => {
    expect(linesFor([event({ time: '' }), two[1]])).toContain('all day');
  });

  it('carries what was written about a record, not just its title', () => {
    const noted = event({ detail: 'with Mohit', aside: 'worth revisiting' });
    const line = linesFor([noted, two[1]]);
    expect(line).toContain('with Mohit');
    expect(line).toContain('worth revisiting');
  });
});

describe('signatureOf', () => {
  it('notices an entry arriving after the summary was written', () => {
    expect(signatureOf(two)).not.toBe(signatureOf([...two, event({ id: 'c' })]));
  });

  it('notices a record edited in place, which leaves the count alone', () => {
    const edited = [two[0], { ...two[1], title: 'a different idea' }];
    expect(signatureOf(two)).not.toBe(signatureOf(edited));
  });

  it('is unmoved by the order the day is handed over in', () => {
    expect(signatureOf(two)).toBe(signatureOf([...two]));
  });
});

describe('isStale', () => {
  const saved = normaliseDaySummary(
    { show: true, headline: 'A work-heavy day', summary: 'Talked timelines.', confidence: 0.9 },
    '2026-09-13',
    signatureOf(two),
  )!;

  it('holds a summary that still describes the day', () => {
    expect(isStale(saved, two)).toBe(false);
  });

  it('gives up on one written before the day gained an entry', () => {
    expect(isStale(saved, [...two, event({ id: 'c' })])).toBe(true);
  });

  it('has no opinion about a day never summarised', () => {
    expect(isStale(undefined, two)).toBe(false);
  });
});

describe('normaliseDaySummary', () => {
  const ok = { show: true, headline: 'A work-heavy day', summary: 'Talked timelines.', confidence: 0.9 };

  it('keeps a summary the model stands behind', () => {
    const out = normaliseDaySummary(ok, '2026-09-13', 'sig', 1_000)!;
    expect(out).toEqual({
      date: '2026-09-13',
      headline: 'A work-heavy day',
      summary: 'Talked timelines.',
      at: 1_000,
      signature: 'sig',
    });
  });

  it('drops one the model was unsure about', () => {
    expect(normaliseDaySummary({ ...ok, confidence: 0.4 }, '2026-09-13', 'sig')).toBeNull();
  });

  it('shows nothing when the model declines', () => {
    expect(normaliseDaySummary({ ...ok, show: false }, '2026-09-13', 'sig')).toBeNull();
  });

  it('survives a reply of the wrong shape entirely', () => {
    expect(normaliseDaySummary(null, '2026-09-13', 'sig')).toBeNull();
    expect(normaliseDaySummary({ show: true, headline: 42 }, '2026-09-13', 'sig')).toBeNull();
  });

  it('refuses a heading with no day under it', () => {
    expect(normaliseDaySummary({ ...ok, summary: '   ' }, '2026-09-13', 'sig')).toBeNull();
  });

  it('strips the bullets the prompt asked it not to write', () => {
    const bulleted = { ...ok, summary: '- Talked timelines.\n* Set the UI direction.' };
    expect(normaliseDaySummary(bulleted, '2026-09-13', 'sig')!.summary).toBe(
      'Talked timelines.\nSet the UI direction.',
    );
  });

  it('keeps a long day to a few lines', () => {
    const many = { ...ok, summary: 'one\ntwo\nthree\nfour\nfive\nsix' };
    expect(normaliseDaySummary(many, '2026-09-13', 'sig')!.summary.split('\n')).toHaveLength(4);
  });
});
