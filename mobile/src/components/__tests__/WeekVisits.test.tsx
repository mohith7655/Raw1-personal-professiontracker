import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { TravelCard } from '../TravelCard';
import { seedJournal } from '../../lib/seed';
import { dayKey, weekOf } from '../../lib/date';
import { actions, getState, unloadStore } from '../../store';

beforeEach(() => {
  unloadStore();
});

/**
 * The week's visits, inside the Travel card.
 *
 * Under the day's stops, so the card answers both "where was I today" and
 * "how often did I go anywhere this week". If this stopped holding, the gym's
 * week would be four separate days to tap through to count.
 */
describe('the week in the Travel card', () => {
  it('lists each place with how often it was visited this week', async () => {
    const place = actions.addPlace('The gym', '', 12.96, 77.63, 120, 'gym');
    actions.arriveAt(place, new Date(`${dayKey()}T07:00:00`));
    actions.leaveFrom(place.id, new Date(`${dayKey()}T08:00:00`));

    await render(<TravelCard state={getState()} date={dayKey()} />);

    expect(screen.getByText('This week')).toBeOnTheScreen();
    expect(screen.getByLabelText(/^The gym: 1 visit this week, 1h in all, on /)).toBeOnTheScreen();
  });

  it('says on each stop how many times this week, per place', async () => {
    const { visits, places } = seedJournal();
    const state = { ...getState(), visits, places };
    const office = places[0];
    // A weekday this week with the office in it, so the row is on screen.
    const day = visits.find((v) => v.placeId === office.id && v.left)?.date;
    if (!day) return; // A Monday before the first office visit has none yet.
    const times = new Set(
      visits.filter((v) => v.placeId === office.id && weekOf(new Date(`${day}T12:00:00`)).includes(v.date)).map((v) => v.id),
    ).size;

    await render(<TravelCard state={state} date={day} />);

    expect(screen.getAllByText(` · ${times}× this week`).length).toBeGreaterThan(0);
  });

  it('says nothing about a week with no visits in it', async () => {
    await render(<TravelCard state={getState()} date={dayKey()} />);

    expect(screen.queryByText('This week')).not.toBeOnTheScreen();
  });

  it('is filled by the sample journal, saved places and Google ones alike', () => {
    const { visits, places } = seedJournal();

    expect(visits.some((v) => v.placeId === places[1].id && v.workout)).toBe(true);
    expect(visits.some((v) => v.name === 'Malpe Beach' && v.placeId === '')).toBe(true);
    // Nothing that has not happened yet.
    const now = new Date();
    const clock = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    expect(visits.filter((v) => v.date === dayKey()).every((v) => v.arrived <= clock)).toBe(true);
  });
});
