import React from 'react';
import { ScrollView } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { FloatingChromeProvider, useFloatingChromeScroll } from '../FloatingChrome';

function Feed() {
  const { onScroll } = useFloatingChromeScroll();
  return <ScrollView testID="feed" onScroll={onScroll} />;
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
});
