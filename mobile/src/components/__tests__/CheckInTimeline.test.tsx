import React from 'react';
import { render, screen, within } from '@testing-library/react-native';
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

    expect(screen.getByLabelText('Work, 08:00 to 16:00')).toBeOnTheScreen();
    expect(screen.getByLabelText('Lunch, 12:00 to 13:00')).toBeOnTheScreen();
    expect(screen.getAllByLabelText('Asleep 22:41 to 06:59').length).toBeGreaterThan(0);

    // Every block gets a glyph above the bar — the quarter-hour break too,
    // which is far too narrow to hold one itself.
    const glyphs = within(screen.getByTestId('day-icons', { includeHiddenElements: true }));
    const seen = (icon: string) =>
      glyphs.queryAllByText(icon, { includeHiddenElements: true }).length;
    expect(seen('💼')).toBe(1);
    expect(seen('☕')).toBe(1);
    expect(seen('🥗')).toBe(1);
    expect(seen('🌙')).toBe(2);

    // And the blocks are still listed in words under the line.
    expect(screen.getByText('DAY BLOCKS')).toBeOnTheScreen();
    expect(screen.getByText(/3 blocks/)).toBeOnTheScreen();
  });
});
