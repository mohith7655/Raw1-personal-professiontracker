import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { VoiceField } from '../VoiceField';

/** What the stand-in microphone hears, set per test. */
let mockHeard = '';

jest.mock('../MicButton', () => {
  const { Pressable, Text } = jest.requireActual('react-native');
  const ReactActual = jest.requireActual('react');
  return {
    MIC_TARGET: 36,
    MicButton: ({ label, onText }: { label: string; onText: (text: string) => void }) =>
      ReactActual.createElement(
        Pressable,
        { accessibilityLabel: label, onPress: () => onText(mockHeard) },
        ReactActual.createElement(Text, null, 'mic'),
      ),
  };
});

/**
 * Every field a sentence can go in, with its microphone beside it.
 *
 * The microphone is named for the field it fills, and what it hears is added
 * after what was typed rather than over it. If either stopped holding, a
 * screen reader would meet a row of identical "microphone" buttons, and
 * reaching for the mic would wipe a half-typed note.
 */
describe('a field you can speak into', () => {
  it('puts a microphone beside the field, named for it', async () => {
    await render(
      <VoiceField value="" onChangeText={() => {}} accessibilityLabel="What to call this automation" />,
    );

    expect(screen.getByLabelText('What to call this automation')).toBeOnTheScreen();
    expect(screen.getByLabelText('Say it: What to call this automation')).toBeOnTheScreen();
  });

  it('draws the box itself when boxed, with the microphone floating inside it', async () => {
    await render(
      <VoiceField boxed multiline value="" onChangeText={() => {}} accessibilityLabel="What it was about" />,
    );

    const field = screen.getByLabelText('What it was about');
    let box = field.parent;
    while (box && !(StyleSheet.flatten(box.props.style) ?? {}).borderWidth) box = box.parent;
    expect(box).toBeTruthy();
    // Inside the box, not beside it, on a strip at its foot the words stop above.
    expect(within(box!).getByLabelText('Say it: What it was about')).toBeOnTheScreen();
    expect(StyleSheet.flatten(field.props.style).paddingBottom).toBeGreaterThanOrEqual(36);
  });

  it('keeps a one-line box’s words short of the microphone at its end', async () => {
    await render(<VoiceField boxed value="" onChangeText={() => {}} accessibilityLabel="Name it" />);

    expect(StyleSheet.flatten(screen.getByLabelText('Name it').props.style).paddingRight).toBeGreaterThanOrEqual(36);
  });

  it('puts a # in at the caret from its button, where the field takes tags', async () => {
    const onChangeText = jest.fn();
    await render(
      <VoiceField
        value="Lunch with"
        onChangeText={onChangeText}
        accessibilityLabel="What it was about"
        tagging={{ tagIds: [], onChange: () => {} }}
      />,
    );

    await fireEvent.press(screen.getByLabelText('Tag someone or something in What it was about'));

    expect(onChangeText).toHaveBeenCalledWith('Lunch with #');
  });

  it('offers no # where the field takes no tags', async () => {
    await render(<VoiceField value="" onChangeText={() => {}} accessibilityLabel="Name it" />);

    expect(screen.queryByTestId('hash-glyph')).not.toBeOnTheScreen();
  });

  it('adds what is said after the prose already typed, as a new sentence', async () => {
    mockHeard = 'Back to sleep by five.';
    const typed: string[] = [];
    await render(
      <VoiceField
        value="Woke at four"
        onChangeText={(next) => typed.push(next)}
        multiline
        accessibilityLabel="A note on this night"
      />,
    );

    await fireEvent.press(screen.getByLabelText('Say it: A note on this night'));

    expect(typed).toEqual(['Woke at four. Back to sleep by five.']);
  });

  it('starts a multiline answer compact and grows it as the answer grows', async () => {
    await render(
      <VoiceField value="A short answer" onChangeText={() => {}} multiline accessibilityLabel="Answer" />,
    );

    const input = screen.getByLabelText('Answer');
    expect(StyleSheet.flatten(input.props.style).height).toBe(40);

    await fireEvent(input, 'contentSizeChange', {
      nativeEvent: { contentSize: { width: 240, height: 104 } },
    });

    expect(StyleSheet.flatten(input.props.style).height).toBe(104);
  });

  it('adds it to a name with a space, and without the full stop', async () => {
    mockHeard = 'walk.';
    const typed: string[] = [];
    await render(
      <VoiceField value="Morning" onChangeText={(next) => typed.push(next)} placeholder="Name it" />,
    );

    await fireEvent.press(screen.getByLabelText('Say it: Name it'));

    expect(typed).toEqual(['Morning walk']);
  });
});
