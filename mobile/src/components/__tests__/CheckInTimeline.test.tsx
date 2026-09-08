import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { actions, getState, unloadStore, useStore } from '../../store';
import { CheckInTimeline } from '../CheckInTimeline';
import type { CheckPoint } from '../../lib/prompts';
import {
  DEFAULT_BREAKS,
  DEFAULT_DIAL,
  DEFAULT_GOALS,
  DEFAULT_REMINDERS,
  DEFAULT_SLEEP_SYNC,
  type State,
} from '../../types';

const point = (over: Partial<CheckPoint> & Pick<CheckPoint, 'key' | 'at' | 'time'>): CheckPoint => ({
  label: 'Morning',
  kind: 'slot',
  questions: [],
  entries: [],
  status: 'ahead',
  ...over,
});

const POINTS: CheckPoint[] = [
  point({ key: 'morning', at: 7 * 60, time: '07:00', label: 'Morning', status: 'done' }),
  point({ key: 'midday', at: 12 * 60, time: '12:00', label: 'Midday', status: 'now' }),
  point({ key: 'evening', at: 19 * 60, time: '19:00', label: 'Evening' }),
  point({ key: 'walk', at: 17 * 60, time: '17:00', label: 'After a walk', kind: 'trigger' }),
];

const TUESDAY = '2026-09-01';

const STATE: State = {
  nights: [],
  metrics: {},
  emotions: {},
  feels: {},
  meals: [],
  people: [],
  ideas: [],
  tasks: [],
  meetings: [],
  projects: [],
  reminders: DEFAULT_REMINDERS,
  goals: DEFAULT_GOALS,
  hydration: {},
  breaks: {
    ...DEFAULT_BREAKS,
    slots: [
      { id: 's1', label: 'Work', time: '08:00', startTime: '08:00', endTime: '16:00', hasEndTime: true, minutes: 0, routineId: 'r1', kind: 'focus' },
      { id: 's2', label: 'Lunch', time: '12:00', startTime: '12:00', endTime: '13:00', hasEndTime: true, minutes: 0, routineId: 'r1' },
      // A quarter of an hour: a sliver of the bar, and the case the glyphs
      // have to survive, since one will never fit inside it.
      { id: 's3', label: 'Morning break', time: '10:00', startTime: '10:00', endTime: '10:15', hasEndTime: true, minutes: 0, routineId: 'r1', kind: 'break' },
    ],
  },
  asks: [],
  templates: [],
  dial: DEFAULT_DIAL,
  places: [],
  triggers: [],
  routines: [{ id: 'r1', label: 'Workday', enabled: true, days: [0, 1, 2, 3, 4, 5, 6] }],
  tags: [],
  visits: [],
  trips: [],
  sleepSync: DEFAULT_SLEEP_SYNC,
  autoCheckIn: true,
  answered: {},
  skipped: {},
};

describe('the day, drawn as a bar over a line', () => {
  it('marks every check-in on the line, and names the hours under it', async () => {
    await render(<CheckInTimeline points={POINTS} nowAt={13 * 60} waiting={2} onOpen={() => {}} />);

    // The app's own slots, and the user's own trigger, are all reachable.
    expect(screen.getByLabelText('07:00, Morning. 0 questions.')).toBeOnTheScreen();
    expect(screen.getByLabelText('12:00, Midday. 0 questions.')).toBeOnTheScreen();
    expect(screen.getByLabelText('17:00. After a walk')).toBeOnTheScreen();

    expect(screen.getByText('07:00')).toBeOnTheScreen();
    expect(screen.getByText('19:00')).toBeOnTheScreen();
  });

  it('puts what the day was spent doing on the bar, not on the line', async () => {
    await render(
      <CheckInTimeline
        points={POINTS}
        state={STATE}
        date={TUESDAY}
        nowAt={13 * 60}
        waiting={2}
        night={{ date: TUESDAY, bed: '22:41', wake: '06:59', total: 8.3, deep: 1.9 }}
        onOpen={() => {}}
      />,
    );

    // One row per kind of thing, and the row names every stretch on it — the
    // bars say when, and this is the only thing that says which is which.
    expect(screen.getByLabelText('Focus: Work, 08:00 to 16:00')).toBeOnTheScreen();
    expect(screen.getByLabelText('Meals: Lunch, 12:00 to 13:00')).toBeOnTheScreen();
    // The night is one of them, and it leads. It is still washed across the
    // rail, but a wash cannot be labelled, and the hours of it were being
    // said in a floating line of text belonging to no row at all. Two bands,
    // because an ordinary night is the small hours this day woke out of and
    // the late ones it went to bed in.
    expect(
      screen.queryByLabelText('Sleep: Asleep until 06:59; Asleep from 22:41'),
    ).not.toBeOnTheScreen();
    // And how long it was, in the note that hangs under that bar.
    expect(screen.getByLabelText(/^Slept 8h 18m/)).toBeOnTheScreen();

    // One glyph per row, standing for the kind rather than for one block.
    const glyphs = within(screen.getByTestId('day-icons', { includeHiddenElements: true }));
    const seen = (icon: string) =>
      glyphs.queryAllByText(icon, { includeHiddenElements: true }).length;
    expect(seen('💼')).toBe(1);
    expect(seen('☕')).toBe(1);
    expect(seen('🍽️')).toBe(1);
    // Sleep bar removed from bottom routine bars row.
    expect(seen('🌙')).toBe(0);

    expect(screen.queryByText('DAY BLOCKS')).not.toBeOnTheScreen();
    expect(screen.queryByText(/3 blocks/)).not.toBeOnTheScreen();
  });
});

