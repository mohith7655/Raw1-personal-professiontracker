import {
  headingOf,
  listOf,
  meetingOf,
  normaliseSummary,
  worthSummarising,
  type MeetingSummary,
} from '../summary';

/**
 * Reading a spoken meeting back.
 *
 * The subject here is not "does the model summarise well" — it cannot be
 * tested from inside the app, and the answer changes with the weather. It is
 * the layer under that: what the app agrees to believe. A summary is prose
 * written by a model and filed as a record of something that happened, which
 * makes every field it returns a chance to put a sentence nobody said into the
 * journal under today's date. So the tests are mostly about what gets dropped.
 */

const TRANSCRIPT =
  'Had a meeting with Juan and we talked about what the game plan for September is, and the ' +
  'main gist is we worked on what should be the hook using a market fact, kind of improve ' +
  'what we are going to talk about in the September game plan.';

const REPLY = {
  show: true,
  title: 'September game plan',
  people: ['Juan'],
  summary: 'Agreed the hook should lead on a market fact.\nSeptember plan still to be written up.',
  confidence: 0.9,
};

describe('normaliseSummary', () => {
  it('takes a well-formed reply', () => {
    expect(normaliseSummary(REPLY, TRANSCRIPT)).toEqual({
      title: 'September game plan',
      people: ['Juan'],
      summary:
        'Agreed the hook should lead on a market fact.\nSeptember plan still to be written up.',
    });
  });

  it('is null when the endpoint declined, or there was no endpoint', () => {
    expect(normaliseSummary({ ...REPLY, show: false }, TRANSCRIPT)).toBeNull();
    expect(normaliseSummary(null, TRANSCRIPT)).toBeNull();
  });

  it('is null when the model is unsure, or gave no title', () => {
    expect(normaliseSummary({ ...REPLY, confidence: 0.4 }, TRANSCRIPT)).toBeNull();
    expect(normaliseSummary({ ...REPLY, title: '   ' }, TRANSCRIPT)).toBeNull();
  });

  it('drops a name the transcript never says', () => {
    // The whole point of the module. An attendee invented here is filed as a
    // fact about a person, and nothing later distinguishes it from a real one.
    const out = normaliseSummary({ ...REPLY, people: ['Juan', 'Priya'] }, TRANSCRIPT);
    expect(out?.people).toEqual(['Juan']);
  });

  it('does not confirm a name off the back of a longer word', () => {
    const said = 'Had a long meeting with Juanita about the September plan and the market hook.';
    expect(normaliseSummary({ ...REPLY, people: ['Juan'] }, said)?.people).toEqual([]);
    expect(normaliseSummary({ ...REPLY, people: ['Juanita'] }, said)?.people).toEqual(['Juanita']);
  });

  it('matches a name whatever case it was spoken in, and only once', () => {
    const out = normaliseSummary({ ...REPLY, people: ['juan', 'Juan'] }, TRANSCRIPT);
    expect(out?.people).toEqual(['juan']);
  });

  it('keeps a name the transcript punctuates', () => {
    const said = `${TRANSCRIPT} Juan, by the way, is away next week.`;
    expect(normaliseSummary({ ...REPLY, people: ['Juan'] }, said)?.people).toEqual(['Juan']);
  });

  it('survives a reply of the wrong shape', () => {
    const out = normaliseSummary(
      { show: true, title: 'September game plan', people: 'Juan', summary: 42, confidence: 0.9 },
      TRANSCRIPT,
    );
    expect(out).toEqual({ title: 'September game plan', people: [], summary: '' });
  });

  it('strips the bullets and markdown the prompt asked it not to use', () => {
    const out = normaliseSummary(
      { ...REPLY, summary: '- **Hook** on a market fact\n* Plan to write up\n1. Send it Monday' },
      TRANSCRIPT,
    );
    expect(out?.summary).toBe('Hook on a market fact\nPlan to write up\nSend it Monday');
  });

  it('keeps the summary to four lines', () => {
    const out = normaliseSummary({ ...REPLY, summary: 'a\nb\nc\nd\ne\nf' }, TRANSCRIPT);
    expect(out?.summary).toBe('a\nb\nc\nd');
  });
});

describe('headingOf', () => {
  const summary: MeetingSummary = { title: 'September game plan', people: [], summary: '' };

  it('reads subject, date, and who it was with', () => {
    expect(headingOf({ ...summary, people: ['Juan'] }, '2026-09-03')).toBe(
      'September game plan · 3 SEP · with Juan',
    );
  });

  it('says nothing about who when nobody was named', () => {
    expect(headingOf(summary, '2026-09-03')).toBe('September game plan · 3 SEP');
  });
});

describe('listOf', () => {
  it('joins the way a sentence would', () => {
    expect(listOf(['Juan'])).toBe('Juan');
    expect(listOf(['Juan', 'Ana'])).toBe('Juan and Ana');
    expect(listOf(['Juan', 'Ana', 'Priya'])).toBe('Juan, Ana and Priya');
  });
});

describe('meetingOf', () => {
  const summary: MeetingSummary = {
    title: 'September game plan',
    people: ['Juan'],
    summary: 'Hook should lead on a market fact.',
  };
  const at = { date: '2026-09-03', time: '14:20' };

  it('files the summary as a heading with the lines under it', () => {
    expect(meetingOf('summary', summary, TRANSCRIPT, at)).toEqual({
      type: 'meeting',
      date: '2026-09-03',
      time: '14:20',
      text: 'September game plan · 3 SEP · with Juan',
      note: 'Hook should lead on a market fact.',
    });
  });

  it('leaves the note off when the heading is the whole of it', () => {
    const bare = meetingOf('summary', { ...summary, summary: '' }, TRANSCRIPT, at);
    expect(bare).not.toHaveProperty('note');
  });

  it('files the transcript as spoken, with nothing added to it', () => {
    expect(meetingOf('transcript', summary, TRANSCRIPT, at)).toEqual({
      type: 'meeting',
      date: '2026-09-03',
      time: '14:20',
      text: TRANSCRIPT,
    });
  });

  it('does not clip a transcript at a sentence length', () => {
    // `spokenAs` caps a spoken note at 280 characters, which is right for a
    // note and wrong for a meeting somebody chose to keep word for word — the
    // screen offering the choice showed all of it.
    const long = `${TRANSCRIPT} ${TRANSCRIPT}`;
    const filed = meetingOf('transcript', summary, long, at);
    expect(filed.text).toBe(long);
    expect(filed.text.length).toBeGreaterThan(280);
  });
});

describe('worthSummarising', () => {
  it('leaves a short note alone', () => {
    // Nothing to shorten: a heading of this would be longer than it is.
    expect(worthSummarising('Sync with design at four about the hook')).toBe(false);
  });

  it('takes on a paragraph', () => {
    expect(worthSummarising(TRANSCRIPT)).toBe(true);
  });
});
