import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { getRoutineBlocksForDate, RoutineTimeline } from '../RoutineTimeline';
import {
  DEFAULT_BREAKS,
  DEFAULT_DIAL,
  DEFAULT_GOALS,
  DEFAULT_REMINDERS,
  DEFAULT_SLEEP_SYNC,
  type BreakSlot,
  type State,
} from '../../types';

const EMPTY: State = {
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
  breaks: { ...DEFAULT_BREAKS, slots: [] },
  asks: [],
  templates: [],
  dial: DEFAULT_DIAL,
  places: [],
  triggers: [],
  routines: [
    { id: 'r1', label: 'Workday', enabled: true, days: [1, 2, 3, 4, 5] },
    { id: 'r2', label: 'Health & Meals', enabled: true, days: [0, 1, 2, 3, 4, 5, 6] },
  ],
  tags: [],
  visits: [],
  trips: [],
  sleepSync: DEFAULT_SLEEP_SYNC,
  autoCheckIn: true,
  answered: {},
  skipped: {},
};

const slot = (over: Partial<BreakSlot> & Pick<BreakSlot, 'id' | 'label'>): BreakSlot => ({
  time: '09:00',
  minutes: 0,
  ...over,
});

/** A weekday, so the Workday routine's days match. */
const TUESDAY = '2026-09-01';

const withSlots = (slots: BreakSlot[]): State => ({
  ...EMPTY,
  breaks: { ...EMPTY.breaks, slots },
});

describe('the blocks a day is made of', () => {
  it('marks the block the clock is inside, with how far through it is', () => {
    const state = withSlots([
      slot({
        id: 'lunch',
        label: 'Lunch',
        time: '12:30',
        startTime: '12:30',
        endTime: '13:30',
        hasEndTime: true,
        routineId: 'r2',
      }),
    ]);

    // 13:00 — half an hour into a one-hour block.
    const blocks = getRoutineBlocksForDate(state, TUESDAY, 13 * 60, true);

    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      label: 'Lunch',
      routineName: 'Health & Meals',
      status: 'now',
      progress: 50,
    });
  });

  it('reads a block still to come as upcoming, and a finished one as done', () => {
    const state = withSlots([
      slot({ id: 'a', label: 'Work time', time: '09:00', startTime: '09:00', endTime: '11:00', hasEndTime: true, routineId: 'r1' }),
      slot({ id: 'b', label: 'Evening walk', time: '18:00', startTime: '18:00', endTime: '18:30', hasEndTime: true, routineId: 'r2' }),
    ]);

    const blocks = getRoutineBlocksForDate(state, TUESDAY, 13 * 60, true);
    const byId = Object.fromEntries(blocks.map((b) => [b.id, b]));

    expect(byId.a.status).toBe('done');
    expect(byId.b.status).toBe('upcoming');
  });

  /**
   * The one that matters most.
   *
   * This used to answer with a seeded day — "Morning Work Block", "Lunch
   * Time", "Afternoon Work" filed under routines called "Workday" and "Daily
   * Breaks" — drawn exactly like real blocks, down to "IN PROGRESS NOW". A
   * journal must not show someone a schedule they never wrote as their own.
   */
  it('invents nothing when nothing is scheduled', () => {
    expect(getRoutineBlocksForDate(EMPTY, TUESDAY, 13 * 60, true)).toEqual([]);
  });
});

describe('the routine card on the timeline', () => {
  it('names the block, its routine and its hours', async () => {
    const state = withSlots([
      slot({
        id: 'lunch',
        label: 'Lunch',
        time: '12:30',
        startTime: '12:30',
        endTime: '13:30',
        hasEndTime: true,
        routineId: 'r2',
      }),
    ]);

    await render(
      <RoutineTimeline state={state} date={TUESDAY} nowAtMinutes={13 * 60} isToday />,
    );

    expect(screen.getByText('Routine Timeline')).toBeOnTheScreen();
    expect(screen.getAllByText('Lunch').length).toBeGreaterThan(0);
    expect(screen.getByText(/1 block/)).toBeOnTheScreen();
  });

  it('says the day is empty rather than showing a schedule nobody wrote', async () => {
    await render(
      <RoutineTimeline state={EMPTY} date={TUESDAY} nowAtMinutes={13 * 60} isToday />,
    );

    expect(screen.getByText('Nothing scheduled')).toBeOnTheScreen();
    for (const invented of ['Morning Work Block', 'Afternoon Work', 'Coffee & Rest Break']) {
      expect(screen.queryByText(invented)).not.toBeOnTheScreen();
    }
  });
});
