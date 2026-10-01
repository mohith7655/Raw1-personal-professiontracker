import React from 'react';
import { Keyboard, Platform, type KeyboardEvent } from 'react-native';

/**
 * How much of the screen the keyboard is covering, right now.
 *
 * The events differ by platform and it matters: `keyboardWillShow` never fires
 * on Android. A hook written against the `will` pair alone reports zero on
 * every Android phone, which is how a sheet ends up sitting under the keyboard
 * with the field somebody is typing into hidden behind it — the app did
 * exactly that for as long as the capture sheet had its own private copy of
 * this.
 *
 * `will` where it exists, because it fires with the animation rather than
 * after it, and the sheet above it moves in step with the keyboard instead of
 * jumping once it has arrived.
 */
export function useKeyboardHeight(): number {
  const [height, setHeight] = React.useState(0);

  React.useEffect(() => {
    const rise = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const fall = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const shown = Keyboard.addListener(rise, (e: KeyboardEvent) =>
      setHeight(e.endCoordinates?.height ?? 0),
    );
    const hidden = Keyboard.addListener(fall, () => setHeight(0));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  return height;
}
