import { normaliseSegments, sortLocally } from '../segment';

/**
 * What the sorter is allowed to come back with.
 *
 * The model reads a paragraph and says what is in it; nothing it says about a
 * clock is taken at face value. "Three hours from now" is a sum, and a model
 * doing sums against a clock it was told about in a prompt is a model that
 * will one day file a deadline for yesterday — which fires immediately or
 * never fires at all. So every deadline below is measured here, from the
 * device's own clock, and everything else is re-derived or dropped.
 */

const NOW = new Date('2026-09-16T14:30:00');
const at = (iso: string) => new Date(iso).getTime();

const one = (row: Record<string, unknown>) => normaliseSegments([row], NOW)[0];

describe('sorting a paragraph into its parts', () => {
  it('keeps one entry per thing that was said', () => {
    const found = normaliseSegments(
      [
        { type: 'meeting', text: 'Caught up with Raman', with: 'Raman', setting: 'work' },
        { type: 'task', text: 'Update the UI and the idea section', dueInMinutes: 180 },
        { type: 'reference', text: 'The IR time queue app' },
      ],
      NOW,
    );

    expect(found.map((item) => item.type)).toEqual(['meeting', 'task', 'reference']);
    expect(found[0]).toMatchObject({ with: 'Raman', setting: 'work' });
  });

  it('gives every one an id of its own, so a list can be edited', () => {
    const found = normaliseSegments(
      [
        { type: 'task', text: 'Send the deck' },
        { type: 'task', text: 'Send the deck' },
      ],
      NOW,
    );
    expect(found[0].id).not.toBe(found[1].id);
  });

  it('drops an entry with no words in it, whatever it was called', () => {
    expect(normaliseSegments([{ type: 'task', text: '   ' }], NOW)).toEqual([]);
  });

  it('drops one the model was not sure about', () => {
    expect(normaliseSegments([{ type: 'idea', text: 'Maybe', confidence: 0.2 }], NOW)).toEqual([]);
    // An absent confidence is taken at face value: a model that forgot the
    // field has not told us the entry is doubtful.
    expect(normaliseSegments([{ type: 'idea', text: 'A thing' }], NOW)).toHaveLength(1);
  });

  it('files a kind it does not know as an idea rather than losing it', () => {
    expect(one({ type: 'nonsense', text: 'Something they said' })).toMatchObject({
      type: 'idea',
      text: 'Something they said',
    });
  });

  it('ignores a reply that is not a list at all', () => {
    expect(normaliseSegments(null, NOW)).toEqual([]);
    expect(normaliseSegments({ entries: [] }, NOW)).toEqual([]);
  });

  it('keeps who a meeting was with, and only on a meeting', () => {
    expect(one({ type: 'task', text: 'Send the deck', with: 'Priya' })).not.toHaveProperty('with');
  });
});

describe('when a task is owed', () => {
  it('does the clock arithmetic itself, from minutes the model counted', () => {
    // "Three hours from now", at half past two.
    expect(one({ type: 'task', text: 'Update the UI', dueInMinutes: 180 })?.due).toBe(
      at('2026-09-16T17:30:00'),
    );
  });

  it('takes a day and an hour where both were said', () => {
    expect(
      one({ type: 'task', text: 'Call the agency', dueDay: 'tomorrow', dueTime: '09:15' })?.due,
    ).toBe(at('2026-09-17T09:15:00'));
  });

  it('lands a day with no hour at the end of it', () => {
    // The same rule the composer's own deadline follows — see `dueAt`.
    expect(one({ type: 'task', text: 'File the return', dueDay: '2026-09-18' })?.due).toBe(
      at('2026-09-18T18:00:00'),
    );
  });

  it('reads an hour with no day as today, or tomorrow once today has gone', () => {
    // At 14:30: six in the evening is still to come, six in the morning is not.
    expect(one({ type: 'task', text: 'Ship it', dueTime: '18:00' })?.due).toBe(
      at('2026-09-16T18:00:00'),
    );
    expect(one({ type: 'task', text: 'Ship it', dueTime: '06:00' })?.due).toBe(
      at('2026-09-17T06:00:00'),
    );
  });

  it('leaves a task undated when no deadline was mentioned', () => {
    const task = one({ type: 'task', text: 'Read the spec' });
    expect(task).not.toHaveProperty('due');
    expect(task).not.toHaveProperty('dueSaid');
  });

  it('marks one that was promised a deadline nobody could pin down', () => {
    // "Soon", "before the end of the week" — the one thing worth a follow-up,
    // because an undated task somebody believes they dated is the bad case.
    expect(one({ type: 'task', text: 'Chase the invoice', dueSaid: true })).toMatchObject({
      dueSaid: true,
    });
  });

  it('never marks one it has already dated', () => {
    const task = one({ type: 'task', text: 'Ship it', dueInMinutes: 60, dueSaid: true });
    expect(task.due).toBe(at('2026-09-16T15:30:00'));
    expect(task).not.toHaveProperty('dueSaid');
  });

  it('refuses a deadline it cannot make sense of rather than guessing', () => {
    // A wrong deadline fires a notification about something that is not due.
    expect(one({ type: 'task', text: 'Ship it', dueTime: '99:99' })).not.toHaveProperty('due');
    expect(one({ type: 'task', text: 'Ship it', dueInMinutes: -5 })).not.toHaveProperty('due');
    expect(one({ type: 'task', text: 'Ship it', dueDay: 'sometime' })).not.toHaveProperty('due');
    // A year out is a misheard number, not a plan.
    expect(one({ type: 'task', text: 'Ship it', dueInMinutes: 900_000 })).not.toHaveProperty('due');
  });

  it('gives a deadline only to a task', () => {
    expect(one({ type: 'idea', text: 'A thought', dueInMinutes: 60 })).not.toHaveProperty('due');
  });
});

