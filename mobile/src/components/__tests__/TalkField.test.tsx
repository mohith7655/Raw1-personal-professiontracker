import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { TalkField } from '../Talk';

/**
 * The talking screens' one row: the line, its microphone, and the tick.
 *
 * The microphone floats inside the line, at its end — the owner's call. If it
 * slipped back out beside the box, the row would read as three controls of
 * equal weight again instead of one line and the way to send it.
 */
describe('the talk row', () => {
  const row = (onMic = jest.fn(), onSend = jest.fn()) => (
    <TalkField
      value=""
      onChange={() => {}}
      onSend={onSend}
      placeholder="Or type it"
      label="Your answer"
      send="Next"
      onMic={onMic}
    />
  );

  it('keeps the microphone inside the line’s box, and the tick outside it', async () => {
    await render(row());

    let box = screen.getByLabelText('Your answer').parent;
    while (box && !(StyleSheet.flatten(box.props.style) ?? {}).borderWidth) box = box.parent;
    expect(box).toBeTruthy();
    expect(within(box!).getByLabelText('Answer out loud')).toBeOnTheScreen();
    expect(within(box!).queryByLabelText('Next')).not.toBeOnTheScreen();
  });

  it('still opens the ear from inside the line', async () => {
    const onMic = jest.fn();
    await render(row(onMic));

    await fireEvent.press(screen.getByLabelText('Answer out loud'));

    expect(onMic).toHaveBeenCalled();
  });
});
