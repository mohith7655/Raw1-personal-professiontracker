import { DEFAULT_BREAKS, TAG_COLORS, type Ask, type BreakSlot, type Place, type Routine, type Tag, type Template, type Trigger } from '../types';
import { fromMinutes } from './date';
import { uuid } from './uuid';

/**
 * Headings, and the labels filed under each.
 *
 * The people under Work and Social are labels like any other, which is the
 * whole point of them: a name made into a tag is a name the journal can be
 * filtered by, and one the timeline lights up wherever it is written. See
 * `runsOf`, and the "Named here" chips the assistant offers at filing.
 */
const VOCABULARY: [string, string, string[]][] = [
  ['Health', 'heart', ['Sleep', 'Movement', 'Food', 'Energy']],
  ['Work', 'box', ['Deep work', 'Meetings', 'Admin', 'Planning', 'Priya', 'Juan', 'Nikhil']],
  ['Personal', 'star', ['Family', 'Home', 'Money']],
  ['Social', 'flag', ['Friends', 'Networking', 'Marco', 'Sarah']],
  ['Learning', 'book', ['Reading', 'Courses']],
];

/** Shared source for the imported sample and the public starter catalogue. */
export function sampleDefinitions() {
  const tags: Tag[] = [];
  const byLabel = new Map<string, Tag>();
  VOCABULARY.forEach(([heading, icon, children], n) => {
    const category: Tag = {
      id: uuid(),
      label: heading,
      icon,
      color: TAG_COLORS[n % TAG_COLORS.length],
      scope: 'question',
    };
    tags.push(category);
    byLabel.set(heading, category);
    children.forEach((label, c) => {
      const child: Tag = {
        id: uuid(),
        label,
        icon: 'tag',
        color: TAG_COLORS[(n + c + 1) % TAG_COLORS.length],
        parentId: category.id,
        scope: 'question',
      };
      tags.push(child);
      byLabel.set(label, child);
    });
  });
  const tagId = (label: string) => byLabel.get(label)?.id;
  const filed = (heading: string, ...labels: string[]) => ({
    categoryId: tagId(heading),
    tagIds: labels.map(tagId).filter((id): id is string => !!id),
  });

  // ── routines, and the blocks that make them ─────────────────────────
  const workday: Routine = {
    id: uuid(), label: 'Workday', enabled: true, days: [1, 2, 3, 4, 5],
    tagIds: [tagId('Work')!],
  };
  const evening: Routine = { id: uuid(), label: 'Evening', enabled: true };
  const weekend: Routine = { id: uuid(), label: 'Weekend', enabled: true, days: [0, 6] };
  /**
   * A routine made to hold triggers, with no hours of its own.
   *
   * What `adoptTriggers` builds on a real journal, and the case every list of
   * routines has to survive: it is offered beside routines that draw bars on
   * the timeline and can never draw one itself, because a bar is made of
   * blocks and it has none. Seeded so that is testable without waiting for a
   * stray trigger to appear.
   */
  const loose: Routine = { id: uuid(), label: 'My triggers', enabled: true };
  const routines = [workday, evening, weekend, loose];

  /**
   * A block, as a moment or as a stretch.
   *
   * `end` is what makes it the second kind, and it is not decoration: a lag
   * counted *after* a block is counted from its end, so a question set fifteen
   * minutes after a working day that runs to half twelve arrives at 12:45 and
   * not at a quarter past nine. See `blockLagMinutes`. Without a single
   * stretch in the journal that arithmetic has nothing to happen to.
   */
  const block = (
    label: string, time: string, kind: BreakSlot['kind'], routineId: string, end?: string,
  ): BreakSlot => ({
    id: uuid(),
    label,
    time,
    startTime: time,
    minutes: 0,
    kind,
    routineId,
    ...(end ? { endTime: end, hasEndTime: true } : {}),
  });

  const deepWork = block('Deep work', '09:00', 'focus', workday.id, '12:30');
  const lunch = block('Lunch', '13:00', 'break', workday.id);
  const wrapUp = block('Wrap up', '17:30', 'focus', workday.id, '18:15');
  const dinner = block('Dinner', '19:30', 'meal' as BreakSlot['kind'], evening.id);
  const winddown = block('Wind down', '22:00', 'personal', evening.id);
  const longWalk = block('Long walk', '10:30', 'personal', weekend.id, '12:00');
  const slots = [deepWork, lunch, wrapUp, dinner, winddown, longWalk];

  // ── places, and what they raise ─────────────────────────────────────
  const places: Place[] = [
    { id: uuid(), name: 'The office', address: '12 Curzon Street', latitude: 12.9716, longitude: 77.5946, radius: 150, kind: 'work', tagIds: [tagId('Work')!] },
    { id: uuid(), name: 'The gym', address: 'Fitness First, Fifth Cross', latitude: 12.9611, longitude: 77.6387, radius: 120, kind: 'gym', stayMinutes: 60, tagIds: [tagId('Movement')!] },
    { id: uuid(), name: 'Home', address: 'Flat 4, Bannerghatta Road', latitude: 12.9081, longitude: 77.6019, radius: 200, kind: 'home' },
  ];

  // ── the questions ───────────────────────────────────────────────────
  const ask = (
    question: string,
    time: string,
    type: Ask['type'],
    extra: Partial<Ask> = {},
  ): Ask => ({ id: uuid(), question, time, type, enabled: true, ...extra });

  /** The clock `minutes` before the sample was made, never earlier than midnight. */
  const madeAt = new Date();
  const ago = (minutes: number) =>
    fromMinutes(Math.max(0, madeAt.getHours() * 60 + madeAt.getMinutes() - minutes));

  const asks: Ask[] = [
    ask('How did you sleep?', '07:30', 'sleep', { ...filed('Health', 'Sleep'), responseFormat: 'text' }),
    ask('What did you have for breakfast?', '08:45', 'meal', filed('Health', 'Food')),
    ask('How are you arriving at today?', '09:15', 'emotion', { ...filed('Health', 'Energy'), withEnergy: true }),
    ask('What has to move today?', '09:30', 'task', filed('Work', 'Planning')),
    ask('What did you have for lunch?', '13:30', 'meal', filed('Health', 'Food')),
    /**
     * Choices answered with a glyph, and only one of them at a time.
     *
     * Both halves of what a choice can now be told to do — `choiceMode: 'one'`
     * and a face on each — because a journal that holds neither leaves the
     * two paths through the answer row testable only by writing a question
     * first.
     */
    ask('Which meal was this?', '13:45', 'meal', {
      ...filed('Health', 'Food'),
      responseFormat: 'choice',
      responseFormats: ['choice'],
      options: ['Breakfast', 'Lunch', 'Dinner', 'Snack'],
      optionEmoji: { Breakfast: '☕', Lunch: '🥗', Dinner: '🍽️', Snack: '🍕' },
      // Exactly one is true of it, and a multi-select invites a record that
      // says breakfast and dinner at once.
      choiceMode: 'one',
    }),
    ask('Anything worth keeping from this morning?', '14:00', 'idea', filed('Work', 'Deep work')),
    ask('Who did you meet today?', '17:30', 'person', filed('Social', 'Networking')),
    ask('What did you eat this evening?', '20:15', 'meal', filed('Health', 'Food')),
    ask('How did the day land?', '21:00', 'emotion', { ...filed('Health', 'Energy'), withEmotion: true }),
    ask('Anything still open for tomorrow?', '21:30', 'task', filed('Work', 'Admin')),
    // Raised by a block rather than the clock — so `noClock`, which is the
    // flag the scheduler reads to keep it off its fallback hour.
    ask('How is the focus going?', '20:00', 'idea', {
      ...filed('Work', 'Deep work'), routineId: workday.id, noClock: true, blockAfter: 20,
    }),
    ask('Did you stop for lunch properly?', '20:00', 'emotion', {
      ...filed('Health', 'Energy'), routineId: workday.id, noClock: true,
    }),
    // Anchored: half an hour after the Lunch block, wherever that moves to.
    ask('What did you read today?', '13:30', 'idea', {
      ...filed('Learning', 'Reading'),
      anchor: { kind: 'break', ref: lunch.id, offset: 30 },
    }),
    ask('Did you train?', '18:00', 'task', { ...filed('Health', 'Movement'), days: [1, 3, 5] }),
    ask('Anything to sort at home this weekend?', '11:00', 'task', {
      ...filed('Personal', 'Home'), days: [0, 6],
    }),

    /**
     * A detailed question: a name, the sentence it opens with, and the
     * follow-ups its answer calls for.
     *
     * `question` is what the list is read by and `startQuestion` is what the
     * reader is actually shown — see `askText`. Seeded apart on purpose,
     * because a journal where the two are the same never proves which of them
     * a screen is printing.
     *
     * Fifteen minutes after each Workday block, so it also carries the other
     * half of what is worth testing: Deep work is a stretch that runs to half
     * twelve, and this lands at 12:45 rather than at a quarter past nine.
     */
    ask('Work reflection', '20:00', 'idea', {
      ...filed('Work', 'Deep work'),
      routineId: workday.id,
      noClock: true,
      blockAfter: 15,
      flowMode: 'flow',
      startQuestion: 'How was your work today?',
      responseFormat: 'yesno',
      responseFormats: ['yesno'],
      flowSteps: [
        { id: uuid(), question: 'What did you get done?', condition: 'always', responseFormat: 'text' },
        { id: uuid(), question: 'What made it go well?', condition: 'if_yes', responseFormat: 'text' },
        { id: uuid(), question: 'Was it worth the hours?', condition: 'if_yes', responseFormat: 'yesno' },
        { id: uuid(), question: 'What got in the way?', condition: 'if_no', responseFormat: 'text' },
        { id: uuid(), question: 'How drained are you?', condition: 'if_no', responseFormat: 'rating' },
      ],
    }),

    /**
     * The other kind of branch: one lane per choice rather than per side of a
     * yes. The formats a flow can be rooted on are exactly these two, and a
     * journal holding only one of them tests half the builder.
     */
    ask('Evening check', '21:45', 'emotion', {
      ...filed('Health', 'Energy'),
      flowMode: 'flow',
      startQuestion: 'How did the evening go?',
      responseFormat: 'choice',
      responseFormats: ['choice'],
      options: ['Restful', 'Busy', 'Wasted'],
      // A glyph per choice, and one of them left plain — the check-in has to
      // draw both kinds side by side without the bare one looking broken.
      optionEmoji: { Restful: '🧘', Busy: '🏃' },
      flowSteps: [
        { id: uuid(), question: 'Anything worth repeating?', condition: 'always', responseFormat: 'text' },
        { id: uuid(), question: 'What did you do with it?', condition: 'Restful', responseFormat: 'text' },
        { id: uuid(), question: 'What ate the time?', condition: 'Busy', responseFormat: 'text' },
        { id: uuid(), question: 'What would you rather have done?', condition: 'Wasted', responseFormat: 'text' },
      ],
    }),

    /**
     * A detailed question written before the name and the sentence were told
     * apart: no `startQuestion`, so `askText` falls back to the name. Every
     * journal that predates the split looks like this, and it has to keep
     * asking something rather than arriving blank.
     */
    ask('What did you learn today?', '21:15', 'idea', {
      ...filed('Learning', 'Courses'),
      flowMode: 'flow',
      responseFormat: 'yesno',
      responseFormats: ['yesno'],
      flowSteps: [
        { id: uuid(), question: 'Where will you use it?', condition: 'if_yes', responseFormat: 'text' },
      ],
    }),

    /**
     * The day between breakfast and dinner, asked on the clock.
     *
     * A seeded journal is opened at whatever hour somebody tries it, and the
     * list of what the day still owes is the first thing that had little in it
     * before lunch — three questions from dawn to one o'clock. These fill the
     * gaps, so there are missed questions to answer late at any hour (see the
     * check-in's "When was this?"), and they cover the answer shapes the rest
     * of the list leaves out: a Yes or a No with its own follow-up, a rating,
     * the energy scale on its own, and a choice with a follow-up per choice.
     */
    ask('Did you take your vitamins?', '08:00', 'idea', {
      ...filed('Health'),
      responseFormat: 'yesno',
      responseFormats: ['yesno'],
      followUpNo: 'What got in the way?',
    }),
    ask('What did you snack on this morning?', '10:30', 'meal', filed('Health', 'Food')),
    ask('How is your energy right now?', '11:00', 'idea', {
      ...filed('Health', 'Energy'),
      responseFormat: 'energy',
      responseFormats: ['energy'],
    }),
    ask('Did you get outside today?', '12:00', 'idea', {
      ...filed('Health', 'Movement'),
      responseFormat: 'yesno',
      responseFormats: ['yesno'],
      followUpYes: 'Where did you go?',
      followUpNo: 'What kept you in?',
    }),
    ask('How productive was the morning?', '12:15', 'idea', {
      ...filed('Work', 'Deep work'),
      responseFormat: 'rating',
      responseFormats: ['rating'],
    }),
    ask('Who did you talk to over lunch?', '14:15', 'person', filed('Social', 'Friends')),
    ask('Did you take a proper break this afternoon?', '15:30', 'idea', {
      ...filed('Health', 'Energy'),
      responseFormat: 'yesno',
      responseFormats: ['yesno'],
      followUpNo: 'What would have made room for one?',
    }),
    ask('What did you snack on this afternoon?', '16:00', 'meal', filed('Health', 'Food')),
    ask('What did you spend money on today?', '19:00', 'idea', {
      ...filed('Personal', 'Money'),
      responseFormat: 'choice',
      responseFormats: ['choice'],
      options: ['Food', 'Travel', 'Home', 'Something else'],
      followUpMap: { 'Something else': 'What was it?' },
    }),

    /**
     * Late the moment the sample is loaded, whatever the hour.
     *
     * Every question above keeps a fixed hour, so a sample loaded before
     * breakfast owed nothing yet: "Still unanswered" was empty, no point on the
     * rail was missed, and "When was this?" could not be tried. These are set
     * behind the minute the journal was made — twenty minutes, an hour and a
     * half, three hours — held at midnight rather than wrapping into
     * yesterday, so a fresh sample always has late questions to answer, and
     * the oldest is usually far enough behind to read as overdue.
     */
    ask('How was your day?', ago(20), 'emotion', { ...filed('Health', 'Energy'), withEmotion: true }),
    ask('What did you have for your last meal?', ago(90), 'meal', filed('Health', 'Food')),
    ask('What did you get done in the last few hours?', ago(180), 'idea', filed('Work', 'Deep work')),
  ];

  /**
   * What each block and trigger asks, by the question's own words.
   *
   * These were positions in the array above — `asks[10]`, `asks[13]` — which
   * is a reference that stays valid and stops being true the moment a question
   * is inserted anywhere before it. One was: adding a question in the middle
   * of the list silently moved "How is the focus going?" off the block it
   * belonged to and onto Lunch, and every check still passed, because the ids
   * were real ids pointing at real questions. Just not the right ones.
   */
  const asking = (question: string): string => {
    const found = asks.find((a) => a.question === question);
    if (!found) throw new Error(`seed: no question named ${question}`);
    return found.id;
  };

  deepWork.askIds = [asking('How is the focus going?'), asking('Work reflection')];
  lunch.askIds = [asking('Did you stop for lunch properly?')];
  wrapUp.askIds = [asking('Work reflection')];

  // ── triggers ────────────────────────────────────────────────────────
  const triggers: Trigger[] = [
    {
      id: uuid(), label: 'At the office', enabled: true, routineId: workday.id,
      when: { kind: 'place', placeId: places[0].id, on: 'arrive', after: 20 },
      askIds: [asking('What has to move today?')], tagIds: [tagId('Work')!],
    },
    {
      id: uuid(), label: 'Leaving the gym', enabled: true,
      when: { kind: 'place', placeId: places[1].id, on: 'leave', after: 5 },
      askIds: [asking('Did you train?')], tagIds: [tagId('Movement')!],
    },
    {
      id: uuid(), label: 'Midweek review', enabled: true, days: [3],
      when: { kind: 'time', time: '16:00' }, askIds: [asking('Anything worth keeping from this morning?')],
    },
    {
      id: uuid(), label: 'Sunday reset', enabled: false, days: [0],
      when: { kind: 'time', time: '18:00' }, askIds: [asking('Anything to sort at home this weekend?')],
    },
    // In the routine that holds triggers and nothing else — see `loose`.
    {
      id: uuid(), label: 'At 09:00', enabled: true, routineId: loose.id,
      when: { kind: 'time', time: '09:00' }, askIds: [asking('What has to move today?')],
    },
    {
      id: uuid(), label: 'Before bed', enabled: false, routineId: loose.id,
      when: { kind: 'time', time: '22:30' }, askIds: [asking('How did the day land?')],
    },
  ];

  const templates: Template[] = [
      {
        id: uuid(),
        label: 'Meeting',
        tagIds: [tagId('Work')!, tagId('Meetings')!],
        questions: [
          'What was the meeting about?',
          'Who was it with?',
          'What did you decide?',
          'What are you doing next?',
        ],
      },
      {
        id: uuid(),
        label: 'Idea',
        tagIds: [tagId('Work')!, tagId('Planning')!],
        questions: ['What is the idea?', 'What is it for?', 'What would you have to do first?'],
      },
    ];
  return { tags, asks, routines, places, triggers, templates, breaks: { ...DEFAULT_BREAKS, enabled: true, slots } };
}
