import { categoryLog, dayLabel, idsUnder, logCount, since } from '../categoryLog';
import { actions, getState, unloadStore } from '../../store';

/**
 * One heading, read back over time.
 *
 * The Timeline is a single day — a week strip picks it, chips narrow it — so
 * the other question a heading exists to answer, "what has Health ever held",
 * had nowhere to be asked. This is that page's reading: the journal with
 * everything outside one heading taken out, newest day first.
 */
beforeEach(() => {
  unloadStore();
});

/** Fixed so "this week" and "last 7 days" are testable at all. */
const NOW = new Date('2026-09-10T12:00:00'); // a Thursday

const filing = () => {
  const health = actions.addTag('Health', 'box', '#111')!;
  const sleep = actions.addTag('Sleep', 'tag', '#222', health.id)!;
  const work = actions.addTag('Work', 'box', '#333')!;
  return { health, sleep, work };
};

const idea = (text: string, date: string, tagIds: string[]) =>
  actions.addIdea(text, date, tagIds);

describe('since', () => {
  it('starts today at today', () => {
    expect(since('today', NOW)).toBe('2026-09-10');
  });

  it('runs the last seven days back six, so today is the seventh', () => {
    expect(since('last7', NOW)).toBe('2026-09-04');
  });

  it('starts this week on Monday', () => {
    // Thursday the 10th, so the week began on the 7th. Not the same as the
    // last seven days, and deliberately: "have I done it this week" and "how
    // have I been lately" are different questions.
    expect(since('thisWeek', NOW)).toBe('2026-09-07');
  });

  it('starts this week on Monday when today is Sunday', () => {
    // `getDay` counts from Sunday, which would make Sunday the start of the
    // week ahead rather than the end of the one just finished.
    expect(since('thisWeek', new Date('2026-09-13T12:00:00'))).toBe('2026-09-07');
  });

  it('has no floor at all when everything is wanted', () => {
    expect(since('all', NOW)).toBeNull();
  });
});

describe('idsUnder', () => {
  it('takes the heading and everything filed beneath it', () => {
    const { health, sleep, work } = filing();

    // "Health" is not a label most entries wear — they wear its children — so
    // a heading that matched only itself would read as an empty category.
    const ids = idsUnder(getState(), health.id);
    expect(ids).toContain(health.id);
    expect(ids).toContain(sleep.id);
    expect(ids).not.toContain(work.id);
  });
});

describe('categoryLog', () => {
  it('gathers a heading’s entries into days, newest first', () => {
    const { health } = filing();
    idea('Monday', '2026-09-07', [health.id]);
    idea('Today', '2026-09-10', [health.id]);

    const days = categoryLog(getState(), health.id, 'all', NOW);
    expect(days.map((d) => d.date)).toEqual(['2026-09-10', '2026-09-07']);
  });

  it('counts an entry wearing a label under the heading', () => {
    const { health, sleep } = filing();
    idea('Slept badly', '2026-09-10', [sleep.id]);

    expect(logCount(categoryLog(getState(), health.id, 'all', NOW))).toBe(1);
  });

  it('leaves out another heading’s entries', () => {
    const { health, work } = filing();
    idea('Shipped it', '2026-09-10', [work.id]);

    expect(categoryLog(getState(), health.id, 'all', NOW)).toEqual([]);
  });

  it('leaves out the days with nothing in them', () => {
    const { health } = filing();
    idea('Today', '2026-09-10', [health.id]);

    // A heading written in twice a week would otherwise be five blank rows for
    // every two that say anything.
    const days = categoryLog(getState(), health.id, 'last7', NOW);
    expect(days).toHaveLength(1);
  });

  it('narrows to the window asked for', () => {
    const { health } = filing();
    idea('Today', '2026-09-10', [health.id]);
    idea('Last month', '2026-08-10', [health.id]);

    expect(logCount(categoryLog(getState(), health.id, 'today', NOW))).toBe(1);
    expect(logCount(categoryLog(getState(), health.id, 'last7', NOW))).toBe(1);
    expect(logCount(categoryLog(getState(), health.id, 'all', NOW))).toBe(2);
  });

  it('tells this week from the last seven days', () => {
    const { health } = filing();
    // Saturday the 5th: inside the last seven days, outside this week, which
    // began on Monday the 7th.
    idea('Saturday', '2026-09-05', [health.id]);

    expect(logCount(categoryLog(getState(), health.id, 'last7', NOW))).toBe(1);
    expect(logCount(categoryLog(getState(), health.id, 'thisWeek', NOW))).toBe(0);
  });

  it('keeps a day’s own entries latest first', () => {
    const { health } = filing();
    idea('Morning', '2026-09-10', [health.id]);
    idea('Evening', '2026-09-10', [health.id]);

    // The day is read back the way the page is.
    const [today] = categoryLog(getState(), health.id, 'all', NOW);
    const times = today.events.map((e) => e.time);
    expect([...times].sort().reverse()).toEqual(times);
  });

  it('refuses a date ahead of today', () => {
    const { health } = filing();
    idea('Dated wrong', '2026-09-20', [health.id]);

    // A record cannot be made in the future; a date ahead of today is a clock
    // that was wrong, and it would sit permanently at the top of the page.
    expect(categoryLog(getState(), health.id, 'all', NOW)).toEqual([]);
  });

  it('says nothing for a heading nothing is filed under', () => {
    const { work } = filing();
    expect(categoryLog(getState(), work.id, 'all', NOW)).toEqual([]);
  });
});

describe('dayLabel', () => {
  it('names the two days that have names', () => {
    expect(dayLabel('2026-09-10', NOW)).toBe('Today');
    expect(dayLabel('2026-09-09', NOW)).toBe('Yesterday');
  });

  it('dates the rest, without the year when it is this one', () => {
    const said = dayLabel('2026-09-01', NOW);
    expect(said).not.toContain('2026');
    expect(said).toContain('Sep');
  });

  it('keeps the year on a day from another one', () => {
    expect(dayLabel('2025-09-01', NOW)).toContain('2025');
  });
});
