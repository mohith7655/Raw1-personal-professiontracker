import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { PersonalDashboard } from '../PersonalDashboard';
import { actions, unloadStore } from '../../store';
import { dayKey } from '../../lib/date';

/**
 * One day on one page.
 *
 * Personal and Health were two tabs pretending to be two parts of a life. They
 * were the same Tuesday: the mood you typed and the pulse the watch took an
 * hour later, and reading one beside the other meant crossing the app. Worse,
 * the overlap was drawn twice — steps and sleep appeared on both pages in
 * different shapes, which is the tell that the split was never real.
 *
 * What this suite protects is that the merge stayed a merge: the measured half
 * is on the page, and the figures that used to be drawn twice are drawn once,
 * by whichever half actually measured them.
 */
beforeEach(() => {
  unloadStore();
});

const open = async () =>
  render(
    <PersonalDashboard onCheckIn={() => {}} onOpenAccount={() => {}} onOpen={() => {}} />,
  );

describe('Personal, with Health inside it', () => {
  it('draws the measured half on the same page as the written half', async () => {
    await open();

    // The section, and the cards that only ever existed on the Health tab.
    expect(screen.getByText('Health')).toBeOnTheScreen();
    expect(screen.getByText('Readiness')).toBeOnTheScreen();
    expect(screen.getByText('Hydration')).toBeOnTheScreen();
  });

  it('draws steps once, by the half that measured them', async () => {
    actions.importMetrics([{ date: dayKey(), steps: 4210 }]);
    await open();

    // Personal used to carry a bare Steps tile beside Health's card with its
    // week of bars. One card, one figure.
    expect(screen.getAllByText('Steps')).toHaveLength(1);
    expect(screen.getByText('4,210')).toBeOnTheScreen();
  });

  it('draws sleep once, with both the hours and the clock times', async () => {
    actions.logSleep(7.5, 1.5);
    await open();

    // The two sleep cards were each missing the other's half: hours and a
    // trend on one, bed and woke on the other.
    expect(screen.getAllByText('Sleep')).toHaveLength(1);
    expect(screen.getByText('Bed')).toBeOnTheScreen();
    expect(screen.getByText('Woke')).toBeOnTheScreen();
  });
});
