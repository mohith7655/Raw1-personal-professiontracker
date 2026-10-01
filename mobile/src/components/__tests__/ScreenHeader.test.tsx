import React from 'react';
import { Text } from 'react-native';
import { render, screen, within } from '@testing-library/react-native';
import { ScreenHeader } from '../ScreenHeader';
import { isPullDown, pullsBack } from '../../lib/pull';

/**
 * Pulling the header down goes back, the same as the chevron.
 *
 * Added beside the chevron rather than instead of it: a gesture nobody has
 * been told about is not a way out on its own, and the top-left corner is a
 * long reach on a tall phone. Two ways to the same place.
 */
describe('pulling the header down', () => {
  const drag = (dx: number, dy: number) => ({ dx, dy });

  it('takes a downward pull that went far enough', () => {
    expect(pullsBack(drag(0, 60))).toBe(true);
  });

  it('ignores a tap, which has no travel at all', () => {
    // The chevron and the ⋮ menu live in this header and must still be
    // tappable — nothing is claimed until the finger has actually moved.
    expect(isPullDown(drag(0, 0))).toBe(false);
    expect(pullsBack(drag(0, 0))).toBe(false);
  });

  it('ignores a sideways drag', () => {
    expect(isPullDown(drag(80, 10))).toBe(false);
    expect(pullsBack(drag(80, 60))).toBe(false);
  });

  it('ignores an upward drag, which is the page being scrolled', () => {
    expect(isPullDown(drag(0, -60))).toBe(false);
    expect(pullsBack(drag(0, -60))).toBe(false);
  });

  it('does not go back on a twitch that never became a pull', () => {
    // Far enough to be claimed, not far enough to be a way out — letting go
    // here should leave the screen where it was.
    expect(isPullDown(drag(0, 20))).toBe(true);
    expect(pullsBack(drag(0, 20))).toBe(false);
  });

  it('allows a pull that wandered, so long as it went mostly down', () => {
    expect(pullsBack(drag(20, 70))).toBe(true);
  });
});

describe('the header itself', () => {
  it('says the gesture exists, since nothing on screen shows it', async () => {
    await render(<ScreenHeader title="Questions" onBack={() => {}} />);

    expect(screen.getByLabelText('Back')).toBeOnTheScreen();
    expect(screen.getByHintText('Pull this header down to go back.')).toBeOnTheScreen();
  });

  it('promises nothing on a screen with nowhere to go back to', async () => {
    await render(<ScreenHeader title="Timeline" />);

    // A tab is not somewhere you were pushed to, and a gesture that silently
    // did nothing would read as one that broke.
    expect(screen.queryByLabelText('Back')).not.toBeOnTheScreen();
    expect(screen.queryByHintText('Pull this header down to go back.')).not.toBeOnTheScreen();
  });
});

/**
 * Something sharing the title's line — the filing on the interview.
 *
 * It sits inside the header, between the title and the trailing control, so
 * one line carries all three. If it fell out of the header it would be a band
 * of its own again, and the sheet would spend two rows on one line's work.
 */
describe('what shares the title’s line', () => {
  it('sits in the header, after the title and before the trailing control', async () => {
    await render(
      <ScreenHeader
        title="Idea"
        onBack={() => {}}
        compact
        inSheet
        beside={<Text>#sleep</Text>}
        right={<Text>1 of 3</Text>}
      />,
    );

    const header = within(screen.getByHintText('Pull this header down to go back.'));
    expect(header.getByText('#sleep')).toBeOnTheScreen();
    const drawn = JSON.stringify(screen.toJSON());
    expect(drawn.indexOf('"Idea"')).toBeLessThan(drawn.indexOf('#sleep'));
    expect(drawn.indexOf('#sleep')).toBeLessThan(drawn.indexOf('1 of 3'));
  });
});
