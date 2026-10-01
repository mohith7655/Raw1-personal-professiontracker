import React from 'react';
import type { PanResponderInstance } from 'react-native';

/**
 * A sheet that pulls up to fill the screen and down to shrink and close.
 *
 * Given by `ConversationSheet` to what stands at its top — the grip in
 * `BottomSheet` and the header in `ScreenHeader` — so the strip a thumb drags
 * is the sheet's handle wherever the screen inside put its own header. A
 * header that pulled only to go back would close a full sheet that was meant
 * to come down a size.
 */
export type SheetHandle = {
  /**
   * A drag handle on the sheet. `close` is what a pull down from its own size
   * does — the header passes its back, the grip the sheet's close — and
   * without one that pull leaves the sheet where it was.
   */
  grab: (close?: () => void) => PanResponderInstance;
  /** Filling the screen now. */
  full: boolean;
  /** Fills the screen or gives it back: the grip's tap, and a screen reader's way to do what a drag does. */
  toggle: () => void;
};

/**
 * Null outside a conversation sheet, and inside any sheet opened over one —
 * `BottomSheet` clears it for its own contents, so a deadline sheet's grip
 * does not resize the conversation behind it.
 */
export const SheetPull = React.createContext<SheetHandle | null>(null);