describe('sorting it without a model', () => {
  /**
   * The paragraph from the bug. Said once, out loud, holding a meeting, two
   * tasks, a deadline that belongs to both, and where it all files — and
   * answered, before this existed, with eight questions and one filed task.
   */
  const UPDATE =
    'Basically, I just had a meeting with the web dev and all of us discussed working on the font change. ' +
    'So my task would be working with Nikhil on finding the media files where the font is not Google Poppins ' +
    'and giving those media files to him so that he can make those changes. ' +
    'And the second task would be working on the journal app, mostly making the changes on the UI/UX of the app. ' +
    'And the deadline would be at 5 a.m. today. ' +
    'And also file both of these tasks under the category of professional and tag would be work.';

  it('finds every thing that was said, without a model to ask', () => {
    // The model sorter is a network call. When it cannot be reached the
    // assistant used to fall back to the turn-by-turn conversation, which is
    // the loop the sorter exists to end — so the device does the job instead.
    const found = sortLocally(UPDATE, NOW);

    expect(found.map((item) => item.type)).toEqual(['meeting', 'task', 'task']);
    expect(found[0].text).toMatch(/meeting with the web dev/i);
    expect(found[1].text).toMatch(/Nikhil/);
    expect(found[2].text).toMatch(/journal app/i);
  });

  it('hangs a deadline on the task it belongs to, rather than filing it', () => {
    const found = sortLocally(UPDATE, NOW);

    // "And the deadline would be at 5 a.m. today" is a fact about the task
    // before it, not a task called "the deadline".
    expect(found.every((item) => !/^the deadline/i.test(item.text))).toBe(true);
    expect(found[2].due).toBe(at('2026-09-17T05:00:00'));
  });

  it('does not file the sentence that says where it all goes', () => {
    const found = sortLocally(UPDATE, NOW);
    expect(found.every((item) => !/\bcategory of professional\b/i.test(item.text))).toBe(true);
  });

  it('trims the preamble off a clause without rewriting it', () => {
    const found = sortLocally(
      'So my task would be sending the deck to Priya. And the second task would be booking the room.',
      NOW,
    );
    expect(found.map((item) => item.text)).toEqual([
      'Sending the deck to Priya',
      'Booking the room',
    ]);
  });

  it('tells a reference from a task', () => {
    const found = sortLocally(
      'I need to update the pricing page. The reference would be looking up the IR time queue app.',
      NOW,
    );
    expect(found.map((item) => item.type)).toEqual(['task', 'reference']);
  });

  it('marks a deadline that was meant and cannot be read', () => {
    const found = sortLocally(
      'My task would be chasing the invoice, and the deadline is end of the week sometime.',
      NOW,
    );
    const task = found.find((item) => item.type === 'task');
    expect(task?.due).toBeUndefined();
    expect(task?.dueSaid).toBe(true);
  });

  it('has nothing to say about a sentence with nothing in it', () => {
    expect(sortLocally('   ', NOW)).toEqual([]);
  });
});
