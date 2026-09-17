import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ActionHub } from '../ActionHub';
import { unloadStore } from '../../store';

/**
 * The half of the sheet that is not a list.
 *
 * What is waiting and the way to say something used to be a badge in the top
 * right and a button floating over the bottom right — two controls at opposite
 * corners of the screen for the one question the sheet now answers. The
 * floating button had two gestures, a short press and a long one, and both had
 * to survive the move or they would have collapsed into one button.
 *
 * Its own file rather than a block in `ActionHub.test`. That suite is about
 * the inbox and how a row leaves it, and one of its cases unmounts the screen
 * by hand to prove a skip was written down — which leaves the render detached
 * for anything that follows it in the same file. Two concerns, two files, the
 * way `EntryActions` is already split.
 */
beforeEach(() => {
  unloadStore();
});

describe('the ways in, above what is waiting', () => {
  it('offers the ordinary capture, and gets out of the way first', async () => {
    const onCapture = jest.fn();
    const onClose = jest.fn();
    await render(
      <ActionHub
        onClose={onClose}
        onOpenCheckIn={() => {}}
        onCapture={onCapture}
        onEveryKind={() => {}}
      />,
    );

    fireEvent.press(screen.getByLabelText(/^Capture something/));

    expect(onCapture).toHaveBeenCalled();
    // Closed before the composer opens: two sheets stacked on each other is
    // the one thing this must not do.
    expect(onClose).toHaveBeenCalled();
  });

  it('keeps what the long press used to reach as a button of its own', async () => {
    const onEveryKind = jest.fn();
    const onClose = jest.fn();
    await render(
      <ActionHub
        onClose={onClose}
        onOpenCheckIn={() => {}}
        onCapture={() => {}}
        onEveryKind={onEveryKind}
      />,
    );

    fireEvent.press(screen.getByLabelText('Every kind of entry'));

    expect(onEveryKind).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
