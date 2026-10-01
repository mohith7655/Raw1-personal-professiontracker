import React from 'react';
import { ScrollView, Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { FloatingChromeProvider, useFloatingChromeScroll } from '../FloatingChrome';

function Feed() {
  const { onScroll, headerInset } = useFloatingChromeScroll();
  return (
    <ScrollView testID="feed" onScroll={onScroll}>
      <Text testID="inset">{String(headerInset)}</Text>
    </ScrollView>
  );
}

describe('the floating app controls', () => {
  it('leave on a downward read and return with the first upward movement', async () => {
    const onVisibilityChange = jest.fn();
    const view = await render(
      <FloatingChromeProvider onVisibilityChange={onVisibilityChange}>
        <Feed />
      </FloatingChromeProvider>,
    );

    await fireEvent.scroll(view.getByTestId('feed'), {
      nativeEvent: { contentOffset: { x: 0, y: 10 } },
    });
    expect(onVisibilityChange).not.toHaveBeenCalled();

    await fireEvent.scroll(view.getByTestId('feed'), {
      nativeEvent: { contentOffset: { x: 0, y: 22 } },
    });
    expect(onVisibilityChange).toHaveBeenLastCalledWith(false);

    await fireEvent.scroll(view.getByTestId('feed'), {
      nativeEvent: { contentOffset: { x: 0, y: 20 } },
    });
    expect(onVisibilityChange).toHaveBeenLastCalledWith(true);

    await fireEvent.scroll(view.getByTestId('feed'), {
      nativeEvent: { contentOffset: { x: 0, y: 34 } },
    });
    await fireEvent.scroll(view.getByTestId('feed'), {
      nativeEvent: { contentOffset: { x: 0, y: 0 } },
    });

    expect(onVisibilityChange.mock.calls).toEqual([[false], [true], [false], [true]]);
  });

  /**
   * The header floats over the page now, so the page has to be told how much
   * of its top the header is standing on. Measured by the header and handed
   * down here, because it follows the status-bar inset and the font — a page
   * that guessed it would be wrong on the next phone.
   */
  it('tell the page how far down the header starts it', async () => {
    const view = await render(
      <FloatingChromeProvider onVisibilityChange={jest.fn()} headerInset={92}>
        <Feed />
      </FloatingChromeProvider>,
    );

    expect(view.getByTestId('inset')).toHaveTextContent('92');
  });

  /** A page rendered on its own — in a test, or before the first layout —
   *  has no header over it and starts at its own top. */
  it('report no header where there is none', async () => {
    const view = await render(
      <FloatingChromeProvider onVisibilityChange={jest.fn()}>
        <Feed />
      </FloatingChromeProvider>,
    );

    expect(view.getByTestId('inset')).toHaveTextContent('0');
  });

  /**
   * The end of a page is the end of the reading.
   *
   * Hiding the controls is a bet that somebody is busy going down the page.
   * At the bottom there is no page left to go down, so the bet is lost — and
   * the only things left to do are navigate away or say something, both of
   * which were behind a pointless upward flick.
   */
  it('come back at the foot of the page, with nothing left to read', async () => {
    const onVisibilityChange = jest.fn();
    const view = await render(
      <FloatingChromeProvider onVisibilityChange={onVisibilityChange}>
        <Feed />
      </FloatingChromeProvider>,
    );

    const down = (y: number, contentHeight = 4000) =>
      fireEvent.scroll(view.getByTestId('feed'), {
        nativeEvent: {
          contentOffset: { x: 0, y },
          layoutMeasurement: { width: 390, height: 800 },
          contentSize: { width: 390, height: contentHeight },
        },
      });

    await down(10);
    await down(40);
    expect(onVisibilityChange).toHaveBeenLastCalledWith(false);

    // Still going the same way, and still nowhere near the end.
    await down(1200);
    expect(onVisibilityChange).toHaveBeenLastCalledWith(false);

    // 3200 + 800 is the page exactly used up.
    await down(3200);
    expect(onVisibilityChange).toHaveBeenLastCalledWith(true);
  });

  it('count a few pixels short of the end as the end', async () => {
    const onVisibilityChange = jest.fn();
    const view = await render(
      <FloatingChromeProvider onVisibilityChange={onVisibilityChange}>
        <Feed />
      </FloatingChromeProvider>,
    );

    const down = (y: number) =>
      fireEvent.scroll(view.getByTestId('feed'), {
        nativeEvent: {
          contentOffset: { x: 0, y },
          layoutMeasurement: { width: 390, height: 800 },
          contentSize: { width: 390, height: 4000 },
        },
      });

    await down(10);
    await down(40);
    expect(onVisibilityChange).toHaveBeenLastCalledWith(false);

    // Twenty short of flush: the last card need not be pixel-perfect for the
    // page to be finished.
    await down(3180);
    expect(onVisibilityChange).toHaveBeenLastCalledWith(true);
  });

  /**
   * A page nobody is moving is a page nobody is reading.
   *
   * Reaching for the microphone is the commonest reason to stop scrolling, and
   * it was the one gesture that left it hidden.
   */
  it('come back two seconds after the page goes still', async () => {
    jest.useFakeTimers();
    try {
      const onVisibilityChange = jest.fn();
      const view = await render(
        <FloatingChromeProvider onVisibilityChange={onVisibilityChange}>
          <Feed />
        </FloatingChromeProvider>,
      );

      await fireEvent.scroll(view.getByTestId('feed'), {
        nativeEvent: { contentOffset: { x: 0, y: 10 } },
      });
      await fireEvent.scroll(view.getByTestId('feed'), {
        nativeEvent: { contentOffset: { x: 0, y: 40 } },
      });
      expect(onVisibilityChange).toHaveBeenLastCalledWith(false);

      // Still reading, and still scrolling — a second is not a rest.
      jest.advanceTimersByTime(1000);
      expect(onVisibilityChange).toHaveBeenLastCalledWith(false);

      jest.advanceTimersByTime(1000);
      expect(onVisibilityChange).toHaveBeenLastCalledWith(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('start the two seconds again on every movement', async () => {
    jest.useFakeTimers();
    try {
      const onVisibilityChange = jest.fn();
      const view = await render(
        <FloatingChromeProvider onVisibilityChange={onVisibilityChange}>
          <Feed />
        </FloatingChromeProvider>,
      );

      const down = (y: number) =>
        fireEvent.scroll(view.getByTestId('feed'), {
          nativeEvent: { contentOffset: { x: 0, y } },
        });

      await down(10);
      await down(40);
      expect(onVisibilityChange).toHaveBeenLastCalledWith(false);

      // A long read in flicks: each one restarts the clock, so the controls
      // stay out of the way rather than flickering back between them.
      for (const y of [80, 120, 160, 200]) {
        jest.advanceTimersByTime(1900);
        await down(y);
        expect(onVisibilityChange).toHaveBeenLastCalledWith(false);
      }

      jest.advanceTimersByTime(2000);
      expect(onVisibilityChange).toHaveBeenLastCalledWith(true);
    } finally {
      jest.useRealTimers();
    }
  });
});