import { isPullDown, isPullUp, settleSheet } from '../pull';

/**
 * Where a conversation sheet lands when a drag on its top lets go.
 *
 * The owner's call: up fills the screen, down brings it back to its own size,
 * and down again closes it — one step a swipe. If this drifts, a sheet pulled
 * down from full vanishes with half an interview in it, or a sheet that was
 * meant to close only shrinks.
 */

const small = 500;
const tallest = 900;
const at = (full: boolean, dy: number, vy = 0, closes = true) =>
  settleSheet({ full, from: full ? tallest : small, small, dy, vy, closes });

describe('a pull up', () => {
  it('fills the screen, from either size', () => {
    expect(at(false, -60)).toBe('full');
    expect(at(true, -60)).toBe('full');
  });

  it('counts a short flick as a pull', () => {
    expect(at(false, -20, -0.8)).toBe('full');
  });

  it('is told from a pull down by direction alone', () => {
    expect(isPullUp({ dx: 0, dy: -30 })).toBe(true);
    expect(isPullDown({ dx: 0, dy: -30 })).toBe(false);
    expect(isPullUp({ dx: 60, dy: -20 })).toBe(false);
  });
});

describe('a pull down', () => {
  it('brings a full sheet back to its own size rather than closing it', () => {
    expect(at(true, 120)).toBe('small');
    expect(at(true, 20, 0.9)).toBe('small');
  });

  it('closes the sheet at its own size', () => {
    expect(at(false, 60)).toBe('close');
  });

  it('closes a full sheet dragged well past its own size, as both steps at once', () => {
    expect(at(true, tallest - small + 120)).toBe('close');
  });

  it('only shrinks where nothing closes the sheet', () => {
    expect(at(false, 60, 0, false)).toBe('small');
    expect(at(true, tallest, 0, false)).toBe('small');
  });
});

describe('a drag that went nowhere', () => {
  it('leaves the sheet the size it was', () => {
    expect(at(false, 20)).toBe('small');
    expect(at(true, -10)).toBe('full');
    expect(at(true, 30)).toBe('full');
  });
});
