import { seedJournal } from '../seed';
import { buildTimeline } from '../timeline';
import { repeatLabel } from '../../types';
import { owedLabel } from '../deadline';
import { dayKey } from '../date';

/**
 * The hand-written part of the sample journal.
 *
 * Ninety days of generated noise shows what a full journal looks like; it
 * shows none of what was built on top of it. Each of these is a feature that
 * is invisible until something in the journal uses it — a deadline with a head
 * start, a repeat with no name, a person lit up inside a sentence.
 */
const seeded = seedJournal();

describe('the deadlines in the sample', () => {
  const task = (text: string) => seeded.tasks.find((t) => t.text === text)!;

  it('has one that repeats, with a head start on it', () => {
    const standup = task('Standup with the team');

    expect(standup).toMatchObject({ timed: true, early: 10, repeat: 'weekdays', priority: 'high' });
    expect(owedLabel(standup)).toMatch(/9:00 AM$/);
  });

  it('has an interval no word covers', () => {
    // The case the five named repeats miss, and the reason `Repeat` grew an
    // object form at all.
    expect(repeatLabel(task('One-to-one with Priya').repeat)).toBe('Every 2 weeks');
  });

  it('has a day with no hour, which is how most are given', () => {
    const invoice = task('Send the quarterly invoice');

    expect(invoice.timed).toBe(false);
    // The end-of-day hour it resolves to is never printed back as a choice.
    expect(owedLabel(invoice)).not.toMatch(/PM|AM/);
  });

  it('has one already late, so the overdue tone has something to colour', () => {
    expect(task('Chase the missing receipt from Marco').due!).toBeLessThan(Date.now());
  });

  it('has an idea owed by a date, which the journal has always allowed', () => {
    const idea = seeded.ideas.find((i) => i.text.startsWith('Pitch the affiliate'))!;

    expect(idea.due).toBeDefined();
    expect(idea.repeat).toBe('monthly');
  });
});

describe('the people in the sample', () => {
  it('keeps names as labels, so they can be filtered and lit', () => {
    for (const name of ['Priya', 'Juan', 'Nikhil', 'Marco', 'Sarah']) {
      expect(seeded.tags.some((tag) => tag.label === name)).toBe(true);
    }
  });

  it('files the meeting under the people who were in it', () => {
    const meeting = seeded.meetings.find((m) => m.title.startsWith('Meeting with the social'))!;
    const worn = meeting.tagIds!.map((id) => seeded.tags.find((t) => t.id === id)?.label);

    expect(worn).toEqual(expect.arrayContaining(['Juan', 'Nikhil', 'Priya']));
  });

  it('reads them onto the row, off the line the app wrote itself', () => {
    const row = buildTimeline({ ...EMPTY, ...seeded }).find((e) =>
      e.title.startsWith('Meeting with the social'),
    )!;

    expect(row.people).toEqual(expect.arrayContaining(['Juan', 'Nikhil', 'Priya']));
  });
});

describe('where the hand-written part lands', () => {
  const today = dayKey();

  it('puts it on today, where somebody loading the sample is looking', () => {
    // Ninety days of texture is behind it; this is the part a person opens the
    // app to see, and a timeline that opens on today has to be where it is.
    expect(seeded.meetings.find((m) => m.title.startsWith('Meeting with the social'))?.date).toBe(
      today,
    );
    expect(
      seeded.ideas.find((i) => i.text.startsWith('Pitch the affiliate'))?.ts,
    ).toBeGreaterThanOrEqual(new Date(`${today}T00:00:00`).getTime());
  });

  it('puts the deadlines ahead of now, so they are owed rather than missed', () => {
    for (const text of ['Standup with the team', 'One-to-one with Priya']) {
      expect(seeded.tasks.find((t) => t.text === text)!.due!).toBeGreaterThan(Date.now());
    }
  });
});

describe('the flows in the sample', () => {
  it('writes two, so the assistant’s rail is not empty', () => {
    // An empty rail reads as a feature that does not exist.
    expect(seeded.templates.map((t) => t.label)).toEqual(['Meeting', 'Idea']);
    expect(seeded.templates.every((t) => t.questions.length > 0)).toBe(true);
  });
});

/** Everything `buildTimeline` reads that the seed does not set. */
const EMPTY = {
  nights: [], metrics: [], emotions: {}, feels: {}, meals: [], people: [],
  ideas: [], tasks: [], meetings: [], visits: [], trips: [], tags: [],
} as unknown as Parameters<typeof buildTimeline>[0];
