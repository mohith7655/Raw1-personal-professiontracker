import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { CategoryLogScreen } from '../CategoryLogScreen';
import { actions, unloadStore } from '../../store';
import { dayKey } from '../../lib/date';

/**
 * The page one heading is read back on.
 *
 * Opened from the Timeline's category chip, which narrows a single day. This
 * answers the other question — everything ever filed under the heading, newest
 * day first, narrowed by a window rather than by a date.
 */
beforeEach(() => {
  unloadStore();
});

const today = dayKey();
const daysAgo = (n: number) => {
  const at = new Date();
  at.setDate(at.getDate() - n);
  return dayKey(at);
};

const filed = () => {
  const health = actions.addTag('Health', 'box', '#111')!;
  const work = actions.addTag('Work', 'box', '#222')!;
  actions.addIdea('Ran five miles', today, [health.id]);
  actions.addIdea('Slept badly', daysAgo(1), [health.id]);
  actions.addIdea('Shipped the build', today, [work.id]);
  return { health, work };
};

/**
 * Renders the page and waits for it.
 *
 * `await render(...)` rather than a bare call: `screen` is only bound once the
 * first commit has flushed, which is why every screen test here awaits it.
 */
const open = async (categoryId: string) => {
  await render(<CategoryLogScreen categoryId={categoryId} onBack={() => {}} />);
  await screen.findByLabelText('Show All');
};

/** Works one of the window chips, and lets the list settle after it. */
const pick = async (window: string) => {
  await fireEvent.press(screen.getByLabelText(`Show ${window}`));
};

describe('the page', () => {
  it('opens on everything under the heading', async () => {
    const { health } = filed();
    await open(health.id);

    expect(screen.getByText('Ran five miles')).toBeOnTheScreen();
    expect(screen.getByText('Slept badly')).toBeOnTheScreen();
  });

  it('leaves another heading’s entries out of it', async () => {
    const { health } = filed();
    await open(health.id);

    expect(screen.queryByText('Shipped the build')).not.toBeOnTheScreen();
  });

  it('names the days rather than only dating them', async () => {
    const { health } = filed();
    await open(health.id);

    // Scrolling a year of a heading, the headings are the only thing saying
    // where you are — and the two nearest days are referred to by name.
    expect(screen.getByTestId(`log-day-${today}`)).toHaveTextContent('Today');
    expect(screen.getByTestId(`log-day-${daysAgo(1)}`)).toHaveTextContent('Yesterday');
  });

  it('says how much the window holds, which a blank page cannot', async () => {
    const { health } = filed();
    await open(health.id);

    expect(screen.getByText(/All · 2 entries/)).toBeOnTheScreen();
  });
});

describe('the date filter', () => {
  it('offers the four windows', async () => {
    const { health } = filed();
    await open(health.id);

    for (const label of ['Today', 'This week', 'Last 7 days', 'All']) {
      expect(screen.getByLabelText(`Show ${label}`)).toBeOnTheScreen();
    }
  });

  it('narrows to today', async () => {
    const { health } = filed();
    await open(health.id);

    await pick('Today');

    expect(screen.getByText('Ran five miles')).toBeOnTheScreen();
    expect(screen.queryByText('Slept badly')).not.toBeOnTheScreen();
  });

  it('widens back out again', async () => {
    const { health } = filed();
    await open(health.id);

    await pick('Today');
    await pick('All');

    expect(screen.getByText('Slept badly')).toBeOnTheScreen();
  });

  it('opens the calendar for a day too far back to name a window for', async () => {
    const { health } = filed();
    await open(health.id);

    expect(screen.getByLabelText('Pick a day from the calendar')).toBeOnTheScreen();
  });

  it('tells an empty window from an empty heading', async () => {
    // Written in once, a month ago: the heading is not empty, the window is.
    const reading = actions.addTag('Reading', 'box', '#333')!;
    actions.addIdea('Finished the Le Guin', daysAgo(40), [reading.id]);
    await open(reading.id);

    expect(screen.getByText('Finished the Le Guin')).toBeOnTheScreen();

    await pick('Today');

    // Narrowed to nothing is not the same as never written in, and a blank
    // page cannot say which of the two it is.
    expect(screen.getByText(/in this stretch/)).toBeOnTheScreen();
    expect(screen.queryByText(/Nothing filed under Reading yet/)).not.toBeOnTheScreen();
  });

  it('says so plainly when the heading has never been used', async () => {
    const empty = actions.addTag('Reading', 'box', '#333')!;
    await open(empty.id);

    expect(screen.getByText(/Nothing filed under Reading yet/)).toBeOnTheScreen();
  });
});
