import React from 'react';
import { Text } from 'react-native';
import { render, screen, within } from '@testing-library/react-native';
import { BottomSheet } from '../BottomSheet';
import { FilingPicker } from '../FilingPicker';
import { PullToClose } from '../PullToClose';
import { pullsBack, pullsDown } from '../../lib/pull';

/**
 * A sheet pulls closed from its top edge, whatever is standing there.
 *
 * Filing went above the header on every form, and the header was the only
 * thing that pulled closed — so the strip a thumb swipes a sheet away by did
 * nothing at all. If this stopped holding, the top of every form would go
 * dead to the pull again.
 */
describe('what counts as pulling a sheet closed', () => {
  const drag = (dx: number, dy: number) => ({ dx, dy });

  it('is the same downward pull the header takes', () => {
    expect(pullsDown(drag(0, 60))).toBe(true);
    expect(pullsDown(drag(0, 20))).toBe(false);
  });

  it('leaves a sideways swipe to the categories and tags under the finger', () => {
    // The header takes a swipe right as "back". On a filing row that swipe is
    // how the rest of the tags come into view, so the sheet must not take it.
    expect(pullsBack(drag(80, 5))).toBe(true);
    expect(pullsDown(drag(80, 5))).toBe(false);
  });
});

describe('where the pull lives', () => {
  it('can hold the filing row, so the top of a form still pulls', async () => {
    await render(
      <PullToClose onClose={() => {}}>
        <FilingPicker
          categories={[]}
          tags={[]}
          categoryId={undefined}
          tagIds={[]}
          locked={false}
          onCategory={() => {}}
          onToggleTag={() => {}}
        />
      </PullToClose>,
    );

    expect(within(screen.getByTestId('pull-to-close')).getByTestId('filing-lane')).toBeOnTheScreen();
  });

  it('makes the grip a handle on a sheet that knows how to close', async () => {
    await render(
      <BottomSheet embedded onClose={() => {}}>
        <Text>Body</Text>
      </BottomSheet>,
    );

    expect(screen.getByTestId('pull-to-close')).toBeOnTheScreen();
  });

  it('leaves the grip alone where there is no way to close', async () => {
    await render(
      <BottomSheet embedded>
        <Text>Body</Text>
      </BottomSheet>,
    );

    // A handle that pulled and did nothing would read as one that broke.
    expect(screen.queryByTestId('pull-to-close')).not.toBeOnTheScreen();
  });
});
