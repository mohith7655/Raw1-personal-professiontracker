import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { opacity } from '../theme';

/**
 * Everything on a form that comes after its filing, faded until it is filed.
 *
 * Filing is the first thing on every form that writes an entry, and this is
 * what makes it read as first rather than merely sit at the top: the title,
 * the words, the tools and the save stay faint until a category and a tag
 * beside it are chosen — `filingDone` decides — and come up to full the moment
 * they are.
 *
 * Faded, not locked. An entry nobody filed is still an entry, filed under
 * nothing, and a form that refused a word until it was sorted would lose the
 * thought somebody opened it to catch. The fade says what comes first; it does
 * not stand in the way of anyone who knows better.
 *
 * One component rather than an opacity written on each form, so the fade is
 * the same fade everywhere and changes in one place — see `opacity.waiting`.
 */
export function AfterFiling({
  filed,
  style,
  children,
}: {
  filed: boolean;
  /** The host's own layout for this part of the form — a flex:1 body, say. */
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  return (
    <View testID="after-filing" style={[style, !filed && styles.waiting]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  waiting: { opacity: opacity.waiting },
});