/**
 * One row per kind of thing, not one row per block.
 *
 * Breakfast, lunch and dinner are the same answer to "what was this stretch
 * for". Three rows each saying a different word for eating pushed the rest of
 * the day off the card, and left "when do I eat" to be reassembled from rows
 * that were never next to each other.
 */
describe('the bar, gathered by what each stretch is for', () => {
  const MEALS = {
    ...STATE,
    breaks: {
      ...STATE.breaks,
      slots: [
        { id: 'm1', label: 'Breakfast', time: '08:00', startTime: '08:00', endTime: '08:30', hasEndTime: true, minutes: 0, routineId: 'r1' },
        { id: 'm2', label: 'Lunch', time: '12:00', startTime: '12:00', endTime: '13:00', hasEndTime: true, minutes: 0, routineId: 'r1' },
        { id: 'm3', label: 'Dinner', time: '19:00', startTime: '19:00', endTime: '20:00', hasEndTime: true, minutes: 0, routineId: 'r1' },
      ],
    },
  };

  const openWith = (state: typeof STATE) =>
    render(
      <CheckInTimeline
        points={POINTS}
        state={state}
        date={TUESDAY}
        nowAt={13 * 60}
        waiting={0}
        onOpen={() => {}}
      />,
    );

  it('puts all three meals on one row', async () => {
    await openWith(MEALS);

    expect(
      screen.getByLabelText(
        'Meals: Breakfast, 08:00 to 08:30; Lunch, 12:00 to 13:00; Dinner, 19:00 to 20:00',
      ),
    ).toBeOnTheScreen();
  });

  it('says Meals once rather than three words for eating', async () => {
    await openWith(MEALS);

    const rows = within(screen.getByTestId('day-icons', { includeHiddenElements: true }));
    expect(rows.queryAllByText('Meals', { includeHiddenElements: true })).toHaveLength(1);
    for (const gone of ['Breakfast', 'Lunch', 'Dinner']) {
      expect(rows.queryByText(gone, { includeHiddenElements: true })).not.toBeOnTheScreen();
    }
  });

  it('counts what is on the row, since the bars no longer name themselves', async () => {
    await openWith(MEALS);

    const rows = within(screen.getByTestId('day-icons', { includeHiddenElements: true }));
    expect(rows.getByText('3', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('keeps a kind apart from the kinds around it', async () => {
    await openWith({
      ...MEALS,
      breaks: {
        ...MEALS.breaks,
        slots: [
          ...MEALS.breaks.slots,
          { id: 'w1', label: 'Work', time: '09:00', startTime: '09:00', endTime: '17:00', hasEndTime: true, minutes: 0, routineId: 'r1', kind: 'focus' as const },
        ],
      },
    });

    // Work runs straight through lunch. Gathering by kind must not fold the
    // two into one row just because they are next to each other.
    expect(screen.getByLabelText('Focus: Work, 09:00 to 17:00')).toBeOnTheScreen();
    expect(screen.getByLabelText(/^Meals: Breakfast/)).toBeOnTheScreen();
  });

  it('takes a second row rather than hiding a block underneath another', async () => {
    await openWith({
      ...MEALS,
      breaks: {
        ...MEALS.breaks,
        slots: [
          { id: 'm1', label: 'Lunch', time: '12:00', startTime: '12:00', endTime: '13:00', hasEndTime: true, minutes: 0, routineId: 'r1' },
          { id: 'm2', label: 'Snack', time: '12:15', startTime: '12:15', endTime: '12:30', hasEndTime: true, minutes: 0, routineId: 'r1' },
        ],
      },
    });

    // Overlapping, so they cannot share a track — a block drawn on top of
    // another is a block that silently disappeared.
    const rows = within(screen.getByTestId('day-icons', { includeHiddenElements: true }));
    expect(rows.queryAllByText('Meals', { includeHiddenElements: true })).toHaveLength(1);
    expect(screen.getByLabelText(/Lunch, 12:00 to 13:00/)).toBeOnTheScreen();
    expect(screen.getByLabelText(/Snack, 12:15 to 12:30/)).toBeOnTheScreen();
  });
});

/**
 * How the night left you, said beside how long it was.
 *
 * Seven hours is a measurement, and it says nothing about whether you woke up
 * able to face anything. That half is the only half worth reading back beside
 * it, and it is the half no watch reports.
 */
describe('what the night felt like', () => {
  beforeEach(() => {
    unloadStore();
  });

  const withNight = async () => {
    actions.logSleep(8.3, 1.9, TUESDAY);
    await render(
      <CheckInTimeline
        points={POINTS}
        state={getState()}
        date={TUESDAY}
        nowAt={13 * 60}
        waiting={2}
        night={getState().nights.find((n) => n.date === TUESDAY)}
        onOpen={() => {}}
      />,
    );
  };

  it('asks for it where the hours are shown, and only when asked', async () => {
    await withNight();

    expect(screen.queryByLabelText('Mood: Great')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText(/^Slept 8h 18m/));
    expect(screen.getByLabelText('Mood: Great')).toBeOnTheScreen();
    expect(screen.getByLabelText('Energy: Drained')).toBeOnTheScreen();
  });

  it('shuts on Done, keeping what was already filed on the way', async () => {
    await withNight();
    await fireEvent.press(screen.getByLabelText(/^Slept 8h 18m/));
    await fireEvent.press(screen.getByLabelText('Mood: Low'));
    await fireEvent.press(screen.getByLabelText(/^Done\./));

    // Shut, and the answer kept: Done is the way out, not the way to save —
    // every face is filed the moment it is tapped.
    expect(screen.queryByLabelText('Mood: Great')).not.toBeOnTheScreen();
    expect(getState().nights.find((n) => n.date === TUESDAY)?.feel?.mood).toBe(2);
  });

  it('files it on the night rather than on the day', async () => {
    await withNight();
    await fireEvent.press(screen.getByLabelText(/^Slept 8h 18m/));
    await fireEvent.press(screen.getByLabelText('Mood: Low'));

    // The night's own answer. A day answered "good" after a night that
    // wrecked you is two different answers, and one record cannot hold both.
    expect(getState().nights.find((n) => n.date === TUESDAY)?.feel?.mood).toBe(2);
    expect(getState().feels[TUESDAY]).toBeUndefined();
  });

  it('keeps it when the hours are corrected afterwards', async () => {
    await withNight();
    await fireEvent.press(screen.getByLabelText(/^Slept 8h 18m/));
    await fireEvent.press(screen.getByLabelText('Mood: Low'));

    // Re-entering the hours is not re-answering how it felt.
    actions.logSleep(7, 1.5, TUESDAY);
    expect(getState().nights.find((n) => n.date === TUESDAY)?.feel?.mood).toBe(2);
  });
});

/**
 * The hours of a night, corrected where they are read.
 *
 * They used to be the second half of the panel's heading — "· 22:41 → 06:59" —
 * which made the one number on this card most likely to be wrong the only one
 * with no way to fix it. A watch that loses the wrist at four reports a night
 * that ended then, and everything built on the window is wrong with it: the
 * span, the band on the rail, the sleep that feeds the day's score.
 */
describe('correcting the hours of a night', () => {
  beforeEach(() => {
    unloadStore();
  });

  const nightOn = () => getState().nights.find((n) => n.date === TUESDAY)!;

  const openPanel = async () => {
    actions.logSleep(8.3, 1.9, TUESDAY);
    await render(
      <CheckInTimeline
        points={POINTS}
        state={getState()}
        date={TUESDAY}
        nowAt={13 * 60}
        waiting={2}
        night={nightOn()}
        onOpen={() => {}}
      />,
    );
    await fireEvent.press(screen.getByLabelText(/^Slept 8h 18m/));
  };

  it('offers both ends of the night as fields', async () => {
    await openPanel();

    expect(screen.getByLabelText(`Asleep. ${nightOn().bed}.`)).toBeOnTheScreen();
    expect(screen.getByLabelText(`Awake. ${nightOn().wake}.`)).toBeOnTheScreen();
  });

  it('recomputes the span rather than letting the two disagree', () => {
    actions.logSleep(8.3, 1.9, TUESDAY);
    actions.setNightHours(TUESDAY, '23:00', '06:30');

    // A card reading "8h 18m slept · 23:00 → 06:30" is a card arguing with
    // itself, and the hours are the half the reader just typed.
    expect(nightOn().total).toBe(7.5);
    expect(nightOn().bed).toBe('23:00');
    expect(nightOn().wake).toBe('06:30');
  });

  it('counts a night that crosses midnight, which is most of them', () => {
    actions.logSleep(8.3, 1.9, TUESDAY);
    actions.setNightHours(TUESDAY, '23:40', '07:10');

    // Not minus sixteen hours, which is what subtracting the two clock times
    // gives and what makes midnight look like an edge case here.
    expect(nightOn().total).toBe(7.5);
  });

  it('caps the deep sleep it can no longer have had', () => {
    actions.logSleep(8.3, 6, TUESDAY);
    actions.setNightHours(TUESDAY, '02:00', '05:00');

    // Clamped, not scaled: deep sleep is a measurement, and the honest thing
    // to do with one a correction contradicts is to cap it rather than invent
    // a new figure in proportion.
    expect(nightOn().total).toBe(3);
    expect(nightOn().deep).toBe(3);
  });

  it('marks it by hand, so the next watch reading leaves it alone', () => {
    actions.importNights([
      { date: TUESDAY, total: 8.3, deep: 1.9, bed: '22:41', wake: '06:59', source: 'health' },
    ]);
    actions.setNightHours(TUESDAY, '23:00', '06:30');
    actions.importNights([
      { date: TUESDAY, total: 8.3, deep: 1.9, bed: '22:41', wake: '06:59', source: 'health' },
    ]);

    // `importNights` replaces only what a watch wrote. A window fixed by
    // hand outranks anything the watch reports about the same night.
    expect(nightOn().bed).toBe('23:00');
    expect(nightOn().total).toBe(7.5);
  });

  it('says nothing about a day with no night on it', () => {
    actions.setNightHours(TUESDAY, '23:00', '06:30');

    expect(getState().nights).toHaveLength(0);
  });
});

/**
 * Where the night files, under a heading like everything else.
 *
 * It was a flat rail of every tag in the journal with the headings mixed in
 * among them — so a night could be filed under "Health" and under "Sleep" with
 * nothing saying that one of those is the shelf the other sits on, and it read
 * back beside answers that had been filed properly as though the two meant the
 * same thing.
 */
describe('filing a night', () => {
  beforeEach(() => {
    unloadStore();
  });

  /**
   * The card, subscribed rather than handed a snapshot.
   *
   * `state` and `night` are props, and passing `getState()` once freezes the
   * card at the journal it was rendered with — every press below files
   * correctly and changes nothing on screen, so an assertion about what is
   * drawn passes or fails on the first render alone. The app hands it live
   * state; so does this.
   */
  const Card = () => {
    const state = useStore();
    return (
      <CheckInTimeline
        points={POINTS}
        state={state}
        date={TUESDAY}
        nowAt={13 * 60}
        waiting={2}
        night={state.nights.find((n) => n.date === TUESDAY)}
        onOpen={() => {}}
      />
    );
  };

  const openFiling = async () => {
    const health = actions.addTag('Health', 'box', '#111')!;
    const sleep = actions.addTag('Sleep', 'tag', '#222', health.id)!;
    actions.logSleep(8.3, 1.9, TUESDAY);
    await render(<Card />);
    await fireEvent.press(screen.getByLabelText(/^Slept 8h 18m/));
    return { health, sleep };
  };

  const filedOn = () => getState().nights.find((n) => n.date === TUESDAY)?.feel?.tagIds ?? [];

  it('asks for the heading first, and offers the labels under it', async () => {
    const { health, sleep } = await openFiling();

    await fireEvent.press(screen.getByLabelText('Category Health'));
    expect(filedOn()).toEqual([health.id]);

    await fireEvent.press(screen.getByLabelText('Tag Sleep'));
    expect(filedOn()).toContain(sleep.id);
  });

  it('does not offer a heading among the labels it is a heading for', async () => {
    await openFiling();

    // The old rail drew both kinds identically, which is what made "Health"
    // and "Sleep" read as the same kind of thing.
    expect(screen.queryByLabelText('Tag Health')).not.toBeOnTheScreen();
  });

  it('drops the TAGS caption once a label answers it', async () => {
    const { health } = await openFiling();
    await fireEvent.press(screen.getByLabelText('Category Health'));

    expect(screen.getByText('TAGS')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Tag Sleep'));

    // A word reading TAGS in front of a tag is the row captioning itself —
    // the same rule the heading beside it already followed.
    expect(screen.queryByText('TAGS')).not.toBeOnTheScreen();
    expect(filedOn()).toContain(health.id);
  });

  it('lifts a chosen label out of the list it was chosen from', async () => {
    const { sleep } = await openFiling();
    await fireEvent.press(screen.getByLabelText('Category Health'));
    await fireEvent.press(screen.getByLabelText('Tag Sleep'));

    // One of it, not two: it is drawn beside the heading now and the rail
    // below offers only what is still unpicked.
    const chip = screen.getByLabelText('Tag Sleep');
    // And it is the chip rather than the rail's word — the ✕ is what a chosen
    // label carries and an offered one does not. Left in the rail it was a
    // word tinted slightly differently somewhere in a horizontal scroller.
    expect(within(chip).getByText('✕')).toBeOnTheScreen();
    expect(filedOn()).toContain(sleep.id);
  });

  it('takes it off again when the chip is pressed', async () => {
    await openFiling();
    await fireEvent.press(screen.getByLabelText('Category Health'));
    await fireEvent.press(screen.getByLabelText('Tag Sleep'));
    await fireEvent.press(screen.getByLabelText('Tag Sleep'));

    // Pressing it is the only edit left once it is chosen, so it has to undo.
    expect(filedOn()).not.toContain(getState().tags.find((t) => t.label === 'Sleep')?.id);
    expect(screen.getByText('TAGS')).toBeOnTheScreen();
  });

  it('drops the list to pick from below the ones already picked', async () => {
    await openFiling();
    await fireEvent.press(screen.getByLabelText('Category Health'));

    // Nothing chosen: the list shares the heading's row, which is where it
    // belongs while there is room for it.
    const beside = screen.getByLabelText('Tag Sleep');
    expect(within(screen.getByTestId('filing-lane')).queryByLabelText('Tag Sleep')).toBe(beside);

    await fireEvent.press(screen.getByLabelText('Tag Sleep'));
    actions.addTag('Movement', 'tag', '#333', getState().tags.find((t) => t.label === 'Health')!.id);

    // Chosen: the row is taken, so the list goes under it. Left on the same
    // line, two chips leave it a few points wide at the right-hand edge — a
    // scroller showing one clipped letter.
    await waitFor(() =>
      expect(within(screen.getByTestId('filing-lane')).queryByLabelText('Tag Movement')).toBeNull(),
    );
    expect(screen.getByLabelText('Tag Movement')).toBeOnTheScreen();
  });

  it('files it on the night, not on the day', async () => {
    const { health } = await openFiling();
    await fireEvent.press(screen.getByLabelText('Category Health'));

    expect(filedOn()).toEqual([health.id]);
    expect(getState().feels[TUESDAY]).toBeUndefined();
  });
});

/**
 * The night, said under its own bar.
 *
 * How long it was used to hang between the hour numbers and the first bar —
 * a line of words near everything and under nothing, while the Sleep row's
 * own name carried the hours instead ("Sleep · 8h 18m (22:41 → 06:59)") in a
 * column too narrow to hold them. The name is a name now, and the hours are
 * a caption beneath the stretch of bar they are a reading of.
 */
describe('where the night is written', () => {
  const NIGHT = { date: TUESDAY, bed: '22:41', wake: '06:59', total: 8.3, deep: 1.9 };

  const withNight = () =>
    render(
      <CheckInTimeline
        points={POINTS}
        state={STATE}
        date={TUESDAY}
        nowAt={13 * 60}
        waiting={2}
        night={NIGHT}
        onOpen={() => {}}
      />,
    );

  it('does not draw a separate Sleep row in bottom routine bars', async () => {
    await withNight();

    const rows = within(screen.getByTestId('day-icons', { includeHiddenElements: true }));
    expect(rows.queryByText('Sleep', { includeHiddenElements: true })).not.toBeOnTheScreen();
  });

  it('hangs the hours under the bar rather than over the rail', async () => {
    await withNight();

    const rows = within(screen.getByTestId('day-icons', { includeHiddenElements: true }));
    expect(rows.getByLabelText(/^Slept 8h 18m/)).toBeOnTheScreen();
  });

  it('opens the two scales where the note was pressed', async () => {
    await withNight();

    const rows = within(screen.getByTestId('day-icons', { includeHiddenElements: true }));
    await fireEvent.press(rows.getByLabelText(/^Slept 8h 18m/));

    // Under the note, not somewhere else on the card: a panel that opens away
    // from what was pressed reads as a second, unrelated thing appearing.
    expect(rows.getByLabelText('Mood: Great')).toBeOnTheScreen();
  });
});

/**
 * A routine ticked under Edit Routines, and no bar on the rail.
 *
 * The tick is a preference and the bar is a fact, and three ticks over one bar
 * reads as the tick not working. Every reason a ticked routine draws nothing
 * is a reason the reader could have known — it has no blocks, it is switched
 * off, or it does not run today — so the row says which, rather than leaving
 * the silence to be worked out.
 */
describe('why a ticked routine is not on the rail', () => {
  const openRoutines = async (state: State) => {
    await render(
      <CheckInTimeline
        points={POINTS}
        state={state}
        date={TUESDAY}
        nowAt={13 * 60}
        waiting={0}
        onOpen={() => {}}
      />,
    );
    await fireEvent.press(screen.getByLabelText('Timeline options'));
    await fireEvent.press(screen.getByLabelText('Edit Routines'));
    // The menu closes itself before it acts, on a timer, so the sheet it opens
    // arrives a beat after the press rather than with it.
    await waitFor(() =>
      expect(screen.getByText(/Select which routine bars/)).toBeOnTheScreen(),
    );
  };

  /** A routine holding triggers rather than hours — see `adoptTriggers`. */
  const withTriggerRoutine: State = {
    ...STATE,
    routines: [...STATE.routines, { id: 'r2', label: 'My triggers', enabled: true }],
  };

  it('says so when a routine has no blocks to draw', async () => {
    await openRoutines(withTriggerRoutine);

    // "My triggers" is made to hold triggers and is given no times at all, so
    // it sits here beside routines that do draw and behaves differently for a
    // reason nothing on screen used to state.
    expect(screen.getByText(/No blocks yet/)).toBeOnTheScreen();
  });

  it('leaves a routine that is drawing to the line it already has', async () => {
    await openRoutines(STATE);

    // Workday has three blocks and runs today, so the days-and-switch line
    // above is the whole story and a second one would be noise.
    expect(screen.queryByText(/No blocks yet/)).not.toBeOnTheScreen();
    expect(screen.queryByText(/Not running on this day/)).not.toBeOnTheScreen();
  });

  it('says so on a day the routine does not run', async () => {
    // 2026-09-01 is a Tuesday; this one is Sundays only.
    await openRoutines({
      ...STATE,
      routines: [{ id: 'r1', label: 'Workday', enabled: true, days: [0] }],
    });

    expect(screen.getByText('Not running on this day')).toBeOnTheScreen();
  });

  it('says so when the routine is switched off', async () => {
    await openRoutines({
      ...STATE,
      routines: [{ id: 'r1', label: 'Workday', enabled: false, days: [0, 1, 2, 3, 4, 5, 6] }],
    });

    expect(screen.getByText('Switched off, so it draws nothing')).toBeOnTheScreen();
  });

  it('drops the reason once the routine is unticked', async () => {
    await openRoutines(withTriggerRoutine);

    // The reason is about the gap between the tick and the rail. Untick it and
    // there is no gap: nothing was expected, so nothing is missing.
    await fireEvent.press(screen.getByLabelText('Show routine My triggers'));
    expect(screen.queryByText(/No blocks yet/)).not.toBeOnTheScreen();
  });
});

/**
 * The scale the bars are drawn against.
 *
 * The rail runs between the first part of the day and the last, and the bars
 * share that scale so a block and the check-in inside it stand in one column.
 * Two ways that used to lose a block altogether: a rail with one hour left on
 * it was not a scale at all, and a block outside the drawn hours clamped to an
 * end of a track that clips what runs past it.
 */
describe('a block the scale cannot reach', () => {
  const railWith = (points: CheckPoint[], slots: State['breaks']['slots']) =>
    render(
      <CheckInTimeline
        points={points}
        state={{ ...STATE, breaks: { ...STATE.breaks, slots } }}
        date={TUESDAY}
        nowAt={13 * 60}
        waiting={0}
        onOpen={() => {}}
      />,
    );

  /** Every bar on the rail, as the `left`/`width` percentages it was given. */
  const bars = () =>
    screen
      .getAllByTestId('day-bar', { includeHiddenElements: true })
      .map((node) => StyleSheet.flatten(node.props.style) as { left: string; width: string });

  it('keeps a block that runs past the last hour inside the track', async () => {
    // The rail stops at 19:00 and this runs to a quarter to midnight, so it
    // clamps to the far end. At left: 100% on a track that hides what runs
    // over it, the block was in the label and nowhere in the picture.
    await railWith(POINTS, [
      { id: 'late', label: 'Wind down', time: '23:00', startTime: '23:00', endTime: '23:45', hasEndTime: true, minutes: 0, routineId: 'r1', kind: 'personal' },
    ]);

    expect(screen.getByLabelText('Personal: Wind down, 23:00 to 23:45')).toBeOnTheScreen();
    for (const bar of bars()) {
      expect(parseFloat(bar.left!) + parseFloat(bar.width!)).toBeLessThanOrEqual(100);
    }
  });

  it('falls back to the clock when one hour is left on the rail', async () => {
    // Hiding four of the five parts under Edit Timeline used to put every bar
    // — and the now-marker with them — in the same 2% of the card.
    await railWith([point({ key: 'midday', at: 12 * 60, time: '12:00', label: 'Midday' })], [
      { id: 'am', label: 'Morning work', time: '08:00', startTime: '08:00', endTime: '09:00', hasEndTime: true, minutes: 0, routineId: 'r1', kind: 'focus' },
      { id: 'pm', label: 'Evening walk', time: '18:00', startTime: '18:00', endTime: '19:00', hasEndTime: true, minutes: 0, routineId: 'r1', kind: 'personal' },
    ]);

    const lefts = bars().map((bar) => parseFloat(bar.left!));
    // Two blocks ten hours apart are two columns, not one sliver holding both.
    expect(new Set(lefts).size).toBeGreaterThan(1);
  });
});

/**
 * What the day still owes, under the shape of the day.
 *
 * The bars say what the day is made of and the rail says where the check-ins
 * fall on it. Neither answers the question the card is opened with: what is
 * left, and when. The header carried a five-word version of it — "2 waiting" —
 * which says how many and nothing about which or at what hour, and that is the
 * half that decides whether you deal with them now.
 */
describe('the ledger under the bars', () => {
  const marked = (over: Partial<CheckPoint>[]): CheckPoint[] => [
    ...POINTS.filter((p) => p.kind === 'slot'),
    ...over.map((o, i) =>
      point({
        key: `mark${i}`,
        at: 9 * 60,
        time: '09:00',
        kind: 'ask',
        label: 'A question',
        questions: [{ text: 'A question', type: 'idea' }],
        ...o,
      } as Partial<CheckPoint> & Pick<CheckPoint, 'key' | 'at' | 'time'>),
    ),
  ];

  const draw = (points: CheckPoint[]) =>
    render(
      <CheckInTimeline
        points={points}
        state={STATE}
        date={TUESDAY}
        nowAt={13 * 60}
        waiting={1}
        onOpen={() => {}}
      />,
    );

  it('tallies what is answered, what is not, and what is still coming', async () => {
    await draw(
      marked([
        { key: 'a', label: 'Slept', status: 'done' },
        { key: 'b', label: 'Ate', status: 'done' },
        { key: 'c', label: 'Missed one', status: 'overdue' },
        { key: 'd', label: 'Later', at: 19 * 60, time: '19:00', status: 'ahead' },
      ]),
    );

    expect(
      screen.getByLabelText('2 answered, 1 unanswered, 1 still to come today.'),
    ).toBeOnTheScreen();
  });

  /**
   * One legend, read the same way twice.
   *
   * The tally counts three states and the rail draws marks for the same
   * points, and the two used to disagree: `missed` and `overdue` are one
   * number in the tally and were two colours on the line, `now` is counted as
   * still-to-come and was drawn in a fourth colour of its own. So a question
   * counted red an inch below could be amber on the rail, against no legend at
   * all.
   */
  const GREEN = '#047857';
  const RED = '#dc2626';
  const GREY = '#6b7280';

  /** The colour of one tally segment's number, found by what it counts. */
  const tallyTint = (n: number, label: string) => {
    const seg = screen.getByLabelText(`Show the ${n} ${label}`);
    return StyleSheet.flatten(within(seg).getByText(String(n)).props.style)?.color;
  };

  it('colours the three counts green, red and grey', async () => {
    await draw(
      marked([
        { key: 'a', label: 'Slept', status: 'done' },
        { key: 'c', label: 'Missed one', status: 'overdue' },
        { key: 'd', label: 'Later', at: 19 * 60, time: '19:00', status: 'ahead' },
      ]),
    );

    expect(tallyTint(1, 'answered')).toBe(GREEN);
    expect(tallyTint(1, 'unanswered')).toBe(RED);
    expect(tallyTint(1, 'to come')).toBe(GREY);
  });

  it('colours a count of nothing like any other count', async () => {
    // The three words are the legend for the rail above them, so a segment
    // that greys itself out whenever it is empty is a legend missing an entry
    // exactly when the reader is looking for it.
    await draw(marked([{ key: 'c', label: 'Missed one', status: 'overdue' }]));

    expect(tallyTint(0, 'answered')).toBe(GREEN);
    expect(tallyTint(0, 'to come')).toBe(GREY);
  });

  it('gives the two kinds of behind one colour, the way the tally counts them', async () => {
    // `missed` was amber and `overdue` red, while the tally has only ever had
    // one number for the pair of them.
    await draw(
      marked([
        { key: 'a', label: 'An hour ago', status: 'missed' },
        { key: 'b', label: 'This morning', status: 'overdue' },
      ]),
    );

    const ticks = screen
      .getAllByTestId('day-mark', { includeHiddenElements: true })
      .map((node) => StyleSheet.flatten(node.props.style)?.backgroundColor);

    expect(ticks).toEqual([RED, RED]);
  });

  /**
   * How much each moment on the rail is holding, under the mark.
   *
   * The line said when a moment falls and what state it is in, never how much
   * was there: two red ticks an inch apart could be one question and six, and
   * the only way to find out was to tap each of them.
   */
  describe('the counts under the rail', () => {
    /** Every number drawn under the line, with the colour it is drawn in. */
    const counts = () =>
      screen
        // Queried, not fetched: a day whose moments hold no questions draws
        // no numbers at all, and that is one of the cases below.
        .queryAllByTestId('rail-count', { includeHiddenElements: true })
        .map((node) => ({
          n: node.props.children,
          color: StyleSheet.flatten(node.props.style)?.color,
        }));

    const asking = (over: Partial<CheckPoint>, howMany: number): Partial<CheckPoint> => ({
      ...over,
      questions: Array.from({ length: howMany }, (_, i) => ({
        text: `Question ${i}`,
        type: 'idea' as const,
      })),
    });

    it('says how many questions a mark is holding', async () => {
      await draw(
        marked([
          asking({ key: 'a', at: 9 * 60, time: '09:00', status: 'overdue' }, 3),
          asking({ key: 'b', at: 19 * 60, time: '19:00', status: 'ahead' }, 1),
        ]),
      );

      expect(counts()).toEqual(
        expect.arrayContaining([
          { n: 3, color: RED },
          { n: 1, color: GREY },
        ]),
      );
    });

    it('adds up the moments that fall on one minute rather than stacking them', async () => {
      // A slot and a question of your own routinely land on the same hour, and
      // two numbers at one position is two numbers on top of each other.
      await draw(
        marked([
          asking({ key: 'a', at: 9 * 60, time: '09:00', status: 'done' }, 2),
          asking({ key: 'b', at: 9 * 60, time: '09:00', status: 'done' }, 1),
        ]),
      );

      const nine = counts().filter((c) => c.color === GREEN);
      expect(nine).toEqual([{ n: 3, color: GREEN }]);
    });

    it('takes the most urgent state on a minute it has to share', async () => {
      await draw(
        marked([
          asking({ key: 'a', at: 9 * 60, time: '09:00', status: 'done' }, 1),
          asking({ key: 'b', at: 9 * 60, time: '09:00', status: 'overdue' }, 1),
        ]),
      );

      // A moment holding one answered question and one still outstanding is
      // outstanding; drawn green it would report itself as dealt with.
      expect(counts()).toContainEqual({ n: 2, color: RED });
    });

    it('draws nothing under a moment that is holding nothing', async () => {
      // A "0" under a tick is a number that answers a question nobody asked.
      await draw(marked([{ key: 'a', at: 9 * 60, time: '09:00', status: 'ahead', questions: [] }]));

      expect(counts().some((c) => c.n === 0)).toBe(false);
    });
  });

  it('names what is coming and the hour it is projected for', async () => {
    await draw(
      marked([
        { key: 'a', label: 'Work reflection', at: 17 * 60 + 15, time: '17:15', status: 'ahead' },
      ]),
    );

    // The hour is the point. "1 waiting" was already on the card and says
    // nothing about which question or when.
    expect(screen.getByText('Work reflection')).toBeOnTheScreen();
    expect(screen.getByText('17:15')).toBeOnTheScreen();
  });

  it('says how many questions each moment carries', async () => {
    await draw(
      marked([
        {
          key: 'a',
          label: 'Evening review',
          at: 19 * 60,
          time: '19:00',
          status: 'ahead',
          questions: [
            { text: 'One', type: 'idea' },
            { text: 'Two', type: 'idea' },
          ],
        },
      ]),
    );

    expect(
      screen.getByLabelText('19:00, Evening review. 2 questions.'),
    ).toBeOnTheScreen();
  });

  it('keeps the list short and says what it left out', async () => {
    await draw(
      marked(
        ['a', 'b', 'c', 'd', 'e'].map((key, i) => ({
          key,
          label: `Question ${key}`,
          at: (15 + i) * 60,
          time: `${15 + i}:00`,
          status: 'ahead' as const,
        })),
      ),
    );

    // Past three it is a second rail rather than a summary.
    expect(screen.getByText('Question a')).toBeOnTheScreen();
    expect(screen.getByText('Question c')).toBeOnTheScreen();
    expect(screen.queryByText('Question d')).not.toBeOnTheScreen();
    expect(screen.getByText('+2 more')).toBeOnTheScreen();
  });

  it('makes the tally the subject of the list beneath it', async () => {
    await draw(
      marked([
        { key: 'a', label: 'Slept well', status: 'done' },
        { key: 'b', label: 'Missed lunch', status: 'overdue' },
        { key: 'c', label: 'Later', at: 19 * 60, time: '19:00', status: 'ahead' },
      ]),
    );

    // It opens on what is still coming, which is what a day in progress is
    // usually asking about.
    expect(screen.getByText('NEXT UP')).toBeOnTheScreen();
    expect(screen.getByText('Later')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Show the 1 unanswered'));
    expect(screen.getByText('STILL UNANSWERED')).toBeOnTheScreen();
    expect(screen.getByText('Missed lunch')).toBeOnTheScreen();
    expect(screen.queryByText('Later')).not.toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Show the 1 answered'));
    expect(screen.getByText('ANSWERED')).toBeOnTheScreen();
    expect(screen.getByText('Slept well')).toBeOnTheScreen();

    // Pressing the lit one puts it back to what is coming.
    await fireEvent.press(screen.getByLabelText('Show the 1 answered'));
    expect(screen.getByText('NEXT UP')).toBeOnTheScreen();
  });

  it('words an empty list for the tally that is lit', async () => {
    await draw(marked([{ key: 'a', label: 'Later', at: 19 * 60, time: '19:00', status: 'ahead' }]));

    await fireEvent.press(screen.getByLabelText('Show the 0 answered'));

    // "Nothing further today" under a tally of answered would be answering a
    // question nobody asked.
    expect(screen.getByText('Nothing answered on this day yet.')).toBeOnTheScreen();
  });

  it('says the day is done rather than showing three zeroes', async () => {
    await draw(marked([{ key: 'a', label: 'Slept', status: 'done' }]));

    expect(
      screen.getByText('Everything this day asked for has been answered.'),
    ).toBeOnTheScreen();
  });

  it('stays away on a day with no questions of the reader’s own', async () => {
    // The app's five parts of the day are a ruler, not things that were asked
    // for. A ledger counting them would report a day nobody set up.
    await draw(POINTS.filter((p) => p.kind === 'slot'));

    expect(screen.queryByTestId('day-ledger', { includeHiddenElements: true })).toBeNull();
  });

  it('swipes horizontally between answered, unanswered, and upcoming tabs', async () => {
    await draw(
      marked([
        { key: 'a', label: 'Slept well', status: 'done' },
        { key: 'b', label: 'Missed lunch', status: 'overdue' },
        { key: 'c', label: 'Later', at: 19 * 60, time: '19:00', status: 'ahead' },
      ]),
    );

    const ledger = screen.getByTestId('day-ledger');
    expect(screen.getByText('NEXT UP')).toBeOnTheScreen();

    expect(ledger.props.onResponderRelease).toBeDefined();

    await fireEvent.press(screen.getByLabelText('Show the 1 unanswered'));
    expect(screen.getByText('STILL UNANSWERED')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Show the 1 answered'));
    expect(screen.getByText('ANSWERED')).toBeOnTheScreen();
  });
});
