import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { BottomSheet } from '../BottomSheet';
import { ConversationSheet, conversationSheetHeight } from '../ConversationSheet';
import { ScreenHeader } from '../ScreenHeader';

describe('conversationSheetHeight', () => {
  it('opens at half the available height', () => {
    expect(conversationSheetHeight(1000, 0)).toBe(500);
  });

  it('adds space for each exchange, then caps before full screen', () => {
    expect(conversationSheetHeight(1000, 2)).toBe(660);
    expect(conversationSheetHeight(1000, 6)).toBe(920);
    expect(conversationSheetHeight(1000, 20)).toBe(920);
  });
});

/**
 * The sheet's top is its handle: up fills the screen, down shrinks and closes.
 * Where it lands is `settleSheet`'s test; this is who holds the handle. If it
 * slipped, the header inside would close a full sheet that was meant to come
 * down a size, or a deadline sheet's grip would resize the talk behind it.
 */
describe('the handle', () => {
  const talk = (onBack = () => {}) => (
    <ConversationSheet depth={0} onClose={() => {}}>
      <ScreenHeader title="New idea" onBack={onBack} inSheet />
      <Text>What is the idea about?</Text>
    </ConversationSheet>
  );

  it('fills the screen and gives it back from a tap on the grip', async () => {
    await render(talk());

    await fireEvent.press(screen.getByLabelText('Fill the screen'));
    expect(screen.getByLabelText('Make the sheet smaller')).toBeOnTheScreen();

    await fireEvent.press(screen.getByLabelText('Make the sheet smaller'));
    expect(screen.getByLabelText('Fill the screen')).toBeOnTheScreen();
  });

  it('makes the header inside the sheet’s handle, so it pulls a size before it goes back', async () => {
    await render(talk());

    expect(screen.getByHintText('Pull this header up to fill the screen, or down to go back.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Fill the screen'));
    expect(screen.getByHintText('Pull this header down to make the sheet smaller.')).toBeOnTheScreen();
  });

  it('keeps a sheet opened over it to its own grip', async () => {
    await render(
      <ConversationSheet depth={0} onClose={() => {}}>
        <BottomSheet embedded onClose={() => {}}>
          <ScreenHeader title="When is it owed?" onBack={() => {}} inSheet />
        </BottomSheet>
      </ConversationSheet>,
    );

    // One size grip — the conversation's — and the sheet over it pulls closed.
    expect(screen.getAllByLabelText('Fill the screen')).toHaveLength(1);
    expect(screen.getByTestId('pull-to-close')).toBeOnTheScreen();
    expect(screen.getByHintText('Pull this header down to go back.')).toBeOnTheScreen();
  });

  it('runs edge to edge, with no gutter down either side', async () => {
    await render(talk());

    const grip = screen.getByLabelText('Fill the screen');
    const frames = [];
    for (let at = grip.parent; at; at = at.parent) frames.push(StyleSheet.flatten(at.props.style) ?? {});
    const frame = frames.find((style) => style.justifyContent === 'flex-end')!;
    expect(frame.paddingHorizontal).toBe(0);
    expect(within(screen.getByHintText(/Pull this header up/)).getByText('New idea')).toBeOnTheScreen();
  });
});
